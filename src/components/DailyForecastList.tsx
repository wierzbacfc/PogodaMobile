import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { DailyData, HourlyData } from '../lib/types';
import {
  formatPrecipitationProbability,
  getDayLabel,
  isWeekendDay,
} from '../lib/utils';
import { getRepresentativeDailyWeatherCode } from '../lib/weather-codes';
import { CardRainOverlay, type RainIntensity } from './CardRainOverlay';
import { DayDetailChart } from './DayDetailChart';
import { Icon } from './Icon';

interface DailyForecastListProps {
  daily: DailyData;
  hourly: HourlyData;
  todayDateKey: string;
  currentIdx: number;
  dailyStartIdx: number;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onHorizontalLock?: (locked: boolean) => void;
  rainIntensity?: RainIntensity;
  rainPaused?: boolean;
}

function getDotGlowColor(temp: number): string {
  if (temp < 10) return 'rgba(56,189,248,0.95)';
  if (temp < 18) return 'rgba(45,212,191,0.95)';
  if (temp < 24) return 'rgba(251,191,36,0.95)';
  return 'rgba(249,115,22,0.95)';
}

export const DailyForecastList = React.memo(function DailyForecastList({
  daily,
  hourly,
  todayDateKey,
  currentIdx,
  dailyStartIdx,
  isExpanded,
  onExpandedChange,
  onHorizontalLock,
  rainIntensity = 'none',
  rainPaused = false,
}: DailyForecastListProps) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const isExpanded14 = isExpanded ?? localExpanded;
  const toggleExpanded14 = () => {
    const next = !isExpanded14;
    if (onExpandedChange) onExpandedChange(next);
    else setLocalExpanded(next);
  };
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const { width: winW } = useWindowDimensions();
  const compact = winW < 345;

  const totalDays = Math.min(14, Math.max(0, daily.time.length - dailyStartIdx));
  const visibleCount = isExpanded14 ? totalDays : Math.min(7, totalDays);
  const currentTemp = hourly.temperature_2m[currentIdx] ?? null;

  const { globalMin, globalSpan } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < visibleCount; i++) {
      const idx = dailyStartIdx + i;
      const mn = daily.temperature_2m_min[idx];
      const mx = daily.temperature_2m_max[idx];
      if (mn != null) min = Math.min(min, mn);
      if (mx != null) max = Math.max(max, mx);
    }
    if (!Number.isFinite(min)) return { globalMin: 0, globalSpan: 20 };
    return { globalMin: min, globalSpan: Math.max(1, max - min) };
  }, [daily, dailyStartIdx, visibleCount]);

  return (
    <View style={styles.rainShell}>
    <View style={styles.card}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionTitleRow}>
          <Icon name="calendar" size={14} color="#60a5fa" strokeWidth={2.2} />
          <Text style={styles.title}>PROGNOZA {visibleCount}-DNIOWA</Text>
        </View>
      </View>

      {Array.from({ length: visibleCount }).map((_, i) => {
        const idx = dailyStartIdx + i;
        const dateStr = daily.time[idx];
        const minT = daily.temperature_2m_min[idx];
        const maxT = daily.temperature_2m_max[idx];
        const prob = daily.precipitation_probability_max?.[idx] ?? null;
        const sumRaw = daily.precipitation_sum?.[idx];
        const missingSum = sumRaw == null;
        const precipSum = sumRaw ?? 0;
        const code = getRepresentativeDailyWeatherCode(dateStr, idx, daily, hourly);
        const isToday = dateStr === todayDateKey;
        const isWeekend = isWeekendDay(dateStr);
        const isOpen = expandedDate === dateStr;

        const hasRange = minT != null && maxT != null;
        const leftPct = hasRange ? Math.max(0, Math.min(100, ((minT - globalMin) / globalSpan) * 100)) : 0;
        const widthPct = hasRange
          ? Math.max(8, Math.min(100 - leftPct, ((maxT - minT) / globalSpan) * 100))
          : 0;
        const dotPct =
          isToday && hasRange && currentTemp !== null
            ? Math.max(0, Math.min(100, ((currentTemp - minT) / Math.max(1, maxT - minT)) * 100))
            : null;

        const showDroplet = !missingSum && ((prob ?? 0) >= 15 || precipSum > 0);

        return (
          <View key={dateStr}>
            {i === 7 ? (
              <View style={styles.secondWeekSep}>
                <View style={styles.sepLine} />
                <Text style={styles.sepLabel}>DRUGI TYDZIEŃ</Text>
                <View style={styles.sepLine} />
              </View>
            ) : null}

            <View style={[i > 0 && i !== 7 && styles.dayBorder]}>
              <Pressable
                onPress={() => setExpandedDate(prev => (prev === dateStr ? null : dateStr))}
                style={[styles.row, compact && styles.rowCompact, isOpen && styles.rowOpen]}
                accessibilityState={{ expanded: isOpen }}
              >
                {/* Day + short date stacked */}
                <View style={[styles.dayCol, compact && styles.dayColCompact]}>
                  <Text
                    style={[
                      styles.dayName,
                      isToday ? styles.todayText : isWeekend ? styles.weekendText : null,
                    ]}
                    numberOfLines={1}
                  >
                    {getDayLabel(dateStr, todayDateKey)}
                  </Text>
                  <Text
                    style={[
                      styles.dayDate,
                      isToday ? styles.todayDate : isWeekend ? styles.weekendDate : null,
                    ]}
                  >
                    {dateStr.slice(8, 10)}.{dateStr.slice(5, 7)}
                  </Text>
                </View>

                {/* Weather icon */}
                <View style={styles.iconCol}>
                  <Weather3DIcon code={code} isDay={true} size={24} />
                </View>

                {/* Precipitation probability + optional mm */}
                <View style={[styles.dropletCol, compact && styles.dropletColCompact]}>
                  {missingSum ? (
                    <Text style={styles.missingText}>—</Text>
                  ) : showDroplet ? (
                    <View style={styles.precipStack}>
                      <View style={styles.probLine}>
                        <Icon name="droplets" size={11} color="#38bdf8" strokeWidth={2.4} />
                        <Text style={styles.probText}>{formatPrecipitationProbability(prob)}</Text>
                      </View>
                      {precipSum >= 0.1 ? (
                        <Text style={styles.mmText} numberOfLines={1}>
                          {precipSum >= 10 ? Math.round(precipSum) : precipSum.toFixed(1).replace('.', ',')} mm
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.dryText}>—</Text>
                  )}
                </View>

                {/* Min Temp */}
                <Text style={styles.minTemp}>{minT == null ? '—' : `${Math.round(minT)}°`}</Text>

                {/* Range bar + today's current temperature dot */}
                <View style={styles.barTrack}>
                  {hasRange ? (
                    <View style={[styles.barPos, { left: `${leftPct}%`, width: `${widthPct}%` }]}>
                      <LinearGradient
                        colors={['#2dd4bf', '#fbbf24', '#f97316']}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.barGrad}
                      />
                    </View>
                  ) : null}
                  {dotPct !== null && currentTemp !== null ? (
                    <View
                      style={[
                        styles.todayDot,
                        {
                          left: `${leftPct + (widthPct * dotPct) / 100}%`,
                          boxShadow: `0px 0px 5px ${getDotGlowColor(currentTemp)}`,
                        },
                      ]}
                    />
                  ) : null}
                </View>

                {/* Max Temp */}
                <Text style={styles.maxTemp}>{maxT == null ? '—' : `${Math.round(maxT)}°`}</Text>

                {/* Expand chevron */}
                <View style={styles.chevronCol}>
                  <Icon
                    name="chevron-right"
                    size={13}
                    color={isOpen ? '#60a5fa' : '#a1a1aa'}
                    strokeWidth={2.4}
                    style={isOpen ? { transform: [{ rotate: '90deg' }] } : undefined}
                  />
                </View>
              </Pressable>

              {isOpen ? (
                <DayDetailChart
                  dateStr={dateStr}
                  isToday={isToday}
                  currentIdx={currentIdx}
                  hourly={hourly}
                  onHorizontalLock={onHorizontalLock}
                />
              ) : null}
            </View>
          </View>
        );
      })}

      {totalDays > 7 ? (
        <Pressable onPress={toggleExpanded14} style={styles.expand14Btn} accessibilityState={{ expanded: isExpanded14 }}>
          <Text style={styles.expand14Text}>
            {isExpanded14
              ? 'Zwiń do 7 dni'
              : totalDays === 8
                ? 'Pokaż kolejny dzień'
                : `Pokaż kolejne ${totalDays - 7} dni`}
          </Text>
          <Icon
            name="chevron-down"
            size={14}
            color="#60a5fa"
            strokeWidth={2.2}
            style={isExpanded14 ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </Pressable>
      ) : null}
    </View>
    <CardRainOverlay intensity={rainIntensity} paused={rainPaused} seed={3} borderRadius={24} density="card" />
    </View>
  );
});

const styles = StyleSheet.create({
  rainShell: {
    position: 'relative',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(11,13,20,0.82)',
    paddingHorizontal: 14,
    paddingVertical: 15,
    boxShadow: '0px 10px 16px rgba(0, 0, 0, 0.35)',
  },
  sectionHead: {
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: '#e4e4e7',
  },
  dayBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 12,
    gap: 7,
  },
  rowCompact: {
    gap: 5,
  },
  rowOpen: {
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  dayCol: {
    width: 62,
    flexDirection: 'column',
    gap: 1,
    flexShrink: 0,
  },
  dayColCompact: {
    width: 54,
  },
  dayName: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
    color: '#f4f4f5',
  },
  dayDate: {
    fontSize: 11,
    lineHeight: 13,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  todayText: {
    color: '#60a5fa',
    fontWeight: '700',
  },
  todayDate: {
    color: 'rgba(147,197,253,0.85)',
    fontWeight: '600',
  },
  weekendText: {
    color: 'rgba(252,211,77,0.95)',
  },
  weekendDate: {
    color: 'rgba(253,230,138,0.75)',
  },
  iconCol: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dropletCol: {
    width: 56,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropletColCompact: {
    width: 48,
  },
  precipStack: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  probLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  probText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '700',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  mmText: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '600',
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  missingText: {
    fontSize: 11,
    color: '#a1a1aa',
  },
  dryText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#52525b',
  },
  minTemp: {
    width: 28,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
    color: '#cbd5e1',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  barTrack: {
    flex: 1,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    position: 'relative',
    marginHorizontal: 2,
    minWidth: 36,
  },
  barPos: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 3.5,
    overflow: 'hidden',
  },
  barGrad: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 3.5,
  },
  todayDot: {
    position: 'absolute',
    top: -2,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#18181b',
    marginLeft: -5.5,
  },
  maxTemp: {
    width: 28,
    textAlign: 'left',
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  chevronCol: {
    width: 14,
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  secondWeekSep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 4,
  },
  sepLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  sepLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: '#a1a1aa',
    textTransform: 'uppercase',
  },
  expand14Btn: {
    width: '100%',
    marginTop: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  expand14Text: {
    fontSize: 13,
    fontWeight: '600',
    color: '#60a5fa',
  },
});
