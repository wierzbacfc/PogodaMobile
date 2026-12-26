import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { SavedLocation } from '../lib/types';
import {
  calculateSolarPosition,
  getTwoHourSunshineNowcast,
  type SunshineInterval,
  type TwoHourSunshineNowcast,
} from '../lib/solar-ray';
import { getLocationSourceLabel } from '../lib/utils';
import { Icon } from './Icon';

interface SolarHorizonModalProps {
  visible: boolean;
  onClose: () => void;
  location: SavedLocation;
}

const minuteFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });

function formatSunshineInterval({ sunshineMinutes, uncertainDueToClouds }: SunshineInterval) {
  if (uncertainDueToClouds) return 'Słońce niepewne przez chmury';
  return sunshineMinutes === null ? 'Brak danych' : `${minuteFormat.format(sunshineMinutes)} min słońca`;
}

export function SolarHorizonModal({ visible, onClose, location }: SolarHorizonModalProps) {
  const { latitude, longitude } = location;
  const locationKey = `${latitude}:${longitude}`;
  const [forecast, setForecast] = useState<{ locationKey: string; data: TwoHourSunshineNowcast | null } | null>(null);
  const [selectedIntervalIndex, setSelectedIntervalIndex] = useState(0);
  const currentRequest = useRef<AbortController | null>(null);
  const [spin] = useState(() => new Animated.Value(0));
  const [dragY] = useState(() => new Animated.Value(0));

  // Reset the drag offset whenever the sheet is (re)opened.
  useEffect(() => {
    if (visible) dragY.setValue(0);
  }, [visible, dragY]);

  const dragResponder = useMemo(() => {
    const springBack = () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
    };
    const dismiss = () => {
      dragY.setValue(0);
      onClose();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_evt, g) => {
        // dy counts from the pan grant, so 60 here is roughly the PWA's 75 px.
        if (g.dy > 60 || g.vy > 0.9) dismiss();
        else springBack();
      },
      onPanResponderTerminate: springBack,
    });
  }, [dragY, onClose]);

  const nowcast = forecast?.locationKey === locationKey ? forecast.data : null;
  const loading = forecast?.locationKey !== locationKey;
  const solarPos = Number.isFinite(latitude) && Number.isFinite(longitude)
    ? calculateSolarPosition(latitude, longitude)
    : null;
  const activeInterval = nowcast?.intervals[selectedIntervalIndex];
  const hasUncertainClouds = nowcast?.intervals.some(interval => interval.uncertainDueToClouds) ?? false;
  const forecastEnd = nowcast?.intervals[nowcast.intervals.length - 1]?.end;
  const sunriseDuringForecast = nowcast?.sunrise && forecastEnd !== undefined && nowcast.sunrise.time < forecastEnd
    ? nowcast.sunrise : null;
  const locationLabel = getLocationSourceLabel(location.source);
  const displayCityName = location.name;

  const runFetch = useCallback((request: AbortController) => {
    currentRequest.current = request;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      Promise.resolve().then(() => {
        if (!request.signal.aborted) setForecast({ locationKey, data: null });
      });
      return;
    }
    const timer = setTimeout(() => request.abort(), 10_000);
    getTwoHourSunshineNowcast(latitude, longitude, new Date(), request.signal)
      .then(data => {
        if (!request.signal.aborted) setForecast({ locationKey, data });
      })
      .catch(() => {
        if (!request.signal.aborted) setForecast({ locationKey, data: null });
      })
      .finally(() => {
        clearTimeout(timer);
      });
  }, [latitude, longitude, locationKey]);

  useEffect(() => {
    if (!visible) return;
    const request = new AbortController();
    runFetch(request);
    return () => request.abort();
  }, [visible, runFetch]);

  const handleRefresh = () => {
    currentRequest.current?.abort();
    const request = new AbortController();
    setSelectedIntervalIndex(0);
    setForecast(null);
    runFetch(request);
  };

  useEffect(() => {
    if (!visible || !loading) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, loading, spin]);

  const refreshRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  if (!visible) return null;

  const headerSubtitle = `${displayCityName}${locationLabel ? ` • ${locationLabel}` : ''}${nowcast ? ` • ${nowcast.rangeLabel}` : ''}`;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Zamknij nasłonecznienie" />
        <Animated.View style={[styles.sheet, { transform: [{ translateY: dragY }] }]} accessibilityLabel="Nasłonecznienie">
          <View {...dragResponder.panHandlers}>
            <View style={styles.handleZone}>
              <View style={styles.handle} />
            </View>

            <View style={styles.header}>
            <View style={styles.headerLeft}>
              <LinearGradient
                colors={['rgba(245,158,11,0.28)', 'rgba(250,204,21,0.16)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.headerIcon}
              >
                <Icon name="sun" size={20} color="#fbbf24" strokeWidth={2} />
              </LinearGradient>
              <View style={styles.headerText}>
                <View style={styles.titleRow}>
                  <Text style={styles.heading}>Nasłonecznienie</Text>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>Prognoza na 2 h</Text>
                  </View>
                </View>
                <Text style={styles.subtitle}>{headerSubtitle}</Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={handleRefresh}
                disabled={loading}
                style={({ pressed }) => [styles.iconBtn, loading && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                accessibilityLabel="Odśwież dane"
              >
                <Animated.View style={{ transform: [{ rotate: refreshRotate }] }}>
                  <Icon name="refresh-cw" size={16} color={loading ? '#fbbf24' : '#d4d4d8'} strokeWidth={2.2} />
                </Animated.View>
              </Pressable>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
                accessibilityLabel="Zamknij okno"
              >
                <Icon name="x" size={18} color="#d4d4d8" strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <Text style={styles.loadingText}>Pobieram prognozę nasłonecznienia…</Text>
            ) : nowcast?.isNight ? (
              <View style={styles.nightCard}>
                <Text style={styles.nightTitle}>Najbliższy wschód słońca</Text>
                <Text style={styles.nightTime}>{nowcast.sunrise?.label ?? 'Brak godziny w prognozie'}</Text>
                <Text style={styles.nightNote}>Najbliższe 2 godziny po zmroku</Text>
              </View>
            ) : nowcast && activeInterval ? (
              <>
                <View style={styles.summaryRow}>
                  <View style={styles.summaryCard}>
                    <Text style={styles.summaryLabel}>Najbliższe 2 godziny</Text>
                    <Text style={styles.summaryValue}>
                      {nowcast.totalSunshineMinutes === null
                        ? (hasUncertainClouds ? 'Niepewna prognoza' : 'Brak pełnych danych')
                        : `${minuteFormat.format(nowcast.totalSunshineMinutes)} min słońca`}
                    </Text>
                  </View>
                  <View style={styles.summaryCard}>
                    <Text style={styles.summaryLabel}>
                      {sunriseDuringForecast ? 'Wschód słońca'
                        : nowcast.totalSunshineMinutes === null ? 'Najlepsze z dostępnych okien' : 'Najlepsze okno'}
                    </Text>
                    <Text style={[styles.summaryValue, styles.summaryValueAmber]}>
                      {sunriseDuringForecast?.label ?? nowcast.bestWindow?.label
                        ?? (nowcast.totalSunshineMinutes === null ? 'Brak potwierdzonego okna' : 'Brak przejaśnień')}
                    </Text>
                  </View>
                </View>

                <View style={styles.chartCard}>
                  <Text style={styles.chartTitle}>Minuty słońca w każdym kwadransie</Text>
                  {sunriseDuringForecast && nowcast.bestWindow ? (
                    <Text style={styles.bestWindowNote}>
                      {nowcast.totalSunshineMinutes === null ? 'Najlepsze z dostępnych okien' : 'Najlepsze okno'}{' '}
                      <Text style={styles.bestWindowValue}>{nowcast.bestWindow.label}</Text>
                    </Text>
                  ) : null}
                  <SunshineChart
                    forecast={nowcast}
                    selectedIndex={selectedIntervalIndex}
                    onSelect={setSelectedIntervalIndex}
                  />
                  <View style={styles.activeRow}>
                    <Text style={styles.activeLabel}>{activeInterval.label}</Text>
                    <Text style={styles.activeValue}>{formatSunshineInterval(activeInterval)}</Text>
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.errorCard}>
                <Icon name="circle-alert" size={16} color="#fcd34d" strokeWidth={2.2} />
                <Text style={styles.errorText}>Dane o nasłonecznieniu są niedostępne.</Text>
                <Pressable
                  onPress={handleRefresh}
                  style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.75 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.retryText}>Spróbuj ponownie</Text>
                </Pressable>
              </View>
            )}

            {solarPos ? (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Wysokość słońca {minuteFormat.format(solarPos.elevation)}°</Text>
                {nowcast?.sunset ? (
                  <Text style={styles.footerText}>Zachód słońca {nowcast.sunset.label}</Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function SunshineChart({ forecast, selectedIndex, onSelect }: {
  forecast: TwoHourSunshineNowcast;
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const { bestWindow, intervals, sunset } = forecast;
  const start = intervals[0].start;
  const end = intervals[intervals.length - 1].end;
  const sunsetPosition = sunset && sunset.time >= start && sunset.time <= end
    ? ((sunset.time - start) / (end - start)) * 100 : null;

  return (
    <View style={styles.chartWrap}>
      {sunsetPosition !== null ? (
        <View pointerEvents="none" style={[styles.sunsetLine, { left: `${sunsetPosition}%` }]} />
      ) : null}
      <View style={styles.chartGrid}>
        {intervals.map((interval, index) => {
          const { start: intervalStart, label, sunshineMinutes } = interval;
          const isBestWindow = !!bestWindow && intervalStart >= bestWindow.start && intervalStart < bestWindow.end;
          const selected = selectedIndex === index;
          const barHeight = sunshineMinutes === null ? 0 : Math.max(0, Math.min(100, (sunshineMinutes / 15) * 100));
          return (
            <Pressable
              key={intervalStart}
              onPress={() => onSelect(index)}
              style={[styles.chartCol, selected && styles.chartColSelected]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}, ${formatSunshineInterval(interval)}${isBestWindow ? ', w najlepszym oknie' : ''}`}
            >
              <View style={styles.barTrack}>
                {sunshineMinutes === null ? (
                  <Text style={styles.barEmpty}>—</Text>
                ) : (
                  <View
                    style={[
                      styles.bar,
                      { height: `${barHeight}%`, backgroundColor: isBestWindow ? 'rgba(251,191,36,0.8)' : 'rgba(125,211,252,0.7)' },
                    ]}
                  />
                )}
              </View>
              <Text style={[styles.barLabel, selected && { color: '#bae6fd' }]}>{label.slice(0, 5)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.86)',
  },
  sheet: {
    width: '100%',
    maxWidth: 512,
    maxHeight: '92%',
    alignSelf: 'center',
    backgroundColor: 'rgba(9,9,11,0.97)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
    boxShadow: '0px -12px 24px rgba(0, 0, 0, 0.9)',
  },
  handleZone: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
  },
  handle: {
    width: 48,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    boxShadow: '0px 0px 8px rgba(251, 191, 36, 0.3)',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  heading: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.30)',
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#fcd34d',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    color: '#a1a1aa',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexGrow: 0,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 22,
    gap: 16,
  },
  loadingText: {
    paddingVertical: 20,
    textAlign: 'center',
    fontSize: 14,
    color: '#d4d4d8',
  },
  nightCard: {
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  nightTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  nightTime: {
    marginTop: 4,
    fontSize: 24,
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  nightNote: {
    marginTop: 4,
    fontSize: 12,
    color: '#d4d4d8',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    minWidth: 0,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#d4d4d8',
  },
  summaryValue: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  summaryValueAmber: {
    color: '#fcd34d',
  },
  chartCard: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    gap: 12,
  },
  chartTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  bestWindowNote: {
    fontSize: 12,
    color: '#d4d4d8',
  },
  bestWindowValue: {
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    position: 'relative',
  },
  sunsetLine: {
    position: 'absolute',
    top: 0,
    height: 64,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#fb923c',
    zIndex: 10,
  },
  chartGrid: {
    flexDirection: 'row',
    borderRadius: 12,
    backgroundColor: 'rgba(9,9,11,0.5)',
    paddingVertical: 2,
  },
  chartCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 1,
    borderRadius: 8,
  },
  chartColSelected: {
    backgroundColor: 'rgba(56,189,248,0.20)',
  },
  barTrack: {
    height: 56,
    width: '60%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.20)',
  },
  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  barEmpty: {
    fontSize: 11,
    color: '#a1a1aa',
  },
  barLabel: {
    fontSize: 9,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  activeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 4,
  },
  activeLabel: {
    fontSize: 14,
    color: '#d4d4d8',
  },
  activeValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  errorCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  errorText: {
    flex: 1,
    minWidth: 120,
    fontSize: 14,
    color: '#e4e4e7',
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    rowGap: 4,
    paddingHorizontal: 4,
  },
  footerText: {
    fontSize: 12,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
});
