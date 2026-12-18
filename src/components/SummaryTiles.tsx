import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { forecastExtremum, getSummaryForecast, validMetric } from '../lib/summary-forecast';
import type { AirQualityData, HourlyData } from '../lib/types';
import { formatHourShort, getAqiStatus, getSmoothWindColor, getWindDirectionDetails } from '../lib/utils';
import { UniversalSvg } from './UniversalSvg';

interface SummaryTilesProps {
  hourly: HourlyData;
  currentIdx: number;
  airQuality?: AirQualityData | null;
}

export function SummaryTiles({ hourly, currentIdx, airQuality }: SummaryTilesProps) {
  const [expanded, setExpanded] = useState<'wind' | 'aqi' | null>(null);

  const summary = useMemo(
    () => getSummaryForecast(hourly, currentIdx, airQuality),
    [hourly, currentIdx, airQuality],
  );

  const speedNow = summary.hours[0]?.speed ?? null;
  const gustsNow = summary.hours[0]?.gusts ?? null;
  const dirDeg = validMetric(hourly.winddirection_10m[currentIdx]);
  const dirInfo = dirDeg !== null ? getWindDirectionDetails(dirDeg) : null;

  const aqiNow = summary.currentAir.value;
  const aqiStatus = getAqiStatus(aqiNow);

  const peakGust = useMemo(() => forecastExtremum(summary.hours, 'gusts', 'max'), [summary.hours]);

  // Shared-scale wind & gusts SVG chart (12h)
  const windChartSvg = useMemo(() => {
    const hrs = summary.hours.slice(0, 10);
    if (!hrs.length) return '';
    const maxVal = Math.max(
      25,
      ...hrs.map(h => Math.max(h.speed ?? 0, h.gusts ?? 0)),
    );
    const w = 310;
    const h = 92;
    const step = w / hrs.length;

    const bars = hrs
      .map((item, idx) => {
        const cx = idx * step + step / 2;
        const spd = item.speed ?? 0;
        const gst = item.gusts;
        const barH = Math.max(3, (spd / maxVal) * 52);
        const barY = 66 - barH;
        const color = getSmoothWindColor(spd);
        let gustMark = '';
        if (gst !== null && gst > spd + 1) {
          const gy = 66 - Math.min(58, (gst / maxVal) * 52);
          gustMark = `<line x1="${(cx - 7).toFixed(1)}" y1="${gy.toFixed(1)}" x2="${(cx + 7).toFixed(1)}" y2="${gy.toFixed(1)}" stroke="#fde047" stroke-width="2" stroke-linecap="round" />
            <text x="${cx.toFixed(1)}" y="${(gy - 3).toFixed(1)}" text-anchor="middle" fill="#fde047" font-family="sans-serif" font-size="7.5" font-weight="700">${Math.round(gst)}</text>`;
        }
        return `
          <rect x="${(cx - 6).toFixed(1)}" y="${barY.toFixed(1)}" width="12" height="${barH.toFixed(1)}" rx="3" fill="${color}" opacity="0.88" />
          ${gustMark}
          <text x="${cx.toFixed(1)}" y="77" text-anchor="middle" fill="#e4e4e7" font-family="sans-serif" font-size="8" font-weight="700">${Math.round(spd)}</text>
          <text x="${cx.toFixed(1)}" y="88" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="8">${formatHourShort(item.time)}</text>
        `;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${bars}</svg>`;
  }, [summary.hours]);

  // 10h European AQI SVG chart
  const aqiChartSvg = useMemo(() => {
    const hrs = summary.hours.slice(0, 10);
    if (!hrs.length) return '';
    const maxVal = Math.max(80, ...hrs.map(h => h.aqi ?? 0));
    const w = 310;
    const h = 84;
    const step = w / hrs.length;

    const bars = hrs
      .map((item, idx) => {
        const cx = idx * step + step / 2;
        const val = item.aqi;
        if (val === null) {
          return `<text x="${cx.toFixed(1)}" y="54" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="9">—</text>
            <text x="${cx.toFixed(1)}" y="80" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="8">${formatHourShort(item.time)}</text>`;
        }
        const st = getAqiStatus(val);
        const barH = Math.max(5, (val / maxVal) * 48);
        const barY = 62 - barH;
        return `
          <rect x="${(cx - 7).toFixed(1)}" y="${barY.toFixed(1)}" width="14" height="${barH.toFixed(1)}" rx="3" fill="${st.color}" opacity="0.9" />
          <text x="${cx.toFixed(1)}" y="${(barY - 3).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="8" font-weight="700">${Math.round(val)}</text>
          <text x="${cx.toFixed(1)}" y="78" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="8">${formatHourShort(item.time)}</text>
        `;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${bars}</svg>`;
  }, [summary.hours]);

  const aqiScalePct = aqiNow !== null ? Math.min(100, Math.max(0, (aqiNow / 120) * 100)) : 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        {/* Wind Tile */}
        <Pressable
          onPress={() => setExpanded(prev => (prev === 'wind' ? null : 'wind'))}
          style={[styles.tile, expanded === 'wind' && styles.tileActive]}
        >
          <View style={styles.tileTop}>
            <Text style={styles.tileLabel}>Wiatr</Text>
            <Text style={styles.chevron}>{expanded === 'wind' ? '▲' : '▼'}</Text>
          </View>
          <View style={styles.valueRow}>
            <Text style={styles.tileValue}>
              {speedNow !== null ? `${Math.round(speedNow)}` : '—'}
            </Text>
            <Text style={styles.tileUnit}>km/h</Text>
          </View>
          <Text style={styles.tileSub} numberOfLines={1}>
            Porywy <Text style={styles.gustStrong}>{gustsNow !== null ? Math.round(gustsNow) : '—'}</Text>
            {dirInfo ? ` · ${dirInfo.code}` : ''}
          </Text>
        </Pressable>

        {/* AQI Tile */}
        <Pressable
          onPress={() => setExpanded(prev => (prev === 'aqi' ? null : 'aqi'))}
          style={[
            styles.tile,
            expanded === 'aqi' && { borderColor: aqiStatus.color, backgroundColor: 'rgba(255,255,255,0.08)' },
          ]}
        >
          <View style={styles.tileTop}>
            <Text style={styles.tileLabel}>Powietrze</Text>
            <Text style={styles.chevron}>{expanded === 'aqi' ? '▲' : '▼'}</Text>
          </View>
          <View style={styles.valueRow}>
            <Text style={[styles.tileValue, { color: aqiStatus.color }]}>
              {aqiNow !== null ? Math.round(aqiNow) : '—'}
            </Text>
            <Text style={styles.tileUnit}>EU AQI</Text>
          </View>
          <Text style={[styles.tileSub, { color: aqiStatus.color }]} numberOfLines={1}>
            {aqiStatus.label}
          </Text>
        </Pressable>
      </View>

      {expanded === 'wind' && (
        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <Text style={styles.detailTitle}>Wiatr i porywy (wspólna skala km/h)</Text>
            <Text style={styles.detailSub}>
              {peakGust?.gusts
                ? `Najsilniejsze porywy: ${Math.round(peakGust.gusts)} km/h o ${formatHourShort(peakGust.time)}:00`
                : 'Stabilny wiatr'}
            </Text>
          </View>
          {windChartSvg ? <UniversalSvg xml={windChartSvg} width="100%" height={98} /> : null}
          <Text style={styles.detailFoot}>Żółta kreska = porywy · słupek = średnia prędkość</Text>
        </View>
      )}

      {expanded === 'aqi' && (
        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <Text style={styles.detailTitle}>Europejski indeks jakości powietrza (EAQI)</Text>
            <Text style={styles.detailSub}>{aqiStatus.advice}</Text>
          </View>
          <View style={styles.scaleTrack}>
            <View style={[styles.scaleSeg, { backgroundColor: '#10b981' }]} />
            <View style={[styles.scaleSeg, { backgroundColor: '#34d399' }]} />
            <View style={[styles.scaleSeg, { backgroundColor: '#fbbf24' }]} />
            <View style={[styles.scaleSeg, { backgroundColor: '#f97316' }]} />
            <View style={[styles.scaleSeg, { backgroundColor: '#ef4444' }]} />
            <View style={[styles.scaleSeg, { backgroundColor: '#a855f7' }]} />
            {aqiNow !== null && (
              <View style={[styles.scaleThumb, { left: `${aqiScalePct}%` }]} />
            )}
          </View>
          {aqiChartSvg ? <UniversalSvg xml={aqiChartSvg} width="100%" height={90} /> : null}
          <Text style={styles.detailFoot}>
            PM2.5: {summary.currentAir.pm25 !== null ? `${Math.round(summary.currentAir.pm25)} µg/m³` : '—'} · PM10:{' '}
            {summary.currentAir.pm10 !== null ? `${Math.round(summary.currentAir.pm10)} µg/m³` : '—'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 2,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    justifyContent: 'space-between',
  },
  tileActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#a1a1aa',
  },
  chevron: {
    fontSize: 8.5,
    color: '#a1a1aa',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  tileValue: {
    fontSize: 17,
    fontWeight: '800',
    color: '#f4f4f5',
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  tileUnit: {
    fontSize: 9.5,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  tileSub: {
    fontSize: 9.5,
    color: '#d4d4d8',
  },
  gustStrong: {
    fontWeight: '700',
    color: '#bfdbfe',
  },
  detailCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(6,12,24,0.66)',
    padding: 12,
    gap: 8,
  },
  detailHeader: {
    gap: 2,
  },
  detailTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  detailSub: {
    fontSize: 11,
    color: 'rgba(228,228,231,0.8)',
  },
  detailFoot: {
    fontSize: 10,
    color: 'rgba(161,161,170,0.9)',
  },
  scaleTrack: {
    height: 7,
    borderRadius: 4,
    flexDirection: 'row',
    overflow: 'visible',
    position: 'relative',
    marginVertical: 4,
  },
  scaleSeg: {
    flex: 1,
    height: 7,
  },
  scaleThumb: {
    position: 'absolute',
    top: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#09090b',
    marginLeft: -6,
  },
});
