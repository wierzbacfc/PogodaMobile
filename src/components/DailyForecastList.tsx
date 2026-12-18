import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { DailyData, HourlyData } from '../lib/types';
import {
  formatHourShort,
  formatMm,
  formatPrecipitationProbability,
  formatTemp,
  getDayLabel,
  getSmoothTempColor,
  getSmoothWindColor,
  getSvgSpline,
  isWeekendDay,
} from '../lib/utils';
import { getRepresentativeDailyWeatherCode } from '../lib/weather-codes';
import { UniversalSvg } from './UniversalSvg';

interface DailyForecastListProps {
  daily: DailyData;
  hourly: HourlyData;
  todayDateKey: string;
  currentIdx: number;
  dailyStartIdx: number;
}

function buildDropletGaugeSvg(prob: number | null, sumMm: number, uid: string): string {
  const dash = prob != null ? Math.max(0, Math.min(100, prob)) : 0;
  const fillLevel = Math.max(3, Math.min(20, (Math.min(sumMm, 15) / 15) * 17 + 3));
  const topY = 22 - fillLevel;
  const ringColor = (prob ?? 0) >= 60 ? '#22d3ee' : '#38bdf8';
  const liquidTop = sumMm >= 8 ? '#fb7185' : '#38bdf8';
  const liquidBot = sumMm >= 8 ? '#e11d48' : '#0284c7';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">
    <defs>
      <clipPath id="dc_${uid}">
        <path d="M18 10 C18 10 13.5 16 13.5 19.8 A4.5 4.5 0 0 0 22.5 19.8 C22.5 16 18 10 18 10 Z" />
      </clipPath>
      <linearGradient id="dg_${uid}" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="${liquidBot}" />
        <stop offset="100%" stop-color="${liquidTop}" />
      </linearGradient>
    </defs>
    <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2.8" />
    ${
      prob !== null
        ? `<circle cx="18" cy="18" r="15.5" fill="none" stroke="${ringColor}" stroke-width="3" stroke-dasharray="${dash}, 100" stroke-linecap="round" transform="rotate(-90 18 18)" />`
        : ''
    }
    <path d="M18 10 C18 10 13.5 16 13.5 19.8 A4.5 4.5 0 0 0 22.5 19.8 C22.5 16 18 10 18 10 Z" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.42)" stroke-width="1.1" />
    <g clip-path="url(#dc_${uid})">
      <rect x="12" y="${(8 + topY * 0.78).toFixed(1)}" width="12" height="18" fill="url(#dg_${uid})" />
    </g>
    <circle cx="16.4" cy="17.5" r="0.9" fill="#ffffff" opacity="0.85" />
  </svg>`;
}

function buildDayDetailSvg(dateStr: string, hourly: HourlyData): string {
  const pts: { hour: string; temp: number; feels: number | null; precip: number; wind: number }[] = [];

  for (let i = 0; i < hourly.time.length; i++) {
    if (!hourly.time[i].startsWith(dateStr)) continue;
    const t = hourly.temperature_2m[i];
    if (t === null) continue;
    const hrNum = parseInt(hourly.time[i].slice(11, 13), 10);
    if (hrNum % 2 !== 0) continue;
    pts.push({
      hour: formatHourShort(hourly.time[i]),
      temp: t,
      feels: hourly.apparent_temperature[i] ?? null,
      precip: hourly.precipitation[i] ?? 0,
      wind: hourly.windspeed_10m[i] ?? 0,
    });
  }

  if (pts.length < 2) return '';

  const w = 316;
  const h = 114;
  const xStart = 16;
  const xEnd = 300;
  const stepX = (xEnd - xStart) / (pts.length - 1);
  const xs = pts.map((_, i) => xStart + i * stepX);

  const allT = pts.flatMap(p => (p.feels !== null ? [p.temp, p.feels] : [p.temp]));
  const minT = Math.min(...allT);
  const maxT = Math.max(...allT);
  const span = Math.max(4, maxT - minT);
  const lo = minT - span * 0.14;
  const hi = maxT + span * 0.14;
  const mapY = (v: number) => 60 - ((v - lo) / (hi - lo)) * 38;

  const tCoords = pts.map((p, i) => ({ x: xs[i], y: mapY(p.temp) }));
  const fCoords = pts.flatMap((p, i) => (p.feels !== null ? [{ x: xs[i], y: mapY(p.feels) }] : []));

  const tPath = getSvgSpline(tCoords);
  const fPath = fCoords.length >= 2 ? getSvgSpline(fCoords) : '';
  const hasRain = pts.some(p => p.precip >= 0.1);
  const maxRain = Math.max(1.5, ...pts.map(p => p.precip));

  const rainBars = hasRain
    ? pts
        .map((p, i) => {
          if (p.precip < 0.1) return '';
          const bh = Math.max(4, (p.precip / maxRain) * 18);
          return `<rect x="${(xs[i] - 7).toFixed(1)}" y="${(86 - bh).toFixed(1)}" width="14" height="${bh.toFixed(1)}" rx="2.5" fill="#38bdf8" opacity="0.78" />
            <text x="${xs[i].toFixed(1)}" y="${(84 - bh).toFixed(1)}" text-anchor="middle" fill="#bae6fd" font-family="sans-serif" font-size="7" font-weight="700">${formatMm(p.precip)}</text>`;
        })
        .join('')
    : '';

  const labels = pts
    .map((p, i) => {
      const y = tCoords[i].y;
      return `
        <text x="${xs[i].toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="8.5" font-weight="800">${Math.round(p.temp)}°</text>
        <text x="${xs[i].toFixed(1)}" y="99" text-anchor="middle" fill="${getSmoothWindColor(p.wind)}" font-family="sans-serif" font-size="7.5" font-weight="700">${Math.round(p.wind)}</text>
        <text x="${xs[i].toFixed(1)}" y="110" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="8">${p.hour}</text>
      `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
    ${fPath ? `<path d="${fPath}" fill="none" stroke="rgba(224,242,254,0.72)" stroke-width="1.4" stroke-dasharray="3.5 2.5" />` : ''}
    <path d="${tPath}" fill="none" stroke="${getSmoothTempColor(pts[Math.floor(pts.length / 2)].temp)}" stroke-width="2.2" stroke-linecap="round" />
    ${rainBars}
    ${labels}
  </svg>`;
}

export function DailyForecastList({
  daily,
  hourly,
  todayDateKey,
  currentIdx,
  dailyStartIdx,
}: DailyForecastListProps) {
  const [isExpanded14, setIsExpanded14] = useState(false);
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
    <View style={styles.card}>
      <View style={styles.sectionHead}>
        <Text style={styles.title}>PROGNOZA {visibleCount}-DNIOWA</Text>
      </View>

      {Array.from({ length: visibleCount }).map((_, i) => {
        const idx = dailyStartIdx + i;
        const dateStr = daily.time[idx];
        const minT = daily.temperature_2m_min[idx];
        const maxT = daily.temperature_2m_max[idx];
        const prob = daily.precipitation_probability_max[idx] ?? null;
        const precipSum = daily.precipitation_sum[idx] ?? 0;
        const code = getRepresentativeDailyWeatherCode(dateStr, idx, daily, hourly);
        const isToday = dateStr === todayDateKey;
        const isWeekend = isWeekendDay(dateStr);
        const isOpen = expandedDate === dateStr;

        const hasRange = minT !== null && maxT !== null;
        const leftPct = hasRange ? Math.max(0, Math.min(100, ((minT - globalMin) / globalSpan) * 100)) : 0;
        const widthPct = hasRange ? Math.max(10, Math.min(100 - leftPct, ((maxT - minT) / globalSpan) * 100)) : 20;
        const dotPct =
          isToday && hasRange && currentTemp !== null
            ? Math.max(0, Math.min(100, ((currentTemp - minT) / Math.max(1, maxT - minT)) * 100))
            : null;

        const showDroplet = (prob ?? 0) >= 15 || precipSum >= 0.1;
        const detailSvg = isOpen ? buildDayDetailSvg(dateStr, hourly) : '';

        return (
          <View key={dateStr}>
            {i === 7 ? (
              <View style={styles.secondWeekSep}>
                <View style={styles.sepLine} />
                <Text style={styles.sepLabel}>DRUGI TYDZIEŃ</Text>
                <View style={styles.sepLine} />
              </View>
            ) : null}

            <View style={[styles.dayBlock, i > 0 && i !== 7 && styles.dayBorder]}>
              <Pressable
                onPress={() => setExpandedDate(prev => (prev === dateStr ? null : dateStr))}
                style={[styles.row, isOpen && styles.rowOpen]}
              >
                {/* Day + short date (PWA colors: blue today, amber weekend) */}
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

                {/* 3D Weather Icon */}
                <Weather3DIcon code={code} isDay={true} size={22} />

                {/* Signature Radar Droplet Gauge */}
                <View style={styles.dropletCol}>
                  {showDroplet ? (
                    <View style={styles.dropletRow}>
                      <UniversalSvg
                        xml={buildDropletGaugeSvg(prob, precipSum, `${idx}`)}
                        width={22}
                        height={22}
                      />
                      <View>
                        <Text style={styles.probText}>{formatPrecipitationProbability(prob)}</Text>
                        <Text style={styles.mmText}>
                          {precipSum >= 0.05 ? `${formatMm(precipSum)} mm` : '<0,1 mm'}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.dryText}>{formatPrecipitationProbability(prob)}</Text>
                  )}
                </View>

                {/* Min Temp */}
                <Text style={styles.minTemp}>{formatTemp(minT)}</Text>

                {/* Teal-Amber-Orange Range Bar + Today white dot */}
                <View style={styles.barTrack}>
                  <View style={[styles.barPos, { left: `${leftPct}%`, width: `${widthPct}%` }]}>
                    <LinearGradient
                      colors={['#2dd4bf', '#fbbf24', '#f97316']}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={styles.barGrad}
                    />
                    {dotPct !== null ? (
                      <View style={[styles.todayDot, { left: `${dotPct}%` }]} />
                    ) : null}
                  </View>
                </View>

                {/* Max Temp */}
                <Text style={styles.maxTemp}>{formatTemp(maxT)}</Text>
              </Pressable>

              {isOpen && detailSvg ? (
                <View style={styles.expandedBox}>
                  <View style={styles.expandedHeader}>
                    <Text style={styles.expandedLegend}>
                      ━ Temp (°C) · ╌ Odczuwalna · dół: wiatr (km/h)
                    </Text>
                    {precipSum >= 0.1 ? (
                      <Text style={styles.expandedRain}>{formatMm(precipSum)} mm</Text>
                    ) : null}
                  </View>
                  <UniversalSvg xml={detailSvg} width="100%" height={116} />
                </View>
              ) : null}
            </View>
          </View>
        );
      })}

      {totalDays > 7 ? (
        <Pressable
          onPress={() => setIsExpanded14(prev => !prev)}
          style={styles.expand14Btn}
        >
          <Text style={styles.expand14Text}>
            {isExpanded14 ? 'Zwiń do 7 dni ▲' : `Pokaż kolejne ${totalDays - 7} dni (prognoza ${totalDays}-dniowa) ▼`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(11,13,20,0.74)',
    padding: 14,
  },
  sectionHead: {
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  title: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#a1a1aa',
  },
  dayBlock: {},
  dayBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 2,
    borderRadius: 12,
    gap: 4,
  },
  rowOpen: {
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  dayCol: {
    width: 64,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  dayName: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  dayDate: {
    fontSize: 9.5,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  todayText: {
    color: '#60a5fa',
    fontWeight: '800',
  },
  todayDate: {
    color: '#93c5fd',
    fontWeight: '600',
  },
  weekendText: {
    color: '#fcd34d',
  },
  weekendDate: {
    color: 'rgba(253,230,138,0.75)',
  },
  dropletCol: {
    width: 54,
    alignItems: 'center',
  },
  dropletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  probText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#67e8f9',
    lineHeight: 11,
    fontVariant: ['tabular-nums'],
  },
  mmText: {
    fontSize: 7.5,
    fontWeight: '600',
    color: '#e4e4e7',
    lineHeight: 9.5,
    fontVariant: ['tabular-nums'],
  },
  dryText: {
    fontSize: 9.5,
    color: '#71717a',
    fontVariant: ['tabular-nums'],
  },
  minTemp: {
    width: 24,
    textAlign: 'right',
    fontSize: 11.5,
    fontWeight: '500',
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    flex: 1,
    minWidth: 36,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    position: 'relative',
  },
  barPos: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 3,
    overflow: 'visible',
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
    top: -1.5,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#09090b',
    marginLeft: -4.5,
  },
  maxTemp: {
    width: 24,
    textAlign: 'right',
    fontSize: 11.5,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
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
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  sepLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#a1a1aa',
  },
  expandedBox: {
    backgroundColor: 'rgba(4,8,18,0.5)',
    borderRadius: 14,
    padding: 9,
    marginBottom: 8,
  },
  expandedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 6,
  },
  expandedLegend: {
    fontSize: 9.5,
    color: '#a1a1aa',
    flexShrink: 1,
  },
  expandedRain: {
    fontSize: 10,
    fontWeight: '700',
    color: '#67e8f9',
  },
  expand14Btn: {
    marginTop: 8,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
  },
  expand14Text: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#bfdbfe',
  },
});
