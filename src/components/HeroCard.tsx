import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import {
  DEFAULT_COMMUTE_HOURS,
  getCommuteAnalysis,
  type CommuteHours,
  type CommuteVerdict,
} from '../lib/cycling';
import type { AirQualityData, DailyData, HourlyData, SavedLocation } from '../lib/types';
import { formatTemp, formatVisibilityKm } from '../lib/utils';
import { getWeatherInfo } from '../lib/weather-codes';
import { SummaryTiles } from './SummaryTiles';

interface HeroCardProps {
  location: SavedLocation;
  hourly: HourlyData;
  daily: DailyData;
  currentIdx: number;
  dailyIdx: number;
  airQuality?: AirQualityData | null;
  lastUpdated?: number;
  isFromCache?: boolean;
  isRefreshing?: boolean;
  onRefresh: () => void;
  onOpenCities: () => void;
  commuteHours?: CommuteHours;
  onChangeCommuteHours?: (next: CommuteHours) => void;
}

function getVerdictColors(verdict: CommuteVerdict) {
  if (verdict === 'yes') {
    return { bg: 'rgba(16,185,129,0.18)', border: 'rgba(52,211,153,0.42)', text: '#6ee7b7' };
  }
  if (verdict === 'warning') {
    return { bg: 'rgba(245,158,11,0.18)', border: 'rgba(251,191,36,0.42)', text: '#fcd34d' };
  }
  return { bg: 'rgba(244,63,94,0.2)', border: 'rgba(251,113,133,0.44)', text: '#fda4af' };
}

export function HeroCard({
  location,
  hourly,
  daily,
  currentIdx,
  dailyIdx,
  airQuality,
  lastUpdated,
  isFromCache = false,
  isRefreshing = false,
  onRefresh,
  onOpenCities,
  commuteHours = DEFAULT_COMMUTE_HOURS,
  onChangeCommuteHours,
}: HeroCardProps) {
  const [bikeOpen, setBikeOpen] = useState(false);
  const [editingHours, setEditingHours] = useState(false);

  const currentTemp = hourly.temperature_2m[currentIdx] ?? null;
  const feelsLike = hourly.apparent_temperature[currentIdx] ?? null;
  const weatherCode = hourly.weathercode[currentIdx] ?? 0;
  const isDay = hourly.is_day[currentIdx] === 1;
  const weatherInfo = getWeatherInfo(weatherCode, isDay);
  const minTemp = daily.temperature_2m_min[dailyIdx] ?? null;
  const maxTemp = daily.temperature_2m_max[dailyIdx] ?? null;
  const visibilityM = hourly.visibility?.[currentIdx] ?? null;
  const isFog = weatherCode === 45 || weatherCode === 48;

  const commute = useMemo(
    () => getCommuteAnalysis(hourly, currentIdx, airQuality ?? undefined, commuteHours),
    [hourly, currentIdx, airQuality, commuteHours],
  );
  const verdictColors = getVerdictColors(commute.canRideOverall);

  const subtitle =
    location.source === 'gps'
      ? 'Pozycja GPS'
      : location.source === 'default'
        ? 'Lokalizacja domyślna'
        : location.admin1 || 'Wybrane miasto';

  const updatedStr = useMemo(() => {
    if (!lastUpdated) return 'Odśwież';
    const d = new Date(lastUpdated);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return isFromCache ? `Zapis · ${hh}:${mm}` : `${hh}:${mm}`;
  }, [lastUpdated, isFromCache]);

  const hasRange = minTemp !== null && maxTemp !== null;
  const currentPosPct =
    currentTemp !== null && hasRange
      ? Math.max(0, Math.min(100, ((currentTemp - minTemp) / Math.max(1, maxTemp - minTemp)) * 100))
      : null;

  const shiftHour = (field: 'departure' | 'return', delta: number) => {
    if (!onChangeCommuteHours) return;
    const cur = parseInt(commuteHours[field].slice(0, 2), 10);
    const next = ((cur + delta) % 24 + 24) % 24;
    const str = `${String(next).padStart(2, '0')}:00`;
    onChangeCommuteHours({ ...commuteHours, [field]: str });
  };

  return (
    <View style={styles.card}>
      {/* Specular top highlight rim like PWA */}
      <View style={styles.topRim} />

      {/* 1. Header: City + Freshness refresh button */}
      <View style={styles.header}>
        <Pressable onPress={onOpenCities} style={styles.cityLeft}>
          <View style={styles.pinBadge}>
            <Text style={styles.pinIcon}>{location.source === 'gps' ? '➤' : '●'}</Text>
          </View>
          <View style={styles.cityTextCol}>
            <Text style={styles.cityName} numberOfLines={1}>
              {location.name}
            </Text>
            <Text style={styles.citySub} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={onRefresh}
          disabled={isRefreshing}
          style={[styles.refreshPill, isFromCache && styles.refreshPillStale]}
        >
          <View
            style={[
              styles.liveDot,
              { backgroundColor: isRefreshing ? '#60a5fa' : isFromCache ? '#fbbf24' : '#34d399' },
            ]}
          />
          <Text style={styles.refreshText}>{isRefreshing ? 'Odświeżam...' : updatedStr}</Text>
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

          {hasRange ? (
            <View style={styles.rangeCapsule}>
              <View style={styles.rangeEnd}>
                <View style={styles.upBadge}>
                  <Text style={styles.upArrow}>↑</Text>
                </View>
                <Text style={styles.maxText}>{formatTemp(maxTemp)}</Text>
              </View>

              <View style={styles.spectrumTrack}>
                <LinearGradient
                  colors={['#22d3ee', '#34d399', '#fbbf24']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.spectrumFill}
                />
                {currentPosPct !== null ? (
                  <View style={[styles.spectrumDot, { left: `${currentPosPct}%` }]} />
                ) : null}
              </View>

              <View style={styles.rangeEnd}>
                <View style={styles.downBadge}>
                  <Text style={styles.downArrow}>↓</Text>
                </View>
                <Text style={styles.minText}>{formatTemp(minTemp)}</Text>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.coreRight}>
          <View style={styles.iconCenter}>
            <Weather3DIcon code={weatherCode} isDay={isDay} size={84} />
            <Text style={styles.condLabel} numberOfLines={2}>
              {weatherInfo.label}
              {isFog ? ` · ${formatVisibilityKm(visibilityM)}` : ''}
            </Text>
          </View>
        </View>
      </View>

      {/* 3. Compact 48px Wind & AQI Summary Tiles (PWA layout) */}
      <SummaryTiles hourly={hourly} currentIdx={currentIdx} airQuality={airQuality} />

      {/* 4. Commute / Rower Bar (PWA parity) */}
      <Pressable
        onPress={() => setBikeOpen(prev => !prev)}
        style={[styles.bikeBar, bikeOpen && styles.bikeBarOpen]}
      >
        <View style={styles.bikeLeft}>
          <View style={styles.bikeIconBox}>
            <Text style={styles.bikeEmoji}>🚲</Text>
          </View>
          <Text style={styles.bikeSchedule} numberOfLines={1}>
            Rower • {commute.compactSchedule}
          </Text>
        </View>

        <View style={styles.bikeRight}>
          <View
            style={[
              styles.bikeBadge,
              { backgroundColor: verdictColors.bg, borderColor: verdictColors.border },
            ]}
          >
            <Text style={[styles.bikeBadgeText, { color: verdictColors.text }]}>
              {commute.compactReason}
            </Text>
          </View>
          <Text style={styles.bikeChevron}>{bikeOpen ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {bikeOpen ? (
        <View style={styles.bikeBubble}>
          <View style={styles.bikeBubbleHead}>
            <Text style={styles.bikeBubbleTitle}>Rower • {commute.contextTitle}</Text>
            <Pressable
              onPress={() => setEditingHours(prev => !prev)}
              style={styles.hoursBtn}
            >
              <Text style={styles.hoursBtnText}>{editingHours ? 'Gotowe' : 'Godziny'}</Text>
            </Pressable>
          </View>

          {editingHours ? (
            <View style={styles.hoursEditor}>
              <View style={styles.hourControl}>
                <Text style={styles.hourControlLabel}>Wyjazd</Text>
                <View style={styles.stepper}>
                  <Pressable onPress={() => shiftHour('departure', -1)} style={styles.stepBtn}>
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepVal}>{commuteHours.departure}</Text>
                  <Pressable onPress={() => shiftHour('departure', 1)} style={styles.stepBtn}>
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.hourControl}>
                <Text style={styles.hourControlLabel}>Powrót</Text>
                <View style={styles.stepper}>
                  <Pressable onPress={() => shiftHour('return', -1)} style={styles.stepBtn}>
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.stepVal}>{commuteHours.return}</Text>
                  <Pressable onPress={() => shiftHour('return', 1)} style={styles.stepBtn}>
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}

          <Text style={styles.bikeAdvice}>{commute.detailedAdvice}</Text>

          {/* Nearest 4 hours */}
          <View style={styles.bikeHoursRow}>
            {commute.immediateHours.map(hr => (
              <View key={`${hr.dateStr}-${hr.timeStr}`} style={styles.bikeHourPill}>
                <Text style={styles.bikeHrTime}>{hr.timeStr}</Text>
                <Text style={styles.bikeHrTemp}>{formatTemp(hr.temp)}</Text>
                <Text style={styles.bikeHrSub}>
                  {hr.windSpeed ? `${Math.round(hr.windSpeed)} km/h` : '—'}
                </Text>
                <Text style={[styles.bikeHrRain, !hr.isRain && { color: '#71717a' }]}>
                  {hr.precipitation && hr.precipitation >= 0.1
                    ? `${hr.precipitation.toFixed(1)} mm`
                    : 'sucho'}
                </Text>
              </View>
            ))}
          </View>

          {/* Commute Windows */}
          {commute.windows.map(win => {
            const wc = getVerdictColors(win.canRide);
            return (
              <View key={`${win.type}-${win.dateStr}`} style={styles.windowRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.windowTitle}>
                    {win.title} · {win.timeRange}
                  </Text>
                  <Text style={styles.windowSub}>
                    {win.tempMin}–{win.tempMax}° · wiatr {Math.round(win.avgWind)} (porywy{' '}
                    {Math.round(win.maxGusts)}) km/h ·{' '}
                    {win.totalPrecip > 0 ? `${win.totalPrecip.toFixed(1)} mm` : 'sucho'}
                  </Text>
                </View>
                <View style={[styles.bikeBadge, { backgroundColor: wc.bg, borderColor: wc.border }]}>
                  <Text style={[styles.bikeBadgeText, { color: wc.text }]}>{win.verdictLabel}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(11,13,20,0.78)',
    padding: 14,
    gap: 8,
    overflow: 'hidden',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.28)',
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
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  pinBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: 'rgba(59,130,246,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinIcon: {
    fontSize: 12,
    color: '#60a5fa',
  },
  cityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  cityName: {
    fontSize: 19,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  citySub: {
    fontSize: 11,
    color: '#d4d4d8',
    marginTop: 1,
  },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  refreshPillStale: {
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderColor: 'rgba(251,191,36,0.3)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  refreshText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  coreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 2,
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
    fontWeight: '200',
    color: '#ffffff',
    lineHeight: 68,
    letterSpacing: -3,
    fontVariant: ['tabular-nums'],
  },
  degreeSign: {
    fontSize: 34,
    fontWeight: '300',
    color: '#22d3ee',
    marginLeft: 2,
    marginTop: 4,
  },
  feelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  feelsLabel: {
    fontSize: 12,
    color: '#d4d4d8',
    fontWeight: '500',
  },
  feelsVal: {
    fontSize: 12,
    color: '#ffffff',
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  rangeCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.11)',
    alignSelf: 'flex-start',
  },
  rangeEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  upBadge: {
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upArrow: {
    fontSize: 9,
    fontWeight: '800',
    color: '#fbbf24',
  },
  maxText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  downBadge: {
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: 'rgba(34,211,238,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downArrow: {
    fontSize: 9,
    fontWeight: '800',
    color: '#22d3ee',
  },
  minText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  spectrumTrack: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
    position: 'relative',
    overflow: 'visible',
  },
  spectrumFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 2,
    opacity: 0.85,
  },
  spectrumDot: {
    position: 'absolute',
    top: -1,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
    marginLeft: -3,
  },
  coreRight: {
    flex: 1,
    alignItems: 'flex-end',
    paddingRight: 2,
  },
  iconCenter: {
    alignItems: 'center',
    maxWidth: 136,
  },
  iconGlow: {
    position: 'absolute',
    top: 4,
    width: 78,
    height: 78,
    borderRadius: 39,
  },
  condLabel: {
    marginTop: 4,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#f4f4f5',
    textAlign: 'center',
    lineHeight: 16,
  },
  bikeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginTop: 2,
  },
  bikeBarOpen: {
    borderColor: 'rgba(52,211,153,0.55)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  bikeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  bikeIconBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bikeEmoji: {
    fontSize: 10,
  },
  bikeSchedule: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  bikeRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginLeft: 4,
  },
  bikeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  bikeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  bikeChevron: {
    fontSize: 9,
    color: '#a1a1aa',
  },
  bikeBubble: {
    borderRadius: 16,
    backgroundColor: 'rgba(8,10,16,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    padding: 12,
    gap: 9,
  },
  bikeBubbleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bikeBubbleTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  hoursBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  hoursBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6ee7b7',
  },
  hoursEditor: {
    flexDirection: 'row',
    gap: 8,
  },
  hourControl: {
    flex: 1,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    gap: 5,
  },
  hourControlLabel: {
    fontSize: 10,
    color: '#a1a1aa',
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
  },
  stepVal: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  bikeAdvice: {
    fontSize: 11.5,
    lineHeight: 16,
    color: '#d4d4d8',
  },
  bikeHoursRow: {
    flexDirection: 'row',
    gap: 6,
  },
  bikeHourPill: {
    flex: 1,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  bikeHrTime: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#a1a1aa',
  },
  bikeHrTemp: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  bikeHrSub: {
    fontSize: 9,
    color: '#93c5fd',
  },
  bikeHrRain: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#38bdf8',
  },
  windowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  windowTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  windowSub: {
    fontSize: 10,
    color: '#a1a1aa',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
