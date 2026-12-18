import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { HourlyData } from '../lib/types';
import {
  formatHourShort,
  formatMm,
  formatPrecipitationProbability,
  formatTemp,
  formatTime,
  getDateKeyFromHour,
  getDayLabel,
} from '../lib/utils';
import { UniversalSvg } from './UniversalSvg';

interface HourlyStripProps {
  hourly: HourlyData;
  currentIdx: number;
  onOpenLandscape: (hourIso?: string) => void;
}

type StripItem =
  | { type: 'separator'; key: string; text: string }
  | {
      type: 'hour';
      key: string;
      idx: number;
      timeIso: string;
      label: string;
      temp: number | null;
      code: number;
      isDay: boolean;
      precipProb: number | null;
      isNow: boolean;
    };

export function HourlyStrip({ hourly, currentIdx, onOpenLandscape }: HourlyStripProps) {
  const [showPrecipChart, setShowPrecipChart] = useState(false);

  const items = useMemo<StripItem[]>(() => {
    const todayKey = getDateKeyFromHour(hourly.time[currentIdx]);
    let prevDay = todayKey;
    const end = Math.min(currentIdx + 36, hourly.time.length);
    const list: StripItem[] = [];

    for (let i = currentIdx; i < end; i++) {
      const iso = hourly.time[i];
      const dayKey = getDateKeyFromHour(iso);
      if (dayKey !== prevDay) {
        list.push({
          type: 'separator',
          key: `sep-${i}`,
          text: getDayLabel(dayKey, todayKey).toUpperCase(),
        });
        prevDay = dayKey;
      }
      list.push({
        type: 'hour',
        key: iso,
        idx: i,
        timeIso: iso,
        label: i === currentIdx ? 'Teraz' : formatTime(iso),
        temp: hourly.temperature_2m[i] ?? null,
        code: hourly.weathercode[i] ?? 0,
        isDay: hourly.is_day[i] === 1,
        precipProb: hourly.precipitation_probability[i] ?? null,
        isNow: i === currentIdx,
      });
    }
    return list;
  }, [hourly, currentIdx]);

  // 12-hour hybrid precipitation chart (exact PWA behavior)
  const precip12 = useMemo(() => {
    const end = Math.min(currentIdx + 12, hourly.time.length);
    const cols: { hour: string; prob: number | null; mm: number; code: number }[] = [];
    let showByDefault = false;
    let maxMm = 0;

    for (let i = currentIdx; i < end; i++) {
      const prob = hourly.precipitation_probability[i] ?? null;
      const mm = hourly.precipitation[i] ?? 0;
      const code = hourly.weathercode[i] ?? 0;
      if ((prob ?? 0) >= 15 || mm >= 0.1) showByDefault = true;
      if (mm > maxMm) maxMm = mm;
      cols.push({ hour: formatHourShort(hourly.time[i]), prob, mm, code });
    }

    const first = cols.find(c => c.code >= 51 || c.mm > 0) ?? cols.find(c => (c.prob ?? 0) >= 15);
    let summary = 'Brak opadów przez najbliższe 12 h';
    if (first) {
      const phenomenon =
        first.code >= 95
          ? 'Możliwa burza'
          : [71, 73, 75, 77, 85, 86].includes(first.code)
            ? 'Możliwy śnieg'
            : [51, 53, 55].includes(first.code)
              ? 'Możliwa mżawka'
              : 'Możliwe opady';
      const timing = first === cols[0] ? 'teraz' : `od ${first.hour}:00`;
      summary = `${phenomenon} ${timing}`;
    }

    return { cols, maxMm: Math.max(1, maxMm), showByDefault, summary };
  }, [hourly, currentIdx]);

  const precipSvg = useMemo(() => {
    const cols = precip12.cols;
    if (!cols.length) return '';
    const w = 312;
    const h = 76;
    const step = w / cols.length;
    const bars = cols
      .map((c, idx) => {
        const cx = idx * step + step / 2;
        const pH = c.prob != null ? (c.prob / 100) * 38 : 0;
        const mmH = c.mm > 0 ? Math.max(4, (c.mm / precip12.maxMm) * 38) : 0;
        return `
          ${pH > 2 ? `<rect x="${(cx - 7).toFixed(1)}" y="${(54 - pH).toFixed(1)}" width="14" height="${pH.toFixed(1)}" rx="3" fill="rgba(56,189,248,0.22)" />` : ''}
          ${mmH > 0 ? `<rect x="${(cx - 5).toFixed(1)}" y="${(54 - mmH).toFixed(1)}" width="10" height="${mmH.toFixed(1)}" rx="2.5" fill="#38bdf8" />` : ''}
          ${c.mm >= 0.1 ? `<text x="${cx.toFixed(1)}" y="${(51 - Math.max(pH, mmH)).toFixed(1)}" text-anchor="middle" fill="#bae6fd" font-family="sans-serif" font-size="7.5" font-weight="700">${formatMm(c.mm)}</text>` : c.prob != null && c.prob >= 15 ? `<text x="${cx.toFixed(1)}" y="${(51 - pH).toFixed(1)}" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="7.5" font-weight="700">${Math.round(c.prob)}%</text>` : ''}
          <text x="${cx.toFixed(1)}" y="69" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="8">${c.hour}</text>
        `;
      })
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
      <line x1="0" y1="54" x2="${w}" y2="54" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
      ${bars}
    </svg>`;
  }, [precip12]);

  const precipExpanded = precip12.showByDefault || showPrecipChart;

  return (
    <View style={styles.card}>
      {/* Header matching PWA */}
      <View style={styles.header}>
        <Text style={styles.title}>PROGNOZA GODZINOWA</Text>
        <View style={styles.headerRight}>
          <Text style={styles.hoursTag}>36 h</Text>
          <Pressable onPress={() => onOpenLandscape()} style={styles.chartBtn}>
            <Text style={styles.chartBtnText}>⤢ Wykres</Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={item => item.key}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          if (item.type === 'separator') {
            return (
              <View style={styles.sepCol}>
                <Text style={styles.sepText}>{item.text}</Text>
              </View>
            );
          }

          return (
            <Pressable
              onPress={() => onOpenLandscape(item.timeIso)}
              style={[styles.cell, item.isNow && styles.cellNow]}
            >
              <Text style={[styles.hour, item.isNow && styles.hourNow]}>{item.label}</Text>
              <Weather3DIcon code={item.code} isDay={item.isDay} size={24} />
              <Text style={styles.temp}>{formatTemp(item.temp)}</Text>
              {(item.precipProb ?? 0) >= 15 ? (
                <Text style={styles.rain}>💧{formatPrecipitationProbability(item.precipProb)}</Text>
              ) : (
                <Text style={styles.rainDry}>·</Text>
              )}
            </Pressable>
          );
        }}
      />

      {/* Hybrid 12h Precipitation Section */}
      <View style={styles.precipDivider}>
        <Pressable
          onPress={() => setShowPrecipChart(prev => !prev)}
          style={styles.precipSummaryBtn}
        >
          <Text style={styles.precipSummaryText}>💧 {precip12.summary}</Text>
          <Text style={styles.precipToggle}>{precipExpanded ? 'Zwiń ▲' : '12 h ▼'}</Text>
        </Pressable>

        {precipExpanded && precipSvg ? (
          <View style={styles.precipChartWrap}>
            <UniversalSvg xml={precipSvg} width="100%" height={78} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(11,13,20,0.78)',
    paddingVertical: 13,
    paddingHorizontal: 12,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#e4e4e7',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hoursTag: {
    fontSize: 11,
    color: '#a1a1aa',
    fontWeight: '600',
  },
  chartBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(59,130,246,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.36)',
  },
  chartBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#bfdbfe',
  },
  listContent: {
    gap: 6,
    paddingVertical: 2,
  },
  sepCol: {
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.18)',
    marginHorizontal: 2,
  },
  sepText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#fde047',
    letterSpacing: 0.5,
  },
  cell: {
    width: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingVertical: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    gap: 5,
  },
  cellNow: {
    backgroundColor: 'rgba(59,130,246,0.26)',
    borderColor: 'rgba(96,165,250,0.5)',
  },
  hour: {
    fontSize: 11,
    fontWeight: '600',
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  hourNow: {
    color: '#bfdbfe',
    fontWeight: '800',
  },
  temp: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  rain: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  rainDry: {
    fontSize: 11,
    color: '#71717a',
    lineHeight: 13,
  },
  precipDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.1)',
    paddingTop: 8,
    gap: 6,
  },
  precipSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  precipSummaryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  precipToggle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#93c5fd',
  },
  precipChartWrap: {
    paddingTop: 2,
  },
});
