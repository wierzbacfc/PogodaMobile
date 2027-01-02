import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import {
  DEFAULT_COMMUTE_HOURS,
  getCommuteAnalysis,
  type CommuteHourDetail,
  type CommuteHours,
  type CommuteVerdict,
} from '../lib/cycling';
import type { AirQualityData, DailyData, HourlyData, SavedLocation } from '../lib/types';
import { formatCitySubtitle, formatTemp } from '../lib/utils';
import { getWeatherInfo } from '../lib/weather-codes';
import { CardRainOverlay, type RainIntensity } from './CardRainOverlay';
import { CommuteHoursDialog } from './CommuteHoursDialog';
import { Icon } from './Icon';
import { SummaryTiles } from './SummaryTiles';
import { UniversalSvg } from './UniversalSvg';

function glowSvg(rgb: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="rgb(${rgb})" stop-opacity="0.28"/><stop offset="55%" stop-color="rgb(${rgb})" stop-opacity="0.10"/><stop offset="100%" stop-color="rgb(${rgb})" stop-opacity="0"/></radialGradient></defs><rect width="100" height="100" fill="url(#g)"/></svg>`;
}
const GLOW_DAY = glowSvg('251,191,36');
const GLOW_NIGHT = glowSvg('129,140,248');

interface HeroCardProps {
  location: SavedLocation;
  hourly: HourlyData;
  daily: DailyData;
  currentIdx: number;
  dailyIdx: number;
  airQuality?: AirQualityData | null;
  lastUpdated?: number;
  isFromCache?: boolean;
  isFallback?: boolean;
  isRefreshing?: boolean;
  onRefresh: () => void;
  onOpenCities: () => void;
  commuteHours?: CommuteHours;
  onChangeCommuteHours?: (next: CommuteHours) => void;
  now?: number;
  rainIntensity?: RainIntensity;
  rainPaused?: boolean;
}

function getVerdictColors(verdict: CommuteVerdict) {
  if (verdict === 'yes') {
    return { bg: 'rgba(16,185,129,0.2)', border: 'rgba(52,211,153,0.4)', text: '#6ee7b7' };
  }
  if (verdict === 'warning') {
    return { bg: 'rgba(245,158,11,0.2)', border: 'rgba(251,191,36,0.4)', text: '#fcd34d' };
  }
  return { bg: 'rgba(244,63,94,0.2)', border: 'rgba(251,113,133,0.4)', text: '#fda4af' };
}

function formatBikeScheduleForBar(schedule: string, narrow: boolean): string {
  if (!narrow) return schedule;
  return schedule.replace(/(\d{2}):00/g, '$1');
}

function formatBikeReasonForBar(reason: string, narrow: boolean): string {
  if (!narrow) return reason;
  const aqiElevated = /^Podwyższone AQI \((\d+)\)$/i.exec(reason);
  if (aqiElevated) return `AQI ${aqiElevated[1]}`;
  const aqiPoor = /^Słabe powietrze \(AQI (\d+)\)$/i.exec(reason);
  if (aqiPoor) return `AQI ${aqiPoor[1]}`;
  const rainRisk = /^Ryzyko opadów \((\d+%)\)$/i.exec(reason);
  if (rainRisk) return `Opady ${rainRisk[1]}`;
  const windGusts = /^Porywy wiatru \(([^)]+)\)$/i.exec(reason);
  if (windGusts) return `Wiatr ${windGusts[1]}`;
  if (reason === 'Brak danych o powietrzu') return 'Brak AQI';
  if (reason === 'Możliwe utrudnienia') return 'Utrudnienia';
  return reason;
}

function formatUpdatedAt(ts: number, olderDay: boolean): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (olderDay) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}.${mo}, ${hh}:${mm}`;
  }
  return `${hh}:${mm}`;
}

function HourMiniCard({ h }: { h: CommuteHourDetail }) {
  const hasPrecip = (h.precipitation ?? 0) > 0;
  return (
    <View style={styles.miniCard}>
      <Text style={styles.miniTime}>{h.timeStr}</Text>
      <View style={styles.miniIconWrap}>
        <Weather3DIcon code={h.weatherCode} isDay={h.isDay} size={20} />
      </View>
      <Text style={styles.miniTemp}>{formatTemp(h.temp)}</Text>
      <Text style={styles.miniFeels}>odcz. {formatTemp(h.feelsLike)}</Text>
      <View style={[styles.miniPrecipBadge, hasPrecip && styles.miniPrecipBadgeWet]}>
        <Icon name="droplets" size={7} color={hasPrecip ? '#67e8f9' : '#71717a'} strokeWidth={2.4} />
        <Text style={[styles.miniPrecipText, hasPrecip && { color: '#67e8f9' }]} numberOfLines={1}>
          {h.precipitation === null ? '— mm' : hasPrecip ? `${h.precipitation}mm` : '0 mm'}
        </Text>
      </View>
      <Text style={styles.miniWind} numberOfLines={1}>
        💨 {h.windSpeed} km/h
      </Text>
    </View>
  );
}

export const HeroCard = React.memo(function HeroCard({
  location,
  hourly,
  daily,
  currentIdx,
  dailyIdx,
  airQuality,
  lastUpdated,
  isFromCache = false,
  isFallback = false,
  isRefreshing = false,
  onRefresh,
  onOpenCities,
  commuteHours = DEFAULT_COMMUTE_HOURS,
  onChangeCommuteHours,
  now,
  rainIntensity = 'none',
  rainPaused = false,
}: HeroCardProps) {
  const [expandedCard, setExpandedCard] = useState<'bike' | null>(null);
  const [hoursDialogOpen, setHoursDialogOpen] = useState(false);
  const [spin] = useState(() => new Animated.Value(0));
  const { width: viewportW } = useWindowDimensions();
  const isNarrowBar = viewportW < 380;
  const isUltraNarrowBar = viewportW < 340;

  useEffect(() => {
    if (!isRefreshing) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [isRefreshing, spin]);

  const currentTemp = hourly.temperature_2m[currentIdx] ?? null;
  const feelsLike = hourly.apparent_temperature[currentIdx] ?? null;
  const weatherCode = hourly.weathercode[currentIdx] ?? 0;
  const isDay = hourly.is_day[currentIdx] === 1;
  const weatherInfo = getWeatherInfo(weatherCode, isDay);
  const minTemp = daily.temperature_2m_min[dailyIdx] ?? null;
  const maxTemp = daily.temperature_2m_max[dailyIdx] ?? null;

  const commute = useMemo(
    () => getCommuteAnalysis(hourly, currentIdx, airQuality ?? undefined, commuteHours),
    [hourly, currentIdx, airQuality, commuteHours],
  );

  const displaySubtitle = formatCitySubtitle(location);

  const isOlderDay = useMemo(() => {
    if (!lastUpdated) return false;
    const d = new Date(lastUpdated);
    const now = new Date();
    return d.getFullYear() !== now.getFullYear() || d.getMonth() !== now.getMonth() || d.getDate() !== now.getDate();
  }, [lastUpdated]);

  const [fallbackNow] = useState(() => Date.now());
  const clockNow = now ?? fallbackNow;
  const isStaleCache = isFromCache && (!lastUpdated || clockNow - lastUpdated > 15 * 60 * 1000);
  const isSaved = isFallback || isStaleCache;
  const refreshLabel = lastUpdated
    ? `${isSaved ? 'Zapis · ' : ''}${formatUpdatedAt(lastUpdated, isOlderDay || isFallback)}`
    : 'Odśwież';

  const hasRange = minTemp !== null && maxTemp !== null;
  const currentPosPct =
    currentTemp !== null && hasRange
      ? Math.max(0, Math.min(100, ((currentTemp - minTemp) / Math.max(1, maxTemp - minTemp)) * 100))
      : null;

  const spinRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={styles.rainShell}>
    <LinearGradient
      colors={['rgba(24,26,34,0.92)', 'rgba(11,13,20,0.86)', 'rgba(11,13,20,0.92)']}
      locations={[0, 0.5, 1]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.card}
    >
      {/* Specular top highlight rim */}
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.3)', 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.topRim}
      />

      {/* 1. Header: City + freshness refresh pill */}
      <View style={styles.header}>
        <Pressable onPress={onOpenCities} style={styles.cityLeft}>
          <View style={styles.pinBadge}>
            <Icon name={location.source === 'gps' ? 'navigation-2' : 'map-pin'} size={14} color="#60a5fa" strokeWidth={2.2} />
          </View>
          <View style={styles.cityTextCol}>
            <Text style={styles.cityName} numberOfLines={1}>
              {location.name}
            </Text>
            {displaySubtitle ? (
              <Text style={styles.citySub} numberOfLines={1}>
                {displaySubtitle}
              </Text>
            ) : null}
          </View>
        </Pressable>

        <Pressable
          onPress={onRefresh}
          disabled={isRefreshing}
          style={[styles.refreshPill, isSaved && styles.refreshPillSaved]}
          accessibilityLabel={refreshLabel}
        >
          {isRefreshing ? (
            <Animated.View style={{ transform: [{ rotate: spinRotate }] }}>
              <Icon name="refresh-cw" size={11} color="#60a5fa" strokeWidth={2.4} />
            </Animated.View>
          ) : (
            <View style={[styles.liveDot, isSaved ? styles.liveDotSaved : styles.liveDotFresh]} />
          )}
          <Text style={[styles.refreshText, isSaved && { color: 'rgba(253,230,138,0.9)' }]}>{refreshLabel}</Text>
        </Pressable>
      </View>

      {/* 2. Central Core: Grand Temp + Feels Like + Min/Max Capsule | 3D Icon + Condition */}
      <View style={styles.coreRow}>
        <View style={styles.coreLeft}>
          <View style={styles.tempRow}>
            <Text style={styles.bigTemp}>
              {currentTemp === null ? '—' : Math.round(currentTemp)}
            </Text>
            {currentTemp !== null ? <Text style={styles.degreeSign}>°</Text> : null}
          </View>

          <View style={styles.feelsRow}>
            <Text style={styles.feelsLabel}>Odczuwalna</Text>
            <Text style={styles.feelsVal}>{formatTemp(feelsLike)}</Text>
          </View>

          {minTemp !== null || maxTemp !== null ? (
            <View style={styles.rangeCapsule}>
              <View style={styles.rangeEnd}>
                <View style={styles.rangeBadgeAmber}>
                  <Icon name="arrow-up" size={9} color="#fbbf24" strokeWidth={2.8} />
                </View>
                <Text style={styles.maxText}>{formatTemp(maxTemp)}</Text>
              </View>

              <View style={styles.spectrumTrack}>
                <LinearGradient
                  colors={['rgba(34,211,238,0.8)', 'rgba(52,211,153,0.8)', 'rgba(251,191,36,0.8)']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.spectrumFill}
                />
                {currentPosPct !== null ? (
                  <View style={[styles.spectrumDot, { left: `${currentPosPct}%` }]} />
                ) : null}
              </View>

              <View style={styles.rangeEnd}>
                <View style={styles.rangeBadgeCyan}>
                  <Icon name="arrow-down" size={9} color="#22d3ee" strokeWidth={2.8} />
                </View>
                <Text style={styles.minText}>{formatTemp(minTemp)}</Text>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.coreRight}>
          <View style={styles.iconCenter}>
            <View style={styles.iconGlow} pointerEvents="none">
              <UniversalSvg xml={isDay ? GLOW_DAY : GLOW_NIGHT} width={150} height={150} />
            </View>
            <Weather3DIcon code={weatherCode} isDay={isDay} size={80} />
            <Text style={styles.condLabel} numberOfLines={2}>
              {weatherInfo.label}
            </Text>
          </View>
        </View>
      </View>

      {/* 3. Wind & AQI Summary Tiles + WindAirDetails bubble */}
      <SummaryTiles hourly={hourly} currentIdx={currentIdx} airQuality={airQuality} />

      {/* 4. Commute / Rower Bar */}
      <Pressable
        onPress={() => setExpandedCard(prev => (prev === 'bike' ? null : 'bike'))}
        style={[styles.bikeBar, isUltraNarrowBar && styles.bikeBarCompact, expandedCard === 'bike' && styles.bikeBarOpen]}
        accessibilityRole="button"
        accessibilityState={{ expanded: expandedCard === 'bike' }}
      >
        <View style={styles.bikeLeft}>
          <View style={styles.bikeIconBox}>
            <Icon name="bike" size={13} color="#34d399" strokeWidth={2.2} />
          </View>
          <View style={styles.bikeTextCol}>
            <Text style={styles.bikeTitle}>Rower</Text>
            <Text style={[styles.bikeSchedule, isUltraNarrowBar && styles.bikeScheduleCompact]} numberOfLines={1}>
              {formatBikeScheduleForBar(commute.compactSchedule, isNarrowBar)}
            </Text>
          </View>
        </View>

        <View style={styles.bikeRight}>
          <View style={[styles.bikeBadge, isNarrowBar && styles.bikeBadgeCompact, { backgroundColor: verdictColorsFor(commute.canRideOverall).bg, borderColor: verdictColorsFor(commute.canRideOverall).border }]}>
            <Text style={[styles.bikeBadgeText, { color: verdictColorsFor(commute.canRideOverall).text }]} numberOfLines={1}>
              {formatBikeReasonForBar(commute.compactReason, isNarrowBar)}
            </Text>
          </View>
          <Icon
            name="chevron-down"
            size={14}
            color={expandedCard === 'bike' ? '#34d399' : '#a1a1aa'}
            strokeWidth={2.2}
            style={expandedCard === 'bike' ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </View>
      </Pressable>

      {/* Bike speech bubble */}
      {expandedCard === 'bike' ? (
        <View style={styles.bubbleWrap}>
          <View style={styles.bubbleOuter}>
            <View style={styles.bubblePointer} />

            {/* Bubble header */}
            <View style={styles.bubbleHead}>
              <View style={styles.bubbleTitleRow}>
                <Icon name="bike" size={15} color="#34d399" strokeWidth={2.2} />
                <Text style={styles.bubbleTitle} numberOfLines={1}>
                  Rower • {commute.contextTitle}
                </Text>
              </View>
              <View style={styles.bubbleActions}>
                <Pressable onPress={() => setHoursDialogOpen(true)} style={styles.hoursBtn}>
                  <Icon name="clock" size={13} color="#6ee7b7" strokeWidth={2.2} />
                  <Text style={styles.hoursBtnText}>Godziny</Text>
                </Pressable>
                <Pressable onPress={() => setExpandedCard(null)} style={styles.bubbleClose} accessibilityLabel="Zamknij">
                  <Icon name="x" size={13} color="#d4d4d8" strokeWidth={2.4} />
                </Pressable>
              </View>
            </View>

            {/* Section 1: Najbliższe godziny */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeadRow}>
                <View style={styles.sectionTitleRow}>
                  <Icon name="clock" size={11} color="#34d399" strokeWidth={2.4} />
                  <Text style={styles.sectionTitle}>Najbliższe godziny</Text>
                </View>
                <Text style={styles.sectionHint}>Bieżące warunki</Text>
              </View>
              <View style={styles.hoursGrid}>
                {commute.immediateHours.map((hr, idx) => (
                  <HourMiniCard key={`${hr.dateStr}-${hr.timeStr}-${idx}`} h={hr} />
                ))}
              </View>
            </View>

            {/* Section 2: Okna dojazdów */}
            <View style={{ gap: 8 }}>
              <View style={styles.sectionTitleRow}>
                <Icon name="bike" size={11} color="#60a5fa" strokeWidth={2.4} />
                <Text style={styles.sectionTitle}>Okna dojazdów • {commute.targetDateFormatted}</Text>
              </View>

              {commute.windows.map((win, wIdx) => {
                const wc = getVerdictColors(win.canRide);
                const nextDay = win.dateStr !== commute.targetDateStr;
                return (
                  <View key={`${win.type}-${win.dateStr}-${wIdx}`} style={styles.windowCard}>
                    <View style={styles.windowHeadRow}>
                      <View style={styles.windowTitleRow}>
                        <Icon
                          name={win.type === 'morning' ? 'sunrise' : 'sunset'}
                          size={13}
                          color={win.type === 'morning' ? '#fbbf24' : '#fb923c'}
                          strokeWidth={2.2}
                        />
                        <Text style={styles.windowTitle} numberOfLines={1}>
                          {win.title}
                        </Text>
                        <Text style={styles.windowTime} numberOfLines={1}>
                          ({win.timeRange}
                          {nextDay ? ', następnego dnia' : ''})
                        </Text>
                      </View>
                      <View style={[styles.windowBadge, { backgroundColor: wc.bg, borderColor: wc.border }]}>
                        <Text style={[styles.windowBadgeText, { color: wc.text }]}>{win.verdictLabel}</Text>
                      </View>
                    </View>
                    <View style={styles.hoursGrid}>
                      {win.hours.map((hr, idx) => (
                        <HourMiniCard key={`${hr.dateStr}-${hr.timeStr}-${idx}`} h={hr} />
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      ) : null}

      {hoursDialogOpen ? (
        <CommuteHoursDialog
          initialHours={commuteHours}
          onSave={next => onChangeCommuteHours?.(next)}
          onClose={() => setHoursDialogOpen(false)}
        />
      ) : null}
    </LinearGradient>
    <CardRainOverlay intensity={rainIntensity} paused={rainPaused} seed={1} borderRadius={24} density="hero" />
    </View>
  );
});

function verdictColorsFor(verdict: CommuteVerdict) {
  return getVerdictColors(verdict);
}

const styles = StyleSheet.create({
  rainShell: {
    position: 'relative',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 16,
    gap: 10,
    overflow: 'hidden',
    boxShadow: '0px 16px 24px rgba(0, 0, 0, 0.6)',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 32,
    right: 32,
    height: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  pinBadge: {
    width: 28,
    height: 28,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  cityName: {
    fontSize: 20,
    lineHeight: 23,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.5,
  },
  citySub: {
    fontSize: 11,
    lineHeight: 13,
    color: '#d4d4d8',
    marginTop: 1,
  },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    flexShrink: 0,
  },
  refreshPillSaved: {
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderColor: 'rgba(251,191,36,0.25)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveDotFresh: {
    backgroundColor: '#34d399',
    boxShadow: '0px 0px 3px rgba(52, 211, 153, 0.8)',
  },
  liveDotSaved: {
    backgroundColor: '#fbbf24',
    boxShadow: '0px 0px 3px rgba(251, 191, 36, 0.8)',
  },
  refreshText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '500',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  coreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
  },
  coreLeft: {
    flexShrink: 0,
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bigTemp: {
    fontSize: 64,
    fontWeight: '300',
    color: '#ffffff',
    lineHeight: 66,
    letterSpacing: -3,
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  degreeSign: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '400',
    color: '#22d3ee',
    marginLeft: 4,
  },
  feelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  feelsLabel: {
    fontSize: 13,
    color: '#e4e4e7',
    fontWeight: '500',
  },
  feelsVal: {
    fontSize: 13,
    color: '#ffffff',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rangeCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignSelf: 'flex-start',
    boxShadow: '0px 4px 8px rgba(0, 0, 0, 0.35)',
  },
  rangeEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rangeBadgeAmber: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeBadgeCyan: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(6,182,212,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  minText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  spectrumTrack: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    position: 'relative',
    overflow: 'hidden',
  },
  spectrumFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 2,
  },
  spectrumDot: {
    position: 'absolute',
    top: 0,
    width: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ffffff',
    marginLeft: -3,
  },
  coreRight: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 4,
  },
  iconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlow: {
    position: 'absolute',
    top: -35,
    width: 150,
    height: 150,
  },
  condLabel: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    lineHeight: 17,
    maxWidth: 140,
  },
  bikeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginTop: 2,
  },
  bikeBarCompact: {
    paddingHorizontal: 9,
  },
  bikeBarOpen: {
    borderColor: 'rgba(52,211,153,0.6)',
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  bikeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  bikeIconBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bikeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  bikeTitle: {
    fontSize: 10.5,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: '#a7f3d0',
  },
  bikeSchedule: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  bikeScheduleCompact: {
    fontSize: 11.5,
  },
  bikeRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
    flexShrink: 0,
  },
  bikeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: 152,
  },
  bikeBadgeCompact: {
    paddingHorizontal: 7,
    maxWidth: 122,
  },
  bikeBadgeText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
  bubbleWrap: {
    marginTop: 4,
    position: 'relative',
  },
  bubbleOuter: {
    borderRadius: 16,
    backgroundColor: 'rgba(9,9,11,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    padding: 14,
    gap: 12,
    boxShadow: '0px 16px 20px rgba(0, 0, 0, 0.7)',
  },
  bubblePointer: {
    position: 'absolute',
    top: -7,
    left: 18,
    width: 12,
    height: 12,
    backgroundColor: 'rgba(9,9,11,0.95)',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    transform: [{ rotate: '45deg' }],
    zIndex: 20,
  },
  bubbleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bubbleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  bubbleTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: '#ffffff',
    flexShrink: 1,
  },
  bubbleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  hoursBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 8,
  },
  hoursBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  bubbleClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 6,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#e4e4e7',
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  sectionHint: {
    fontSize: 10.5,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  hoursGrid: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 2,
  },
  miniCard: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
  },
  miniTime: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  miniIconWrap: {
    marginVertical: 4,
  },
  miniTemp: {
    fontSize: 12.5,
    lineHeight: 15,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  miniFeels: {
    fontSize: 10,
    lineHeight: 12,
    color: '#d4d4d8',
    marginBottom: 4,
  },
  miniPrecipBadge: {
    width: '100%',
    paddingVertical: 2,
    paddingHorizontal: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  miniPrecipBadgeWet: {
    backgroundColor: 'rgba(6,182,212,0.2)',
    borderColor: 'rgba(34,211,238,0.3)',
  },
  miniPrecipText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  miniWind: {
    fontSize: 10,
    lineHeight: 12,
    color: '#d4d4d8',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  windowCard: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 6,
  },
  windowHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  windowTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  windowTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
    flexShrink: 0,
  },
  windowTime: {
    fontSize: 10,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  windowBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    flexShrink: 0,
  },
  windowBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
  },
});
