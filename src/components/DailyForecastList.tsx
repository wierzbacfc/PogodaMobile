import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
import { UniversalSvg } from './UniversalSvg';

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

const ringSvgCache = new Map<string, string>();
function buildRingSvg(prob: number | null): string {
  const key = prob === null ? 'null' : String(Math.round(Math.max(0, Math.min(100, prob))));
  const hit = ringSvgCache.get(key);
  if (hit) return hit;
  const clamped = prob === null ? null : Math.round(Math.max(0, Math.min(100, prob)));
  const stroke = (clamped ?? 0) >= 60 ? '#22d3ee' : '#38bdf8';
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
    <circle cx="18" cy="18" r="15.9155" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="3" />
    ${
      clamped !== null
        ? `<circle cx="18" cy="18" r="15.9155" fill="none" stroke="${stroke}" stroke-width="3.2" stroke-dasharray="${clamped}, 100" stroke-linecap="round" transform="rotate(-90 18 18)" />`
        : ''
    }
  </svg>`;
  ringSvgCache.set(key, xml);
  return xml;
}

const dropletSvgCache = new Map<string, string>();
function buildDropletSvg(sumMm: number): string {
  const q = Math.round(Math.max(0, Math.min(15, sumMm)) * 2) / 2;
  const high = sumMm >= 8 ? 'h' : 'l';
  const border = sumMm >= 5 ? 'b' : 's';
  const key = `${q}_${high}_${border}`;
  const hit = dropletSvgCache.get(key);
  if (hit) return hit;
  const level = 22 - Math.max(3, Math.min(21, (q / 15) * 19 + 3));
  const top = sumMm >= 8 ? '#fb7185' : '#38bdf8';
  const bottom = sumMm >= 8 ? '#e11d48' : '#0284c7';
  const d = 'M8 1.5 C8 1.5 2 9.5 2 14.5 A6 6 0 0 0 14 14.5 C14 9.5 8 1.5 8 1.5 Z';
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 22">
    <defs>
      <clipPath id="dc_${key}"><path d="${d}" /></clipPath>
      <linearGradient id="dg_${key}" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="${bottom}" />
        <stop offset="100%" stop-color="${top}" />
      </linearGradient>
    </defs>
    <path d="${d}" fill="rgba(255,255,255,0.12)" stroke="${sumMm >= 5 ? 'rgba(56,189,248,0.85)' : 'rgba(255,255,255,0.4)'}" stroke-width="1.3" />
    <g clip-path="url(#dc_${key})">
      <rect x="0" y="${level.toFixed(1)}" width="16" height="22" fill="url(#dg_${key})" />
    </g>
    <circle cx="5.5" cy="11.5" r="1" fill="#ffffff" opacity="0.85" />
  </svg>`;
  dropletSvgCache.set(key, xml);
  return xml;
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
                style={[styles.row, isOpen && styles.rowOpen]}
                accessibilityState={{ expanded: isOpen }}
              >
                {/* Day + short date */}
                <View style={styles.dayCol}>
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
                  <Weather3DIcon code={code} isDay={true} size={20} />
                </View>

                {/* Radar droplet gauge */}
                <View style={styles.dropletCol}>
                  {missingSum ? (
                    <Text style={styles.missingText} numberOfLines={1}>
                      — mm · {formatPrecipitationProbability(prob)}
                    </Text>
                  ) : showDroplet ? (
                    <View style={styles.dropletRow}>
                      <View style={styles.gaugeWrap}>
                        <UniversalSvg xml={buildRingSvg(prob)} width={22} height={22} />
                        <View style={styles.gaugeDrop}>
                          <UniversalSvg xml={buildDropletSvg(precipSum)} width={12} height={14} />
                        </View>
                      </View>
                      <View style={styles.precipTextCol}>
                        <Text style={styles.probText}>{formatPrecipitationProbability(prob)}</Text>
                        {precipSum >= 0.05 ? (
                          <Text style={styles.mmText} numberOfLines={1}>
                            {precipSum >= 10 ? Math.round(precipSum) : precipSum.toFixed(1)} mm
                          </Text>
                        ) : (
                          <Text style={styles.mmTiny} numberOfLines={1}>
                            &lt;0.1 mm
                          </Text>
                        )}
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.dryText}>{formatPrecipitationProbability(prob)}</Text>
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
                    size={11}
                    color={isOpen ? '#60a5fa' : '#71717a'}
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
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(24,24,27,0.5)',
    padding: 16,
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
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#a1a1aa',
  },
  dayBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 12,
    gap: 4,
  },
  rowOpen: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  dayCol: {
    width: 66,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
    flexShrink: 0,
  },
  dayName: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: '#e4e4e7',
    flexShrink: 1,
  },
  dayDate: {
    fontSize: 10,
    lineHeight: 12,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  todayText: {
    color: '#60a5fa',
    fontWeight: '700',
  },
  todayDate: {
    color: 'rgba(147,197,253,0.8)',
    fontWeight: '600',
  },
  weekendText: {
    color: 'rgba(252,211,77,0.9)',
  },
  weekendDate: {
    color: 'rgba(253,230,138,0.7)',
  },
  iconCol: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dropletCol: {
    width: 56,
    paddingLeft: 1,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  gaugeWrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeDrop: {
    position: 'absolute',
    top: 4,
    left: 5,
  },
  precipTextCol: {
    justifyContent: 'center',
  },
  probText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  mmText: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '600',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  mmTiny: {
    fontSize: 7.5,
    lineHeight: 10,
    fontWeight: '500',
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  missingText: {
    fontSize: 10,
    color: '#d4d4d8',
  },
  dryText: {
    fontSize: 10,
    fontWeight: '500',
    color: '#71717a',
    fontVariant: ['tabular-nums'],
  },
  minTemp: {
    width: 22,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    position: 'relative',
    marginHorizontal: 2,
    minWidth: 20,
  },
  barPos: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barGrad: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 3,
  },
  todayDot: {
    position: 'absolute',
    top: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#18181b',
    marginLeft: -5,
  },
  maxTemp: {
    width: 22,
    textAlign: 'left',
    fontSize: 12,
    fontWeight: '700',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  chevronCol: {
    width: 12,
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
    paddingTop: 8,
    paddingBottom: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.02)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  expand14Text: {
    fontSize: 12,
    fontWeight: '600',
    color: '#60a5fa',
  },
});
