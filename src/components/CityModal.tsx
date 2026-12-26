import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import { searchCity } from '../lib/api';
import { cityKey } from '../lib/storage';
import type { GeocodingResult, SavedLocation, WeatherResult } from '../lib/types';
import { formatForecastDateTime, getCurrentHourIndex, getDailyIndexForDate, getDateKeyFromHour, getLastWeatherHourIndex, getLocationSourceLabel } from '../lib/utils';
import { getWeatherInfo } from '../lib/weather-codes';
import { Icon } from './Icon';
import { Toast, type ToastData } from './Toast';

export interface CityStatus {
  loading: boolean;
  failed: boolean;
}

interface CityModalProps {
  visible: boolean;
  onClose: () => void;
  cities: SavedLocation[];
  weatherMap: Record<string, WeatherResult | undefined>;
  statusMap: Record<string, CityStatus | undefined>;
  activeIndex: number;
  gpsBusy: boolean;
  onSelectIndex: (index: number) => void;
  onDeleteCity: (index: number) => void;
  onAddCity: (loc: SavedLocation) => boolean;
  onRetryGps: () => void;
  onOpenSettings: () => void;
  /** In-modal toast host for native, where toasts rendered on the main screen stay behind the Modal window. */
  toasts?: ToastData[];
  onDismissToast?: (id: string) => void;
}

function lastHourWithData(weather: WeatherResult): number {
  const { time, temperature_2m } = weather.hourly;
  const now = Date.now();
  let best = -1;
  for (let i = 0; i < time.length; i++) {
    if (temperature_2m[i] == null) continue;
    if (new Date(time[i]).getTime() <= now + 86400000) best = i;
  }
  return best;
}

function cleanRegion(admin1?: string): string {
  const stripped = (admin1 ?? '').replace(/^(województwo|województwo)\s+/i, '').trim();
  if (!stripped) return '';
  return stripped.charAt(0).toLocaleUpperCase('pl-PL') + stripped.slice(1);
}

function placeSubtitle(admin1?: string, country?: string, countryCode?: string): string {
  return [cleanRegion(admin1), country || countryCode].filter(Boolean).join(', ');
}

function CityCard({
  city,
  weather,
  status,
  isActive,
  compact,
  onSelect,
  onDelete,
  onRetryGps,
  gpsBusy,
}: {
  city: SavedLocation;
  weather?: WeatherResult;
  status?: CityStatus;
  isActive: boolean;
  compact: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRetryGps: () => void;
  gpsBusy: boolean;
}) {
  const isGps = city.source === 'gps' || city.source === 'last' || city.source === 'default';
  const loading = status?.loading ?? !weather;
  const currentIdx = weather ? getCurrentHourIndex(weather.hourly.time, weather.timezone) : -1;
  const sampleIdx =
    currentIdx >= 0
      ? currentIdx
      : weather
        ? (() => {
            const lastIdx = getLastWeatherHourIndex(weather.hourly.time, weather.timezone);
            return lastIdx >= 0 ? lastIdx : lastHourWithData(weather);
          })()
        : -1;
  const sampleTime = sampleIdx >= 0 ? weather?.hourly.time[sampleIdx] : undefined;
  const isDay = sampleIdx >= 0 ? weather?.hourly.is_day[sampleIdx] === 1 : true;
  const code = sampleIdx >= 0 ? weather?.hourly.weathercode[sampleIdx] : undefined;
  const info = code === undefined ? null : getWeatherInfo(code, isDay);
  const temp = sampleIdx >= 0 ? weather?.hourly.temperature_2m[sampleIdx] : null;
  const dIdx = weather && sampleTime ? getDailyIndexForDate(weather.daily, getDateKeyFromHour(sampleTime)) : -1;
  const maxT = dIdx >= 0 ? weather?.daily.temperature_2m_max[dIdx] : null;
  const minT = dIdx >= 0 ? weather?.daily.temperature_2m_min[dIdx] : null;
  const savedLabel = currentIdx < 0 && sampleTime ? `Ostatni zapis · ${formatForecastDateTime(sampleTime)}` : '';

  const subtitle = isGps
    ? getLocationSourceLabel(city.source)
    : placeSubtitle(city.admin1, city.country, city.countryCode);

  const inner = (
    <>
      {isActive ? <View style={styles.activeBar} /> : null}

      <View style={styles.topRow}>
        <View style={styles.leftCol}>
          <View style={styles.nameRow}>
            <View style={[styles.pinBox, isGps && styles.pinBoxGps]}>
              <Icon
                name={isGps ? 'navigation-2' : 'map-pin'}
                size={14}
                color={isGps ? '#60a5fa' : '#a1a1aa'}
                fill={isGps ? 'rgba(96,165,250,0.3)' : 'none'}
                strokeWidth={2.2}
              />
            </View>
            <Text style={styles.cityName} numberOfLines={1}>
              {city.name}
            </Text>
          </View>
          <Text style={[styles.subtitle, compact && styles.subtitleCompact]} numberOfLines={compact ? 2 : 1}>
            {subtitle}
          </Text>
        </View>

        <View style={styles.rightCol}>
          {code !== undefined ? (
            <Weather3DIcon code={code} isDay={isDay} size={50} />
          ) : loading ? (
            <View style={styles.iconSkeleton} />
          ) : null}
          {temp != null ? (
            <View style={styles.tempWrap}>
              <Text style={styles.temp}>{Math.round(temp)}</Text>
              <Text style={styles.tempDeg}>°</Text>
            </View>
          ) : loading ? (
            <View style={styles.tempSkeleton} />
          ) : (
            <Text style={styles.noTemp}>—</Text>
          )}
        </View>
      </View>

      <View style={[styles.bottomRow, compact && styles.bottomRowCompact]}>
        <View style={styles.condWrap}>
          <Text style={styles.cond} numberOfLines={1}>
            {info?.label || (loading ? 'Ładowanie…' : 'Brak danych')}
          </Text>
          {maxT != null || minT != null ? (
            <View style={styles.rangeWrap}>
              <Text style={styles.sep}>•</Text>
              <Text style={styles.maxT}>↑ {maxT == null ? '—' : `${Math.round(maxT)}°`}</Text>
              <Text style={styles.minT}>↓ {minT == null ? '—' : `${Math.round(minT)}°`}</Text>
            </View>
          ) : null}
        </View>

        {isGps ? (
          <Pressable
            onPress={event => {
              event.stopPropagation();
              onRetryGps();
            }}
            disabled={gpsBusy}
            style={[styles.gpsBtn, gpsBusy && { opacity: 0.6 }]}
            accessibilityLabel="Odśwież lokalizację GPS"
          >
            {gpsBusy ? (
              <ActivityIndicator size="small" color="#93c5fd" />
            ) : (
              <Icon name="navigation-2" size={12} color="#60a5fa" strokeWidth={2.2} />
            )}
            <Text style={styles.gpsBtnText}>Odśwież GPS</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={event => {
              event.stopPropagation();
              onDelete();
            }}
            style={styles.removeBtn}
            accessibilityLabel={`Usuń miasto ${city.name}`}
            hitSlop={6}
          >
            <Icon name="trash-2" size={15} color="#a1a1aa" strokeWidth={2.2} />
          </Pressable>
        )}
      </View>
      {savedLabel ? <Text style={styles.savedLabel}>{savedLabel}</Text> : null}
    </>
  );

  return (
    <Pressable
      onPress={onSelect}
      accessibilityLabel={`Wybierz miasto ${city.name}${subtitle ? `, ${subtitle}` : ''}`}
      style={({ pressed }) => [styles.card, isActive ? styles.cardActive : styles.cardIdle, pressed && { opacity: 0.88 }]}
    >
      {isActive ? (
        <LinearGradient
          colors={['rgba(23,37,84,0.55)', 'rgba(24,24,27,0.85)', 'rgba(24,24,27,0.92)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      {inner}
    </Pressable>
  );
}

export function CityModal({
  visible,
  onClose,
  cities,
  weatherMap,
  statusMap,
  activeIndex,
  gpsBusy,
  onSelectIndex,
  onDeleteCity,
  onAddCity,
  onRetryGps,
  onOpenSettings,
  toasts,
  onDismissToast,
}: CityModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const sheetRef = useRef<React.ComponentRef<typeof View>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const requestSeq = useRef(0);
  const [kbShift, setKbShift] = useState(0);
  const [dragY] = useState(() => new Animated.Value(0));
  const { width: viewportWidth } = useWindowDimensions();
  const compact = viewportWidth < 350;

  const resetSearch = useCallback(() => {
    setQuery('');
    setResults([]);
    setSearching(false);
    setSearchFailed(false);
  }, []);

  // Reset the drag offset and start at the top whenever the sheet is (re)opened.
  useEffect(() => {
    if (!visible) return;
    dragY.setValue(0);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [visible, dragY]);

  const dragResponder = useMemo(() => {
    const springBack = () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
    };
    const dismiss = () => {
      dragY.setValue(0);
      resetSearch();
      Keyboard.dismiss();
      onClose();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_evt, g) => {
        // gestureState.dy counts from the moment the pan is granted (after the
        // initial movement threshold), so 60 here corresponds to roughly the
        // PWA's 75 px drag-to-dismiss.
        if (g.dy > 60 || g.vy > 0.9) dismiss();
        else springBack();
      },
      onPanResponderTerminate: springBack,
    });
  }, [dragY, onClose, resetSearch]);

  // Lift the sheet above the keyboard only when the system did not resize the window itself.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const kbTop = e.endCoordinates.screenY;
      setTimeout(() => {
        sheetRef.current?.measureInWindow((_x, y, _w, h) => {
          setKbShift(Math.max(0, Math.round(y + h - kbTop)));
        });
      }, 150);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbShift(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const trimmed = query.trim();
  const hasSearchQuery = trimmed.length >= 2;

  useEffect(() => {
    if (!hasSearchQuery) return;
    let cancelled = false;
    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      if (cancelled || seq !== requestSeq.current) return;
      setSearching(true);
      setSearchFailed(false);
      try {
        const list = await searchCity(trimmed);
        if (!cancelled && seq === requestSeq.current) setResults(list);
      } catch {
        if (!cancelled && seq === requestSeq.current) {
          setResults([]);
          setSearchFailed(true);
        }
      } finally {
        if (!cancelled && seq === requestSeq.current) setSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, hasSearchQuery, searchAttempt]);

  const handleQueryChange = (text: string) => {
    const nextTrimmed = text.trim();
    if (nextTrimmed !== trimmed) {
      setResults([]);
      setSearchFailed(false);
      setSearching(nextTrimmed.length >= 2);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    setQuery(text);
  };

  const handleRetry = () => {
    if (!hasSearchQuery) return;
    setSearchFailed(false);
    setSearching(true);
    setSearchAttempt(attempt => attempt + 1);
  };

  const handleClose = () => {
    resetSearch();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    Keyboard.dismiss();
    onClose();
  };

  const visibleResults = hasSearchQuery ? results : [];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="Zamknij listę miast" />
        <Animated.View
          ref={sheetRef}
          style={[styles.sheet, compact && styles.sheetCompact, { transform: [{ translateY: kbShift > 0 ? -kbShift : dragY }] }]}
          accessibilityLabel="Lista miast"
        >
          <View {...dragResponder.panHandlers}>
            <Pressable onPress={handleClose} style={styles.handleZone} accessibilityLabel="Zamknij">
              <View style={styles.handle} />
            </Pressable>

            <View style={styles.titleRow}>
              <Text style={[styles.title, compact && styles.titleCompact]}>
                {hasSearchQuery ? 'Wyniki wyszukiwania' : `Moje lokalizacje (${cities.length})`}
              </Text>
              <Text style={[styles.hint, compact && styles.hintCompact]}>
                {hasSearchQuery ? 'Wybierz miasto, aby dodać' : 'Przeciągnij w dół / Cofnij'}
              </Text>
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {hasSearchQuery ? (
              searching && visibleResults.length === 0 ? (
                <View style={styles.stateBox}>
                  <ActivityIndicator size="small" color="#60a5fa" />
                  <Text style={styles.stateText}>Szukam „{trimmed}”…</Text>
                </View>
              ) : searchFailed ? (
                <View style={styles.stateBox}>
                  <Text style={styles.errorText}>
                    Nie udało się wyszukać miast. Sprawdź połączenie z internetem.
                  </Text>
                  <Pressable
                    onPress={handleRetry}
                    style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.8 }]}
                    accessibilityLabel="Spróbuj wyszukać ponownie"
                  >
                    <Icon name="refresh-cw" size={14} color="#93c5fd" strokeWidth={2.4} />
                    <Text style={styles.retryText}>Spróbuj ponownie</Text>
                  </Pressable>
                </View>
              ) : visibleResults.length === 0 ? (
                <Text style={styles.emptyText}>Nie znaleziono miast pasujących do „{trimmed}”</Text>
              ) : (
                visibleResults.map(item => {
                  const sub = placeSubtitle(item.admin1, item.country, item.country_code);
                  return (
                    <Pressable
                      key={`${item.id}-${item.latitude.toFixed(2)}-${item.longitude.toFixed(2)}`}
                      style={({ pressed }) => [styles.resultRow, pressed && styles.resultPressed]}
                      onPress={() => {
                        const added = onAddCity({
                          name: item.name,
                          latitude: item.latitude,
                          longitude: item.longitude,
                          source: 'manual',
                          updatedAt: Date.now(),
                          admin1: item.admin1,
                          countryCode: item.country_code,
                          country: item.country,
                        });
                        if (added) {
                          resetSearch();
                          scrollRef.current?.scrollTo({ y: 0, animated: false });
                          Keyboard.dismiss();
                        }
                      }}
                      accessibilityLabel={`Dodaj miasto ${item.name}${sub ? `, ${sub}` : ''}`}
                    >
                      <View style={styles.resultIcon}>
                        <Icon name="map-pin" size={15} color="#60a5fa" strokeWidth={2.2} />
                      </View>
                      <View style={styles.resultText}>
                        <Text style={styles.resultName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.resultSub} numberOfLines={1}>
                          {sub}
                        </Text>
                      </View>
                      <View style={styles.plusBtn}>
                        <Icon name="plus" size={14} color="#60a5fa" strokeWidth={2.4} />
                      </View>
                    </Pressable>
                  );
                })
              )
            ) : (
              cities.map((city, index) => {
                const key = cityKey(city);
                return (
                  <CityCard
                    key={`${key}-${index}`}
                    city={city}
                    weather={weatherMap[key]}
                    status={statusMap[key]}
                    isActive={index === activeIndex}
                    compact={compact}
                    gpsBusy={gpsBusy}
                    onSelect={() => {
                      onSelectIndex(index);
                      handleClose();
                    }}
                    onDelete={() => onDeleteCity(index)}
                    onRetryGps={onRetryGps}
                  />
                );
              })
            )}
          </ScrollView>

          <View style={styles.actionsRow}>
            <View style={styles.inputWrap}>
              <Icon name="search" size={16} color="#a1a1aa" strokeWidth={2.2} />
              <TextInput
                value={query}
                onChangeText={handleQueryChange}
                placeholder="Szukaj miasta..."
                placeholderTextColor="#71717a"
                style={styles.input}
                autoCorrect={false}
                autoCapitalize="words"
                autoComplete="off"
                returnKeyType="search"
                onSubmitEditing={() => Keyboard.dismiss()}
                accessibilityLabel="Szukaj miasta"
              />
              {searching ? <ActivityIndicator size="small" color="#60a5fa" /> : null}
              {query.length > 0 ? (
                <Pressable
                  onPress={() => handleQueryChange('')}
                  hitSlop={8}
                  accessibilityLabel="Wyczyść wyszukiwanie"
                >
                  <Icon name="x" size={14} color="#a1a1aa" strokeWidth={2.4} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => {
                handleClose();
                onOpenSettings();
              }}
              style={styles.squareBtn}
              accessibilityLabel="Ustawienia"
            >
              <Icon name="settings" size={18} color="#a1a1aa" strokeWidth={2.1} />
            </Pressable>
            <Pressable onPress={handleClose} style={styles.squareBtn} accessibilityLabel="Zamknij">
              <Icon name="x" size={18} color="#a1a1aa" strokeWidth={2.1} />
            </Pressable>
          </View>
        </Animated.View>
        {Platform.OS !== 'web' && toasts && onDismissToast ? <Toast toasts={toasts} onDismiss={onDismissToast} /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: 'rgba(24,24,27,0.97)',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    paddingTop: 4,
    paddingBottom: 20,
    paddingHorizontal: 16,
    gap: 12,
    boxShadow: '0px -10px 24px rgba(0, 0, 0, 0.8)',
  },
  sheetCompact: {
    paddingHorizontal: 12,
  },
  handleZone: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 40,
  },
  handle: {
    width: 48,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(161,161,170,0.8)',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 4,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  title: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#d4d4d8',
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  titleCompact: {
    fontSize: 11,
    letterSpacing: 0.6,
  },
  hint: {
    fontSize: 10,
    fontWeight: '500',
    color: '#71717a',
    flexShrink: 0,
  },
  hintCompact: {
    fontSize: 9,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    gap: 10,
    paddingVertical: 4,
  },
  card: {
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    overflow: 'hidden',
    boxShadow: '0px 6px 12px rgba(0, 0, 0, 0.4)',
  },
  cardIdle: {
    backgroundColor: 'rgba(24,24,27,0.55)',
    borderColor: 'rgba(255,255,255,0.10)',
  },
  cardActive: {
    backgroundColor: 'rgba(24,24,27,0.8)',
    borderColor: 'rgba(96,165,250,0.5)',
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 6,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: '#38bdf8',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  pinBox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxGps: {
    backgroundColor: 'rgba(59,130,246,0.20)',
    borderColor: 'rgba(96,165,250,0.30)',
  },
  cityName: {
    flexShrink: 1,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  subtitle: {
    paddingLeft: 32,
    fontSize: 12,
    color: '#a1a1aa',
    fontWeight: '500',
  },
  subtitleCompact: {
    paddingLeft: 0,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  iconSkeleton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tempWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 2,
  },
  temp: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '200',
    color: '#ffffff',
    letterSpacing: -1,
  },
  tempDeg: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '300',
    color: '#60a5fa',
    marginLeft: 1,
  },
  tempSkeleton: {
    width: 48,
    height: 32,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  noTemp: {
    fontSize: 20,
    color: '#a1a1aa',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    paddingLeft: 32,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  bottomRowCompact: {
    paddingLeft: 0,
  },
  condWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rangeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  cond: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
    color: '#e4e4e7',
  },
  sep: {
    fontSize: 12,
    fontWeight: '700',
    color: '#52525b',
  },
  maxT: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(251,191,36,0.9)',
  },
  minT: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(56,189,248,0.9)',
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.30)',
  },
  gpsBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#60a5fa',
  },
  removeBtn: {
    marginLeft: 8,
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedLabel: {
    marginTop: 8,
    paddingLeft: 32,
    fontSize: 11,
    color: '#fde68a',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  resultPressed: {
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  resultIcon: {
    width: 32,
    height: 32,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultText: {
    flex: 1,
    minWidth: 0,
  },
  resultName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  resultSub: {
    fontSize: 12,
    color: '#a1a1aa',
    marginTop: 1,
  },
  plusBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(59,130,246,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
    paddingHorizontal: 12,
  },
  stateText: {
    textAlign: 'center',
    fontSize: 12,
    color: '#a1a1aa',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.30)',
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#93c5fd',
  },
  emptyText: {
    textAlign: 'center',
    paddingVertical: 32,
    fontSize: 12,
    color: '#71717a',
  },
  errorText: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 17,
    color: '#f87171',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(39,39,42,0.8)',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 42,
    color: '#ffffff',
    fontSize: 14,
    padding: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  squareBtn: {
    width: 40,
    height: 40,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
