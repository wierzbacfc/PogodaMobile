import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomToolbar } from '../components/BottomToolbar';
import { CityModal, type CityStatus } from '../components/CityModal';
import { CitySlide } from '../components/CitySlide';
import { Icon } from '../components/Icon';
import { RadarModal } from '../components/RadarModal';
import { SettingsModal } from '../components/SettingsModal';
import { SolarHorizonModal } from '../components/SolarHorizonModal';
import { Toast, useToast } from '../components/Toast';
import { WeatherBackground } from '../components/WeatherBackground';
import { fetchFullWeather, reverseGeocode } from '../lib/api';
import { DEFAULT_COMMUTE_HOURS, type CommuteHours } from '../lib/cycling';
import {
  DEFAULT_LOCATION,
  cityKey,
  clearWeatherCache,
  countCachedWeather,
  loadCachedWeather,
  loadCommuteHours,
  loadLastActiveCity,
  loadLastGpsLocation,
  loadSavedCities,
  loadShowSecondWeek,
  makeLocationKey,
  saveCachedWeather,
  saveCommuteHours,
  saveLastActiveCity,
  saveLastGpsLocation,
  saveSavedCities,
  saveShowSecondWeek,
  saveWidgetSnapshot,
} from '../lib/storage';
import type { SavedLocation, WeatherResult } from '../lib/types';
import { getCurrentHourIndex, gpsDistance } from '../lib/utils';
import { useAppUpdate } from '../lib/use-app-update';
import { useLandscapeTilt } from '../hooks/useLandscapeTilt';
import { buildWidgetSnapshot } from '../lib/widget-data';
import { syncAndroidWidgets } from '../widgets/widget-task-handler';
import { LandscapeChartScreen } from './LandscapeChartScreen';

const CACHE_TTL = 600_000; // 10 minutes, same as the PWA
const FOREGROUND_REFRESH_AFTER = 300_000; // 5 minutes
const BACKGROUND_REFRESH_GAP_MS = 350; // pause between quiet city updates so UI stays responsive
const WIDGET_SYNC_DEFER_MS = 4500; // defer widget SVG serialization off startup and refresh paths
const NEIGHBOR_MOUNT_DELAY_MS = 650; // mount +/-1 neighboring slides only after the active frame settles
const GPS_START_DELAY_MS = 250; // let initial cached frame paint before invoking native GPS
const GPS_TIMEOUT_MS = 10_000; // prevent getCurrentPositionAsync from hanging indoors
const GPS_LAST_KNOWN_MAX_AGE_MS = 300_000; // 5 minutes
const INNER_LOCK_FAILSAFE_MS = 4_000; // never leave horizontal pager stuck locked

function scheduleAfterIdle(callback: () => void): () => void {
  let cancelled = false;
  let raf1: number | null = null;
  let raf2: number | null = null;
  raf1 = requestAnimationFrame(() => {
    raf1 = null;
    raf2 = requestAnimationFrame(() => {
      raf2 = null;
      if (!cancelled) callback();
    });
  });
  return () => {
    cancelled = true;
    if (raf1 !== null) cancelAnimationFrame(raf1);
    if (raf2 !== null) cancelAnimationFrame(raf2);
  };
}

class GpsTimeoutError extends Error {
  constructor() {
    super('GPS_TIMEOUT');
    this.name = 'GpsTimeoutError';
  }
}

function withGpsTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new GpsTimeoutError()), ms);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

const MemoLandscapeChartScreen = React.memo(LandscapeChartScreen);

type Outcome = 'updated' | 'cached' | 'failed';
type CityState = CityStatus & { weather?: WeatherResult };
interface ChartState {
  /** undefined = closed; null/string = requested open (null picks "now"). */
  hour: string | null | undefined;
  auto: boolean;
  mounted: boolean;
  rotation: 90 | -90;
  suppressed: boolean;
}
interface PreparedChart {
  key: string;
  location: SavedLocation;
  weather: WeatherResult;
}

export function HomeScreen() {
  const [gpsLocation, setGpsLocation] = useState<SavedLocation>(DEFAULT_LOCATION);
  const [savedCities, setSavedCities] = useState<SavedLocation[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commuteHours, setCommuteHours] = useState<CommuteHours>(DEFAULT_COMMUTE_HOURS);
  const [showSecondWeek, setShowSecondWeek] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [ready, setReady] = useState(false);

  const [states, setStates] = useState<Record<string, CityState>>({});
  const statesRef = useRef<Record<string, CityState>>({});
  useEffect(() => {
    statesRef.current = states;
  }, [states]);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [cachedCount, setCachedCount] = useState(0);
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [radarOpen, setRadarOpen] = useState(false);
  const [solarOpen, setSolarOpen] = useState(false);
  const [chart, setChart] = useState<ChartState>({
    hour: undefined,
    auto: false,
    mounted: false,
    rotation: 90,
    suppressed: false,
  });
  const [chartAnim] = useState(() => new Animated.Value(0));
  // The heavy chart is built hidden in the background so a tilt only has to fade
  // it in. It follows the open city only while the pager is idle, never mid-swipe.
  const [preparedChart, setPreparedChart] = useState<PreparedChart | null>(null);
  const preparedChartRef = useRef<PreparedChart | null>(null);
  const chartRef = useRef(chart);
  const prepareChart = useCallback((key: string, location: SavedLocation, weather: WeatherResult) => {
    const prev = preparedChartRef.current;
    if (prev && prev.key === key && prev.location === location && prev.weather === weather) return;
    const next: PreparedChart = { key, location, weather };
    preparedChartRef.current = next;
    setPreparedChart(next);
  }, []);
  const pagerDraggingRef = useRef(false);
  const pagerReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pagerReleaseTimerRef.current) clearTimeout(pagerReleaseTimerRef.current);
  }, []);
  const { toasts, showToast, dismissToast } = useToast();
  const {
    state: appUpdate,
    canInstall: canInstallUpdate,
    check: checkUpdate,
    install: installUpdate,
  } = useAppUpdate();

  const allCities = useMemo(() => [gpsLocation, ...savedCities], [gpsLocation, savedCities]);
  const safeIndex = Math.max(0, Math.min(allCities.length - 1, activeIndex));
  const activeLocation = allCities[safeIndex] ?? gpsLocation;
  const activeKey = cityKey(activeLocation);

  const locationMap = useMemo(() => {
    const map: Record<string, SavedLocation> = {};
    for (const city of allCities) map[cityKey(city)] = city;
    return map;
  }, [allCities]);

  const activeLocationRef = useRef(activeLocation);
  const activeIndexRef = useRef(safeIndex);
  const activeKeyRef = useRef(activeKey);
  const locationMapRef = useRef(locationMap);
  const activeWeatherRef = useRef<WeatherResult | undefined>(undefined);
  const weatherMapRef = useRef<Record<string, WeatherResult | undefined>>({});
  const tiltRotationRef = useRef<90 | -90 | 0>(0);
  const tiltLandscapeRef = useRef(false);
  const lastRefreshRef = useRef(0);
  const inflight = useRef(new Map<string, Promise<Outcome>>());

  useEffect(() => {
    activeLocationRef.current = activeLocation;
    activeIndexRef.current = safeIndex;
    activeKeyRef.current = activeKey;
    locationMapRef.current = locationMap;
  }, [activeLocation, safeIndex, activeKey, locationMap]);
  useEffect(() => {
    chartRef.current = chart;
  }, [chart]);

  // ---------- Weather state per city ----------
  const patchCity = useCallback((key: string, patch: Partial<CityState>) => {
    setStates(prev => {
      const base: CityState = prev[key] ?? { loading: false, failed: false };
      const next = { ...base, ...patch };
      if (base.loading === next.loading && base.failed === next.failed && base.weather === next.weather) {
        return prev;
      }
      return { ...prev, [key]: next };
    });
  }, []);

  const widgetSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWidgetSyncRef = useRef<{ loc: SavedLocation; weather: WeatherResult } | null>(null);

  const flushPendingWidgetSync = useCallback(() => {
    if (Platform.OS !== 'android') return;
    if (widgetSyncTimerRef.current) {
      clearTimeout(widgetSyncTimerRef.current);
      widgetSyncTimerRef.current = null;
    }
    const pending = pendingWidgetSyncRef.current;
    if (!pending) return;
    pendingWidgetSyncRef.current = null;
    const snap = buildWidgetSnapshot(pending.loc, pending.weather);
    void saveWidgetSnapshot(snap).then(() => syncAndroidWidgets(snap));
  }, []);

  const scheduleWidgetSync = useCallback(
    (loc: SavedLocation, weather: WeatherResult, delayMs = WIDGET_SYNC_DEFER_MS) => {
      if (Platform.OS !== 'android') return;
      pendingWidgetSyncRef.current = { loc, weather };
      const armTimer = (waitMs: number) => {
        if (widgetSyncTimerRef.current) clearTimeout(widgetSyncTimerRef.current);
        widgetSyncTimerRef.current = setTimeout(() => {
          widgetSyncTimerRef.current = null;
          if (pagerDraggingRef.current) {
            armTimer(1_500);
            return;
          }
          scheduleAfterIdle(() => {
            flushPendingWidgetSync();
          });
        }, waitMs);
      };
      armTimer(delayMs);
    },
    [flushPendingWidgetSync],
  );

  useEffect(() => () => {
    if (widgetSyncTimerRef.current) clearTimeout(widgetSyncTimerRef.current);
  }, []);

  const fetchForCity = useCallback(
    (loc: SavedLocation, force = false, silent = false): Promise<Outcome> => {
      const key = cityKey(loc);
      const coordKey = makeLocationKey(loc.latitude, loc.longitude);
      const requestKey = `${key}|${coordKey}`;
      const running = inflight.current.get(requestKey);
      if (running) return running;

      if (!force) {
        const inMem = statesRef.current[key]?.weather;
        if (
          inMem &&
          gpsDistance(loc.latitude, loc.longitude, inMem.meta.lat, inMem.meta.lon) < 5 &&
          Date.now() - inMem.meta.fetchedAt < CACHE_TTL
        ) {
          return Promise.resolve('cached');
        }
      }

      const pushWidgetsDeferred = (weather: WeatherResult) => {
        if (key !== 'gps') return; // widgets follow the last GPS location only
        scheduleWidgetSync(loc, weather);
      };

      const job = (async (): Promise<Outcome> => {
        const cached = await loadCachedWeather(coordKey);
        const isFresh = !!cached && Date.now() - cached.meta.fetchedAt < CACHE_TTL;
        if (cached) {
          // Silent background updates keep showing cached data without a spinner.
          patchCity(key, { weather: cached, failed: false, loading: !(isFresh && !force) && !silent });
        } else {
          patchCity(key, { weather: undefined, loading: true, failed: false });
        }
        if (cached && isFresh && !force) {
          return 'cached';
        }
        try {
          const fresh = await fetchFullWeather(loc.latitude, loc.longitude);
          patchCity(key, { weather: fresh, loading: false, failed: false });
          void saveCachedWeather(coordKey, fresh);
          pushWidgetsDeferred(fresh);
          return 'updated';
        } catch {
          patchCity(key, { loading: false, failed: true });
          return 'failed';
        }
      })().finally(() => {
        inflight.current.delete(requestKey);
      });

      inflight.current.set(requestKey, job);
      return job;
    },
    [patchCity, scheduleWidgetSync],
  );

  const refreshCities = useCallback(
    async (cities: SavedLocation[], force: boolean) => {
      lastRefreshRef.current = Date.now();
      const currentKey = activeKeyRef.current;
      const ordered = [
        ...cities.filter(c => cityKey(c) === currentKey),
        ...cities.filter(c => cityKey(c) !== currentKey),
      ];
      const outcomes: Outcome[] = [];
      for (let i = 0; i < ordered.length; i++) {
        outcomes.push(await fetchForCity(ordered[i], force));
        if (i < ordered.length - 1) {
          await new Promise<void>(resolve => setTimeout(resolve, 80));
        }
      }
      return outcomes;
    },
    [fetchForCity],
  );

  /** Puts cached weather on screen for all cities in a single state update. */
  const hydrateCitiesFromCache = useCallback(async (cities: SavedLocation[]) => {
    const entries = await Promise.all(
      cities.map(async loc => {
        const key = cityKey(loc);
        const coordKey = makeLocationKey(loc.latitude, loc.longitude);
        const cached = await loadCachedWeather(coordKey);
        return cached ? { key, cached } : null;
      }),
    );
    const valid = entries.filter((e): e is { key: string; cached: WeatherResult } => e !== null);
    if (!valid.length) return;
    setStates(prev => {
      let changed = false;
      const next = { ...prev };
      for (const { key, cached } of valid) {
        const cur = next[key];
        if (cur?.weather && cur.weather.meta.fetchedAt >= cached.meta.fetchedAt) continue;
        const base: CityState = cur ?? { loading: false, failed: false };
        next[key] = { ...base, weather: cached, failed: false };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  // Quiet background refresh: one city at a time, active city first, no spinners over
  // cached data. Newer schedules simply replace the pending queue.
  const bgQueueRef = useRef<{ loc: SavedLocation; force: boolean }[]>([]);
  const bgRunningRef = useRef(false);
  const scheduleBackgroundRefresh = useCallback(
    (cities: SavedLocation[], force = false) => {
      lastRefreshRef.current = Date.now();
      const currentKey = activeKeyRef.current;
      bgQueueRef.current = [
        ...cities.filter(c => cityKey(c) === currentKey).map(loc => ({ loc, force })),
        ...cities.filter(c => cityKey(c) !== currentKey).map(loc => ({ loc, force })),
      ];
      if (bgRunningRef.current) return;
      bgRunningRef.current = true;
      void (async () => {
        try {
          while (bgQueueRef.current.length > 0) {
            const item = bgQueueRef.current.shift()!;
            await fetchForCity(item.loc, item.force, true);
            if (bgQueueRef.current.length > 0) {
              await new Promise<void>(resolve => setTimeout(resolve, BACKGROUND_REFRESH_GAP_MS));
            }
          }
        } finally {
          bgRunningRef.current = false;
        }
      })();
    },
    [fetchForCity],
  );

  const refreshAllWithToast = useCallback(
    async (cities: SavedLocation[]) => {
      const outcomes = await refreshCities(cities, true);
      const updated = outcomes.filter(o => o === 'updated').length;
      if (outcomes.length && updated === outcomes.length) {
        showToast('Odświeżono pogodę we wszystkich miastach', 'success');
      } else if (updated > 0) {
        showToast(`Odświeżono prognozę dla ${updated} z ${outcomes.length} miast`, 'info');
      } else if (outcomes.some(o => o === 'failed')) {
        showToast('Nie udało się odświeżyć pogody', 'error');
      }
    },
    [refreshCities, showToast],
  );

  // ---------- GPS ----------
  const gpsTimedOutRef = useRef(false);
  const refreshGpsLocation = useCallback(async (forceFresh = false): Promise<SavedLocation | null> => {
    setGpsBusy(true);
    gpsTimedOutRef.current = false;
    try {
      let latitude: number;
      let longitude: number;
      if (Platform.OS === 'web') {
        const coords = await new Promise<{ latitude: number; longitude: number } | null>(resolve => {
          const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
          if (!geo) {
            resolve(null);
            return;
          }
          geo.getCurrentPosition(
            pos => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            err => {
              if (err?.code === 3) gpsTimedOutRef.current = true;
              resolve(null);
            },
            { enableHighAccuracy: false, timeout: 8000, maximumAge: forceFresh ? 0 : GPS_LAST_KNOWN_MAX_AGE_MS },
          );
        });
        if (!coords) return null;
        latitude = coords.latitude;
        longitude = coords.longitude;
      } else {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return null;

        let pos: Location.LocationObject | null = null;
        if (!forceFresh) {
          pos = await Location.getLastKnownPositionAsync({
            maxAge: GPS_LAST_KNOWN_MAX_AGE_MS,
            requiredAccuracy: 2000,
          }).catch(() => null);
        }
        if (!pos) {
          try {
            pos = await withGpsTimeout(
              Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
              GPS_TIMEOUT_MS,
            );
          } catch (err) {
            if (err instanceof GpsTimeoutError) gpsTimedOutRef.current = true;
            pos = await Location.getLastKnownPositionAsync().catch(() => null);
            if (pos) gpsTimedOutRef.current = false;
          }
        }
        if (!pos) return null;
        latitude = pos.coords.latitude;
        longitude = pos.coords.longitude;
      }
      const cityName = (await reverseGeocode(latitude, longitude)) || 'Moja lokalizacja';
      const nextGps: SavedLocation = {
        name: cityName,
        latitude,
        longitude,
        source: 'gps',
        updatedAt: Date.now(),
      };
      setGpsLocation(nextGps);
      await saveLastGpsLocation(nextGps);
      return nextGps;
    } catch {
      return null;
    } finally {
      setGpsBusy(false);
    }
  }, []);

  const retryGps = useCallback(
    async (message: string) => {
      showToast(message, 'info');
      const next = await refreshGpsLocation(true);
      if (next) {
        await fetchForCity(next, true);
      } else if (gpsTimedOutRef.current) {
        showToast('Przekroczono czas ustalania pozycji GPS', 'error');
      } else {
        showToast('Nie udało się ustalić pozycji GPS', 'error');
      }
    },
    [fetchForCity, refreshGpsLocation, showToast],
  );

  // ---------- Startup ----------
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;
    let gpsTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelIdle: (() => void) | null = null;
    (async () => {
      const [storedGps, storedCities, storedCommute, lastActive, storedSecondWeek] = await Promise.all([
        loadLastGpsLocation(),
        loadSavedCities(),
        loadCommuteHours(),
        loadLastActiveCity(),
        loadShowSecondWeek(),
      ]);
      if (cancelled) return;
      setGpsLocation(storedGps);
      setSavedCities(storedCities);
      setCommuteHours(storedCommute);
      setShowSecondWeek(storedSecondWeek);
      const list = [storedGps, ...storedCities];
      const idx = lastActive ? list.findIndex(c => cityKey(c) === lastActive) : -1;
      setActiveIndex(idx >= 0 ? idx : 0);
      setReady(true);
      gpsTimer = setTimeout(() => {
        gpsTimer = null;
        cancelIdle = scheduleAfterIdle(() => {
          if (!cancelled) void refreshGpsLocation();
        });
      }, GPS_START_DELAY_MS);
    })();
    return () => {
      cancelled = true;
      if (gpsTimer) clearTimeout(gpsTimer);
      cancelIdle?.();
    };
  }, [refreshGpsLocation]);

  // Minute clock + AppState + Reduce Motion tracking for active cards & animations.
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) setReducedMotion(enabled);
      })
      .catch(() => undefined);
    const motionSub = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      setReducedMotion(enabled);
    });
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    const sub = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      mounted = false;
      clearInterval(timer);
      motionSub.remove();
      sub.remove();
    };
  }, []);

  // Show cached weather for every city in one batch, then refresh stale cities
  // quietly in the background (active city first) so swiping sideways stays smooth.
  // Round coordinates via makeLocationKey so minor GPS jitter never restarts all refreshes.
  const citiesSignature = allCities
    .map(c => `${cityKey(c)}:${makeLocationKey(c.latitude, c.longitude)}`)
    .join('|');
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      await hydrateCitiesFromCache(allCities);
      if (!cancelled) scheduleBackgroundRefresh(allCities);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, citiesSignature]);

  // While the quiet refresh runs, the city the user swipes to goes to the front.
  useEffect(() => {
    activeKeyRef.current = activeKey;
    const pending = bgQueueRef.current;
    const idx = pending.findIndex(item => cityKey(item.loc) === activeKey);
    if (idx > 0) {
      const [next] = pending.splice(idx, 1);
      pending.unshift(next);
    }
  }, [activeKey]);

  // Refresh when the app returns to the foreground after a while; flush pending widget sync on background.
  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        flushPendingWidgetSync();
      } else if (Date.now() - lastRefreshRef.current > FOREGROUND_REFRESH_AFTER) {
        scheduleBackgroundRefresh(allCities);
      }
    });
    return () => sub.remove();
  }, [ready, allCities, scheduleBackgroundRefresh, flushPendingWidgetSync]);

  // Remember the last open city.
  useEffect(() => {
    if (ready) void saveLastActiveCity(activeKey);
  }, [ready, activeKey]);

  useEffect(() => {
    if (!settingsOpen) return;
    countCachedWeather(allCities.map(c => makeLocationKey(c.latitude, c.longitude))).then(setCachedCount);
  }, [settingsOpen, allCities]);

  // ---------- Derived data ----------
  const weatherMap = useMemo(() => {
    const map: Record<string, WeatherResult | undefined> = {};
    for (const city of allCities) {
      const key = cityKey(city);
      const w = states[key]?.weather;
      if (w && gpsDistance(city.latitude, city.longitude, w.meta.lat, w.meta.lon) < 5) map[key] = w;
    }
    return map;
  }, [allCities, states]);

  const statusMap = useMemo(() => {
    const map: Record<string, CityStatus | undefined> = {};
    for (const city of allCities) {
      const key = cityKey(city);
      const s = states[key];
      map[key] = { loading: s ? s.loading : true, failed: s?.failed ?? false };
    }
    return map;
  }, [allCities, states]);

  const activeWeather = weatherMap[activeKey];
  useEffect(() => {
    weatherMapRef.current = weatherMap;
    activeWeatherRef.current = activeWeather;
  }, [weatherMap, activeWeather]);
  const currentIdx = activeWeather ? getCurrentHourIndex(activeWeather.hourly.time, activeWeather.timezone, new Date(now)) : -1;
  const weatherCode = activeWeather && currentIdx >= 0 ? activeWeather.hourly.weathercode[currentIdx] : 2;
  const isDay = activeWeather && currentIdx >= 0 ? activeWeather.hourly.is_day[currentIdx] === 1 : true;

  const anyLoading = Object.values(statusMap).some(s => s?.loading);

  // ---------- Landscape chart overlay + tilt switching ----------
  const chartVisible = chart.hour !== undefined && !!preparedChart;

  const handleTiltChange = useCallback(
    (isLandscape: boolean, rotation: 90 | -90 | 0) => {
      if (!isLandscape) {
        setChart(prev => {
          if (prev.auto && prev.hour !== undefined) {
            return { ...prev, hour: undefined, auto: false, suppressed: false };
          }
          return prev.suppressed ? { ...prev, suppressed: false } : prev;
        });
        return;
      }
      const weather = activeWeatherRef.current;
      const current = chartRef.current;
      if (!weather || current.suppressed || current.hour !== undefined) return;
      prepareChart(activeKeyRef.current, activeLocationRef.current, weather);
      setChart(prev => {
        if (prev.suppressed || prev.hour !== undefined) return prev;
        return {
          ...prev,
          hour: null,
          auto: true,
          mounted: true,
          rotation: rotation !== 0 ? rotation : 90,
          suppressed: false,
        };
      });
    },
    [prepareChart],
  );

  const tiltEnabled = appActive && !radarOpen && !solarOpen && !cityModalOpen && !settingsOpen;
  const { landscape: tiltLandscape, rotation: tiltRotation } = useLandscapeTilt(handleTiltChange, tiltEnabled);
  useEffect(() => {
    tiltRotationRef.current = tiltRotation;
    tiltLandscapeRef.current = tiltLandscape;
  }, [tiltRotation, tiltLandscape]);

  // While the chart is open, keep its data in sync with the open city.
  useEffect(() => {
    if (!chartVisible || !activeWeather) return;
    prepareChart(activeKey, activeLocation, activeWeather);
  }, [chartVisible, activeKey, activeLocation, activeWeather, prepareChart]);

  useEffect(() => {
    if (chartVisible) {
      chartAnim.stopAnimation();
      Animated.timing(chartAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }
    if (!chart.mounted) return;
    chartAnim.stopAnimation();
    Animated.timing(chartAnim, {
      toValue: 0,
      duration: 160,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        preparedChartRef.current = null;
        setPreparedChart(null);
        setChart(prev => (prev.hour === undefined ? { ...prev, mounted: false } : prev));
      }
    });
  }, [chartVisible, chart.mounted, chartAnim]);

  const openLandscapeChart = useCallback(
    (key: string, hourIso?: string | null) => {
      const weather = weatherMapRef.current[key];
      if (!weather) {
        showToast('Pogoda jeszcze się wczytuje, spróbuj za chwilę', 'info');
        return;
      }
      const location = locationMapRef.current[key] ?? activeLocationRef.current;
      prepareChart(key, location, weather);
      const rotation = tiltRotationRef.current !== 0 ? tiltRotationRef.current : 90;
      setChart(prev => ({
        ...prev,
        hour: hourIso ?? null,
        auto: false,
        mounted: true,
        rotation,
        suppressed: false,
      }));
    },
    [prepareChart, showToast],
  );

  const closeLandscapeChart = useCallback(() => {
    setChart(prev => ({
      ...prev,
      hour: undefined,
      auto: false,
      suppressed: tiltLandscapeRef.current,
    }));
  }, []);

  // ---------- City pager ----------
  const [pager, setPager] = useState({ w: 0, h: 0 });
  const [pagerScrollEnabled, setPagerScrollEnabled] = useState(true);
  const pagerRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pagerSettleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const innerLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pagerSettleRef.current) clearTimeout(pagerSettleRef.current);
    if (innerLockTimerRef.current) clearTimeout(innerLockTimerRef.current);
  }, []);

  // Temporarily yield horizontal pager touch interception while the user scrolls
  // nested horizontal strips (HourlyStrip / DayDetailChart) on Android & Web.
  const handleInnerHorizontalLock = useCallback((locked: boolean) => {
    if (innerLockTimerRef.current) {
      clearTimeout(innerLockTimerRef.current);
      innerLockTimerRef.current = null;
    }
    const node = pagerRef.current as unknown as { setNativeProps?: (props: { scrollEnabled: boolean }) => void } | null;
    try {
      node?.setNativeProps?.({ scrollEnabled: !locked });
    } catch {
      // Fabric ignores setNativeProps; state update handles it cleanly.
    }
    setPagerScrollEnabled(!locked);
    if (locked) {
      innerLockTimerRef.current = setTimeout(() => {
        innerLockTimerRef.current = null;
        try {
          node?.setNativeProps?.({ scrollEnabled: true });
        } catch {
          // ignore
        }
        setPagerScrollEnabled(true);
      }, INNER_LOCK_FAILSAFE_MS);
    }
  }, []);

  const onPagerLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setPager(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  }, []);

  useEffect(() => {
    if (pager.w > 0) pagerRef.current?.scrollTo({ x: safeIndex * pager.w, y: 0, animated: false });
    // Only re-sync on layout/list-size changes; user swipes update the index themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pager.w, allCities.length]);

  // Mount only the active slide on first paint; once interactions settle, keep +/-1
  // neighboring slides around neighborCenter mounted so swipes never mount mid-gesture.
  const [neighborsReady, setNeighborsReady] = useState(false);
  const [neighborCenter, setNeighborCenter] = useState(safeIndex);
  useEffect(() => {
    if (!ready || neighborsReady) return;
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    const timer = setTimeout(() => {
      cancelIdle = scheduleAfterIdle(() => {
        if (!cancelled) {
          setNeighborCenter(activeIndexRef.current);
          setNeighborsReady(true);
        }
      });
    }, NEIGHBOR_MOUNT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      cancelIdle?.();
    };
  }, [ready, neighborsReady]);

  useEffect(() => {
    if (!neighborsReady || neighborCenter === safeIndex) return;
    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = (delayMs: number) => {
      timer = setTimeout(() => {
        timer = null;
        if (cancelled) return;
        if (pagerDraggingRef.current) {
          arm(180);
          return;
        }
        cancelIdle = scheduleAfterIdle(() => {
          if (!cancelled && !pagerDraggingRef.current) setNeighborCenter(safeIndex);
        });
      }, delayMs);
    };
    arm(220);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      cancelIdle?.();
    };
  }, [neighborsReady, neighborCenter, safeIndex]);

  const markPagerBusy = useCallback(() => {
    pagerDraggingRef.current = true;
    if (pagerReleaseTimerRef.current) {
      clearTimeout(pagerReleaseTimerRef.current);
      pagerReleaseTimerRef.current = null;
    }
  }, []);

  const releasePagerSoon = useCallback((delay: number) => {
    if (pagerReleaseTimerRef.current) clearTimeout(pagerReleaseTimerRef.current);
    pagerReleaseTimerRef.current = setTimeout(() => {
      pagerReleaseTimerRef.current = null;
      pagerDraggingRef.current = false;
    }, delay);
  }, []);

  const releasePager = useCallback(() => {
    if (pagerReleaseTimerRef.current) {
      clearTimeout(pagerReleaseTimerRef.current);
      pagerReleaseTimerRef.current = null;
    }
    pagerDraggingRef.current = false;
  }, []);

  const selectCityIndex = useCallback(
    (idx: number) => {
      const next = Math.max(0, Math.min(allCities.length - 1, idx));
      const distance = Math.abs(next - activeIndexRef.current);
      setActiveIndex(next);
      if (pager.w > 0) {
        pagerRef.current?.scrollTo({ x: next * pager.w, y: 0, animated: distance === 1 });
      }
    },
    [allCities.length, pager.w],
  );

  const onPagerScrollBeginDrag = useCallback(() => {
    markPagerBusy();
  }, [markPagerBusy]);

  const onPagerScrollEndDrag = useCallback(() => {
    releasePagerSoon(600);
  }, [releasePagerSoon]);

  const onMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      releasePager();
      if (pager.w <= 0) return;
      const idx = Math.round(e.nativeEvent.contentOffset.x / pager.w);
      if (idx !== activeIndexRef.current && idx >= 0 && idx < allCities.length) setActiveIndex(idx);
    },
    [allCities.length, pager.w, releasePager],
  );

  // React Native Web never fires onMomentumScrollEnd; settle the page after scrolling stops so
  // the web preview keeps dots, background and toolbar actions in sync with the visible city.
  const onPagerScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (Platform.OS !== 'web' || pager.w <= 0) return;
      markPagerBusy();
      const x = e.nativeEvent.contentOffset.x;
      if (pagerSettleRef.current) clearTimeout(pagerSettleRef.current);
      pagerSettleRef.current = setTimeout(() => {
        pagerSettleRef.current = null;
        pagerDraggingRef.current = false;
        const idx = Math.round(x / pager.w);
        if (idx >= 0 && idx < allCities.length) {
          setActiveIndex(prev => (prev === idx ? prev : idx));
        }
      }, 160);
    },
    [allCities.length, pager.w, markPagerBusy],
  );

  // ---------- City list actions ----------
  const handleAddCity = (loc: SavedLocation): boolean => {
    const nearby = allCities.find(c => gpsDistance(c.latitude, c.longitude, loc.latitude, loc.longitude) < 15);
    if (nearby) {
      showToast(`Ta okolica (${nearby.name}) jest już na Twojej liście`, 'info');
      return false;
    }
    const next = [...savedCities, loc];
    setSavedCities(next);
    void saveSavedCities(next);
    showToast(`Dodano ${loc.name}`, 'success');
    return true;
  };

  const handleDeleteCity = (index: number) => {
    const target = allCities[index];
    if (!target || index === 0) return;
    const next = savedCities.filter((_, i) => i !== index - 1);
    setSavedCities(next);
    void saveSavedCities(next);
    if (index < activeIndexRef.current) {
      setActiveIndex(activeIndexRef.current - 1);
    } else if (index === activeIndexRef.current) {
      setActiveIndex(Math.max(0, Math.min(index, next.length)));
    }
    showToast(`Usunięto ${target.name}`, 'success');
  };

  const handlePullRefresh = useCallback(() => {
    const activeLoc = activeLocationRef.current;
    const otherCities = allCities.filter(c => cityKey(c) !== cityKey(activeLoc));
    setPullRefreshing(true);
    let settled = false;
    const safetyTimer = setTimeout(() => {
      if (!settled) setPullRefreshing(false);
    }, 16_000);
    fetchForCity(activeLoc, true)
      .then(outcome => {
        if (outcome === 'updated') {
          showToast(`Odświeżono pogodę: ${activeLoc.name}`, 'success');
        } else if (outcome === 'failed') {
          showToast('Nie udało się odświeżyć pogody', 'error');
        }
        if (otherCities.length > 0) {
          scheduleBackgroundRefresh(otherCities, true);
        }
      })
      .finally(() => {
        settled = true;
        clearTimeout(safetyTimer);
        setPullRefreshing(false);
      });
  }, [allCities, fetchForCity, scheduleBackgroundRefresh, showToast]);

  const handleClearCache = async () => {
    await clearWeatherCache();
    showToast('Wyczyszczono pamięć podręczną pogody', 'success');
    void refreshAllWithToast(allCities);
  };

  const handleOpenCities = useCallback(() => setCityModalOpen(true), []);
  const handleOpenRadar = useCallback(() => setRadarOpen(true), []);
  const handleOpenSolar = useCallback(() => setSolarOpen(true), []);
  const handleChangeCommuteHours = useCallback((next: CommuteHours) => {
    setCommuteHours(next);
    void saveCommuteHours(next);
  }, []);
  const handleShowSecondWeekChange = useCallback((show: boolean) => {
    setShowSecondWeek(show);
    void saveShowSecondWeek(show);
  }, []);
  const handleOpenLandscapeActive = useCallback(() => {
    openLandscapeChart(activeKeyRef.current, null);
  }, [openLandscapeChart]);

  // ---------- Render ----------
  return (
    <>
      <WeatherBackground
        weatherCode={weatherCode}
        isDay={isDay}
        paused={radarOpen || chartVisible || solarOpen || !appActive || reducedMotion}
      >
      <SafeAreaView style={styles.safe}>
        {appUpdate.phase === 'available' && appUpdate.update ? (
          <Pressable
            onPress={() => setSettingsOpen(true)}
            style={({ pressed }) => [styles.updateBanner, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={`Dostępna aktualizacja Pogody ${appUpdate.update.version}. Otwórz ustawienia, aby zainstalować.`}
          >
            <Icon name="download" size={14} color="#93c5fd" strokeWidth={2.4} />
            <Text style={styles.updateBannerText} numberOfLines={1}>
              Nowa wersja {appUpdate.update.version}
            </Text>
            <View style={styles.updateBannerBtn}>
              <Text style={styles.updateBannerBtnText}>Zobacz</Text>
            </View>
          </Pressable>
        ) : null}
        <View style={styles.pagerHost} onLayout={onPagerLayout}>
          {pager.w > 0 ? (
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              scrollEnabled={pagerScrollEnabled}
              bounces
              showsHorizontalScrollIndicator={false}
              onScrollBeginDrag={onPagerScrollBeginDrag}
              onScrollEndDrag={onPagerScrollEndDrag}
              onMomentumScrollEnd={onMomentumEnd}
              onScroll={Platform.OS === 'web' ? onPagerScroll : undefined}
              scrollEventThrottle={Platform.OS === 'web' ? 32 : undefined}
              decelerationRate="fast"
              overScrollMode="never"
            >
              {allCities.map((city, index) => {
                const key = cityKey(city);
                const isActive = index === safeIndex;
                const keepMounted = isActive || (neighborsReady && Math.abs(index - neighborCenter) <= 1);
                const slideRainPaused = radarOpen || chartVisible || solarOpen || !isActive || !appActive || reducedMotion;
                return (
                  <View key={`${key}-${index}`} style={{ width: pager.w, height: pager.h }}>
                    {keepMounted ? (
                      <CitySlide
                        cityKey={key}
                        location={city}
                        weather={weatherMap[key]}
                        loading={statusMap[key]?.loading ?? !weatherMap[key]}
                        failed={statusMap[key]?.failed ?? false}
                        now={now}
                        refreshing={pullRefreshing && isActive}
                        onRefresh={handlePullRefresh}
                        onOpenCities={handleOpenCities}
                        onOpenLandscape={openLandscapeChart}
                        showSecondWeek={showSecondWeek}
                        onShowSecondWeekChange={handleShowSecondWeekChange}
                        commuteHours={commuteHours}
                        onChangeCommuteHours={handleChangeCommuteHours}
                        onHorizontalLock={handleInnerHorizontalLock}
                        animationsPaused={slideRainPaused}
                      />
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          ) : null}
        </View>

        <BottomToolbar
          cities={allCities}
          weatherMap={weatherMap}
          cityCount={allCities.length}
          activeCityIndex={safeIndex}
          onSelectCityIndex={selectCityIndex}
          onOpenLandscape={handleOpenLandscapeActive}
          onOpenRadar={handleOpenRadar}
          onOpenSolar={handleOpenSolar}
          onOpenCities={handleOpenCities}
        />

        <Toast toasts={toasts} onDismiss={dismissToast} />

        {cityModalOpen ? (
          <CityModal
            visible
            onClose={() => setCityModalOpen(false)}
            cities={allCities}
            weatherMap={weatherMap}
            statusMap={statusMap}
            activeIndex={safeIndex}
            gpsBusy={gpsBusy}
            onSelectIndex={selectCityIndex}
            onDeleteCity={handleDeleteCity}
            onAddCity={handleAddCity}
            onRetryGps={() => void retryGps('Odświeżam pozycję GPS...')}
            onOpenSettings={() => setSettingsOpen(true)}
            toasts={toasts}
            onDismissToast={dismissToast}
          />
        ) : null}

        {settingsOpen ? (
          <SettingsModal
            visible
            onClose={() => setSettingsOpen(false)}
            onRefreshAll={() => void refreshAllWithToast(allCities)}
            onRetryGps={() => void retryGps('Wyszukuję pozycję GPS...')}
            onClearCache={() => void handleClearCache()}
            weatherLoading={anyLoading}
            citiesCount={allCities.length}
            savedForecastCount={cachedCount}
            toasts={toasts}
            onDismissToast={dismissToast}
            appUpdate={appUpdate}
            canInstallUpdate={canInstallUpdate}
            onCheckUpdate={checkUpdate}
            onInstallUpdate={installUpdate}
          />
        ) : null}

        {radarOpen ? (
          <RadarModal
            cityName={activeLocation.name}
            latitude={activeLocation.latitude}
            longitude={activeLocation.longitude}
            timezone={activeWeather?.timezone}
            onClose={() => setRadarOpen(false)}
          />
        ) : null}

        {solarOpen ? (
          <SolarHorizonModal
            visible
            location={activeLocation}
            isGpsSlot={safeIndex === 0}
            gpsBusy={gpsBusy}
            onRefreshGps={() => void retryGps('Odświeżam pozycję GPS...')}
            onClose={() => setSolarOpen(false)}
          />
        ) : null}
      </SafeAreaView>
    </WeatherBackground>
      {chart.mounted && preparedChart ? (
        <Animated.View
          style={[
            styles.chartOverlay,
            {
              opacity: chartAnim,
              transform: [
                { scale: chartAnim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
                { translateY: chartAnim.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) },
              ],
            },
          ]}
          pointerEvents={chartVisible ? 'auto' : 'none'}
          importantForAccessibility={chartVisible ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={!chartVisible}
        >
          <MemoLandscapeChartScreen
            location={preparedChart.location}
            weather={preparedChart.weather}
            initialHourIso={chart.hour ?? undefined}
            rotationDeg={chart.rotation}
            active={chartVisible}
            onClose={closeLandscapeChart}
          />
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  chartOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#030712',
    zIndex: 100,
    elevation: 100,
  },
  pagerHost: {
    flex: 1,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 6,
    paddingVertical: 7,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(37,99,235,0.24)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.38)',
  },
  updateBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#dbeafe',
  },
  updateBannerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#3b82f6',
  },
  updateBannerBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
});
