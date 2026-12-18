import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomToolbar } from '../components/BottomToolbar';
import { CityModal } from '../components/CityModal';
import { DailyForecastList } from '../components/DailyForecastList';
import { DetailsGrid } from '../components/DetailsGrid';
import { HeroCard } from '../components/HeroCard';
import { HourlyStrip } from '../components/HourlyStrip';
import { WeatherBackground } from '../components/WeatherBackground';
import { WidgetPreviewModal } from '../components/WidgetPreviewModal';
import { fetchFullWeather, reverseGeocode } from '../lib/api';
import { DEFAULT_COMMUTE_HOURS, type CommuteHours } from '../lib/cycling';
import {
  DEFAULT_LOCATION,
  loadCachedWeather,
  loadCommuteHours,
  loadLastGpsLocation,
  loadSavedCities,
  makeLocationKey,
  saveCachedWeather,
  saveCommuteHours,
  saveLastGpsLocation,
  saveSavedCities,
  saveWidgetSnapshot,
} from '../lib/storage';
import type { SavedLocation, WeatherResult } from '../lib/types';
import { getCurrentHourIndex, getDailyIndexForDate, getDateKeyFromHour } from '../lib/utils';
import { buildWidgetSnapshot } from '../lib/widget-data';
import { syncAndroidWidgets } from '../widgets/widget-task-handler';
import { LandscapeChartScreen } from './LandscapeChartScreen';

export function HomeScreen() {
  const [gpsLocation, setGpsLocation] = useState<SavedLocation>(DEFAULT_LOCATION);
  const [savedCities, setSavedCities] = useState<SavedLocation[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commuteHours, setCommuteHours] = useState<CommuteHours>(DEFAULT_COMMUTE_HOURS);

  const [weather, setWeather] = useState<WeatherResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [widgetModalOpen, setWidgetModalOpen] = useState(false);
  const [landscapeHour, setLandscapeHour] = useState<string | null | undefined>(undefined);

  const allCities = useMemo(() => [gpsLocation, ...savedCities], [gpsLocation, savedCities]);
  const activeLocation = allCities[activeIndex] ?? gpsLocation;

  const loadWeatherForLocation = useCallback(
    async (loc: SavedLocation, isGpsUpdate: boolean) => {
      const key = makeLocationKey(loc.latitude, loc.longitude);
      setErrorMsg(null);

      const cached = await loadCachedWeather(key);
      if (cached) {
        setWeather(prev => prev ?? cached);
      }

      try {
        const fresh = await fetchFullWeather(loc.latitude, loc.longitude);
        setWeather(fresh);
        await saveCachedWeather(key, fresh);

        // Widgets strictly follow the last GPS location from the app
        if (isGpsUpdate || loc.source === 'gps' || loc.source === 'default') {
          const snap = buildWidgetSnapshot(loc, fresh);
          await saveWidgetSnapshot(snap);
          await syncAndroidWidgets(snap);
        }
      } catch (err) {
        if (!cached) {
          setErrorMsg(err instanceof Error ? err.message : 'Nie udało się pobrać prognozy');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  const refreshGpsLocation = useCallback(async (): Promise<SavedLocation | null> => {
    setGpsBusy(true);
    try {
      if (Platform.OS === 'web') return null;
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return null;

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;
      const cityName = (await reverseGeocode(latitude, longitude)) || 'Moja lokalizacja';
      const nextGps: SavedLocation = {
        name: cityName,
        latitude,
        longitude,
        source: 'gps',
        updatedAt: Date.now(),
      };
      setGpsLocation(nextGps);
      setActiveIndex(0);
      await saveLastGpsLocation(nextGps);
      await loadWeatherForLocation(nextGps, true);
      return nextGps;
    } catch {
      return null;
    } finally {
      setGpsBusy(false);
    }
  }, [loadWeatherForLocation]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [storedGps, storedCities, storedCommute] = await Promise.all([
        loadLastGpsLocation(),
        loadSavedCities(),
        loadCommuteHours(),
      ]);
      if (!mounted) return;
      setGpsLocation(storedGps);
      setSavedCities(storedCities);
      setCommuteHours(storedCommute);
      await loadWeatherForLocation(storedGps, true);
      if (Platform.OS !== 'web') {
        refreshGpsLocation();
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadWeatherForLocation, refreshGpsLocation]);

  const currentIdx = useMemo(
    () => (weather ? getCurrentHourIndex(weather.hourly.time, weather.timezone) : 0),
    [weather],
  );
  const todayDateKey = useMemo(
    () => (weather ? getDateKeyFromHour(weather.hourly.time[currentIdx]) : ''),
    [weather, currentIdx],
  );
  const dailyIdx = useMemo(
    () => (weather && todayDateKey ? getDailyIndexForDate(weather.daily, todayDateKey) : 0),
    [weather, todayDateKey],
  );

  const weatherCode = weather?.hourly.weathercode[currentIdx] ?? 2;
  const isDay = weather ? weather.hourly.is_day[currentIdx] === 1 : true;

  const liveWidgetSnapshot = useMemo(() => {
    if (!weather) return null;
    return buildWidgetSnapshot(activeLocation, weather);
  }, [activeLocation, weather]);

  const selectCityByIndex = (idx: number) => {
    const safeIdx = Math.max(0, Math.min(allCities.length - 1, idx));
    const target = allCities[safeIdx];
    if (!target) return;
    setActiveIndex(safeIdx);
    setRefreshing(true);
    loadWeatherForLocation(target, safeIdx === 0);
  };

  if (landscapeHour !== undefined && weather) {
    return (
      <LandscapeChartScreen
        location={activeLocation}
        weather={weather}
        initialHourIso={landscapeHour ?? undefined}
        onClose={() => setLandscapeHour(undefined)}
      />
    );
  }

  return (
    <WeatherBackground weatherCode={weatherCode} isDay={isDay}>
      <SafeAreaView style={styles.safe}>
        {loading && !weather ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#ffffff" />
            <Text style={styles.loadingText}>Pobieranie prognozy...</Text>
          </View>
        ) : errorMsg && !weather ? (
          <View style={styles.centerBox}>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Pressable
              onPress={() => loadWeatherForLocation(activeLocation, activeIndex === 0)}
              style={styles.retryBtn}
            >
              <Text style={styles.retryText}>Spróbuj ponownie</Text>
            </Pressable>
          </View>
        ) : weather ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor="#ffffff"
                onRefresh={() => {
                  setRefreshing(true);
                  loadWeatherForLocation(activeLocation, activeIndex === 0);
                }}
              />
            }
          >
            {/* 1. PWA-Style Hero Card (City, Temp, Capsule, 3D Icon, Wind/AQI Tiles, Rower Bar) */}
            <HeroCard
              location={activeLocation}
              hourly={weather.hourly}
              daily={weather.daily}
              currentIdx={currentIdx}
              dailyIdx={dailyIdx}
              airQuality={weather.airQuality}
              lastUpdated={weather.meta.fetchedAt}
              isFromCache={weather.meta.fromCache}
              isRefreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadWeatherForLocation(activeLocation, activeIndex === 0);
              }}
              onOpenCities={() => setCityModalOpen(true)}
              commuteHours={commuteHours}
              onChangeCommuteHours={next => {
                setCommuteHours(next);
                saveCommuteHours(next);
              }}
            />

            {/* 2. Hourly Forecast (36h + Hybrid 12h Precip Chart) */}
            <HourlyStrip
              hourly={weather.hourly}
              currentIdx={currentIdx}
              onOpenLandscape={hourIso => setLandscapeHour(hourIso ?? null)}
            />

            {/* 3. 7/14-Day Forecast (Radar Droplet Gauge + Range Bar + Expandable Day Chart) */}
            <DailyForecastList
              daily={weather.daily}
              hourly={weather.hourly}
              todayDateKey={todayDateKey}
              currentIdx={currentIdx}
              dailyStartIdx={dailyIdx}
            />

            {/* 4. 6 Atmospheric Detail Cards (Sun/Moon, Visibility, Clouds, Humidity, UV, Pressure) */}
            <DetailsGrid
              hourly={weather.hourly}
              daily={weather.daily}
              currentIdx={currentIdx}
              dailyIdx={dailyIdx}
              utcOffsetSeconds={weather.utc_offset_seconds}
            />
          </ScrollView>
        ) : null}

        {/* Floating Bottom Toolbar matching PWA */}
        <BottomToolbar
          cityCount={allCities.length}
          activeCityIndex={activeIndex}
          onSelectCityIndex={selectCityByIndex}
          onOpenLandscape={() => {
            if (weather) setLandscapeHour(null);
          }}
          onOpenWidgets={() => setWidgetModalOpen(true)}
          onOpenCities={() => setCityModalOpen(true)}
        />

        <CityModal
          visible={cityModalOpen}
          onClose={() => setCityModalOpen(false)}
          gpsLocation={gpsLocation}
          activeLocation={activeLocation}
          savedCities={savedCities}
          gpsBusy={gpsBusy}
          onRefreshGps={refreshGpsLocation}
          onSelectLocation={loc => {
            const idx = allCities.findIndex(c => c.name === loc.name && c.source === loc.source);
            if (idx >= 0) {
              selectCityByIndex(idx);
            } else {
              setRefreshing(true);
              loadWeatherForLocation(loc, false);
            }
          }}
          onAddCity={loc => {
            setSavedCities(prev => {
              if (prev.some(c => c.name === loc.name)) return prev;
              const next = [...prev, loc];
              saveSavedCities(next);
              setActiveIndex(next.length);
              return next;
            });
          }}
          onRemoveCity={name => {
            setSavedCities(prev => {
              const next = prev.filter(c => c.name !== name);
              saveSavedCities(next);
              if (activeIndex > next.length) setActiveIndex(0);
              return next;
            });
          }}
        />

        <WidgetPreviewModal
          visible={widgetModalOpen}
          onClose={() => setWidgetModalOpen(false)}
          liveSnapshot={liveWidgetSnapshot}
        />
      </SafeAreaView>
    </WeatherBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    color: '#e4e4e7',
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#fecaca',
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  retryText: {
    color: '#ffffff',
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 86,
  },
});
