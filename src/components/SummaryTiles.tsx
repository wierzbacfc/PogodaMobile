import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { forecastExtremum, getSummaryForecast, validMetric, type SummaryHour } from '../lib/summary-forecast';
import type { AirQualityData, HourlyData } from '../lib/types';
import {
  formatAirQualityValue,
  formatForecastDateTime,
  formatTime,
  getAqiStatus,
  getWindColorTheme,
  getWindDirectionDetails,
} from '../lib/utils';
import { Icon } from './Icon';
import { UniversalSvg } from './UniversalSvg';

interface SummaryTilesProps {
  hourly: HourlyData;
  currentIdx: number;
  airQuality?: AirQualityData | null;
}

export const metricText = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : Math.round(value).toString();

const CHART_H = 142;

function buildGappedLine(
  hours: SummaryHour[],
  field: 'speed' | 'gusts',
  x: (i: number) => number,
  y: (v: number) => number,
): string {
  const segments: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  hours.forEach((h, i) => {
    const v = h[field];
    if (v === null) {
      if (cur.length) segments.push(cur);
      cur = [];
      return;
    }
    cur.push({ x: x(i), y: y(v) });
  });
  if (cur.length) segments.push(cur);
  return segments
    .map(seg => seg.map((p, idx) => `${idx ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
    .join(' ');
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{children}</Text>
    </View>
  );
}

function WindAirDetails({
  kind,
  hours,
  currentAir,
  direction,
  onClose,
}: {
  kind: 'wind' | 'aqi';
  hours: SummaryHour[];
  currentAir: ReturnType<typeof getSummaryForecast>['currentAir'];
  direction: number | null;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const isWind = kind === 'wind';
  const first = hours[0];
  const active = selected === null ? null : hours[selected];
  const aqi = getAqiStatus(currentAir.value);
  const peakGust = forecastExtremum(hours, 'gusts', 'max');
  const lowestAqi = forecastExtremum(hours, 'aqi', 'min');
  const lastAqi = hours[hours.length - 1];
  const incomplete = hours.some(hour => (isWind ? hour.speed === null || hour.gusts === null : hour.aqi === null));
  const maxValue = Math.max(
    0,
    ...hours.flatMap(hour => (isWind ? [hour.speed ?? 0, hour.gusts ?? 0] : [hour.aqi ?? 0])),
  );
  const scale = isWind ? Math.max(25, Math.ceil(maxValue / 10) * 10) : Math.max(100, Math.ceil(maxValue / 20) * 20);
  const width = Math.max(312, hours.length * 26);
  const x = (index: number) => ((index + 0.5) * width) / Math.max(1, hours.length);
  const y = (value: number) => 100 - (value / scale) * 70;
  const dataTime = isWind ? first?.time : currentAir.time;
  const directionLabel = direction === null ? '—' : getWindDirectionDetails(direction).code;
  const position = currentAir.value === null ? null : (Math.min(110, currentAir.value) / 120) * 100;
  const displayHeight = chartWidth > 0 ? (chartWidth * CHART_H) / width : CHART_H;

  const chartSvg = useMemo(() => {
    if (!hours.length) return '';
    const gustPath = buildGappedLine(hours, 'gusts', x, y);
    const speedPath = buildGappedLine(hours, 'speed', x, y);
    const grid = [0, 0.5, 1]
      .map(f => `<line x1="0" x2="${width}" y1="${y(scale * f).toFixed(1)}" y2="${y(scale * f).toFixed(1)}" stroke="rgba(255,255,255,0.07)" stroke-dasharray="2 4" />`)
      .join('');
    const body = hours
      .map((hour, index) => {
        const cx = x(index);
        const label = index === 0 ? 'Teraz' : hour.time.slice(11, 13);
        const selRect =
          selected === index
            ? `<rect x="${((index * width) / hours.length).toFixed(1)}" y="0" width="${(width / hours.length).toFixed(1)}" height="${CHART_H}" rx="4" fill="rgba(125,211,252,0.08)" />`
            : '';
        let marks = '';
        if (isWind) {
          if (hour.gusts !== null) {
            marks += `<circle cx="${cx.toFixed(1)}" cy="${y(hour.gusts).toFixed(1)}" r="2" fill="#93c5fd" /><text x="${cx.toFixed(1)}" y="${(y(hour.gusts) - 8).toFixed(1)}" font-size="10" text-anchor="middle" fill="#bfdbfe" font-family="sans-serif">${metricText(hour.gusts)}</text>`;
          }
          if (hour.speed !== null) {
            const ty = Math.max(y(hour.speed) + 15, hour.gusts === null ? 0 : y(hour.gusts) + 10);
            marks += `<circle cx="${cx.toFixed(1)}" cy="${y(hour.speed).toFixed(1)}" r="2" fill="#34d399" /><text x="${cx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="10" text-anchor="middle" fill="#6ee7b7" font-family="sans-serif">${metricText(hour.speed)}</text>`;
          }
          if (hour.speed === null) {
            marks += `<text x="${cx.toFixed(1)}" y="114" font-size="10" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif">—</text>`;
          }
          if (hour.gusts === null) {
            marks += `<text x="${cx.toFixed(1)}" y="22" font-size="10" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif">—</text>`;
          }
        } else if (hour.aqi !== null) {
          const col = getAqiStatus(hour.aqi).color;
          marks += `<rect x="${(cx - 7).toFixed(1)}" y="${y(hour.aqi).toFixed(1)}" width="14" height="${(100 - y(hour.aqi)).toFixed(1)}" rx="3" fill="${col}" opacity="${selected === index || index === 0 ? 1 : 0.7}" /><text x="${cx.toFixed(1)}" y="${(y(hour.aqi) - 7).toFixed(1)}" font-size="10" text-anchor="middle" fill="${col}" font-family="sans-serif">${metricText(hour.aqi)}</text>`;
        } else {
          marks += `<text x="${cx.toFixed(1)}" y="65" font-size="10" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif">—</text>`;
        }
        return `<g>${selRect}${marks}<text x="${cx.toFixed(1)}" y="136" font-size="9" text-anchor="middle" fill="${selected === index ? '#bae6fd' : '#94a3b8'}" font-family="sans-serif">${label}</text></g>`;
      })
      .join('');
    const lines = isWind
      ? `<path d="${gustPath}" stroke="#93c5fd" fill="none" stroke-width="1.5" stroke-dasharray="3 3" stroke-linecap="round" />` +
        (speedPath ? `<path d="${speedPath}" stroke="#34d399" fill="none" stroke-width="2" stroke-linecap="round" />` : '')
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${CHART_H}">${grid}${lines}${body}</svg>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hours, isWind, scale, width, selected]);

  return (
    <View style={styles.bubble}>
      <View style={styles.bubbleHead}>
        <Text style={styles.bubbleTitle}>{isWind ? 'Wiatr i porywy' : 'Jakość powietrza'}</Text>
        <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Zamknij szczegóły">
          <Icon name="x" size={14} color="#d4d4d8" />
        </Pressable>
      </View>

      {isWind ? (
        <View style={styles.statRow}>
          <Stat label="Wiatr">
            {metricText(first?.speed ?? null)} <Text style={styles.statUnit}>km/h</Text>
          </Stat>
          <Stat label="Porywy">
            <Text style={{ color: '#bfdbfe' }}>{metricText(first?.gusts ?? null)}</Text>{' '}
            <Text style={styles.statUnit}>km/h</Text>
          </Stat>
          <Stat label="Kierunek (skąd)">{directionLabel}</Stat>
        </View>
      ) : (
        <>
          <View style={styles.aqiHead}>
            <Text style={[styles.aqiBig, { color: aqi.color }]}>{metricText(currentAir.value)}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.aqiLabel, { color: aqi.color }]}>{aqi.label}</Text>
              <Text style={styles.aqiSub}>Europejski indeks jakości powietrza</Text>
            </View>
          </View>
          <View style={{ paddingTop: 6 }}>
            <View style={styles.aqiScale}>
              {[10, 30, 50, 70, 90, 110].map(value => (
                <View key={value} style={[styles.aqiScaleSeg, { backgroundColor: getAqiStatus(value).color }]} />
              ))}
              {position !== null ? (
                <View style={[styles.aqiTriangle, { left: `${position}%` }]} />
              ) : null}
            </View>
            <View style={styles.aqiScaleLabels}>
              <Text style={styles.aqiScaleLabel}>Lepsza</Text>
              <Text style={styles.aqiScaleLabel}>Gorsza</Text>
            </View>
          </View>
        </>
      )}

      <View style={styles.chartBox}>
        <View style={styles.chartHead}>
          <Text style={styles.chartHeadStrong}>Najbliższe {hours.length} godzin</Text>
          <Text style={styles.chartHeadText}>
            {isWind ? 'km/h' : 'EU AQI'} · 0–{scale}
          </Text>
        </View>
        {hours.length ? (
          <View
            style={{ height: displayHeight, position: 'relative' }}
            onLayout={(e: LayoutChangeEvent) => setChartWidth(e.nativeEvent.layout.width)}
          >
            {chartWidth > 0 ? (
              <UniversalSvg xml={chartSvg} width={chartWidth} height={displayHeight} />
            ) : null}
            <View style={styles.hitRow}>
              {hours.map((hour, index) => (
                <Pressable
                  key={hour.time}
                  style={styles.hitCell}
                  onPress={() => setSelected(prev => (prev === index ? null : index))}
                  accessibilityLabel={
                    isWind
                      ? `${formatTime(hour.time)}: wiatr ${metricText(hour.speed)}, porywy ${metricText(hour.gusts)} km/h`
                      : `${formatTime(hour.time)}: indeks powietrza ${metricText(hour.aqi)}`
                  }
                />
              ))}
            </View>
          </View>
        ) : (
          <Text style={styles.emptyText}>Brak prognozy godzinowej.</Text>
        )}
        {isWind ? (
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendLine, { backgroundColor: '#34d399' }]} />
              <Text style={styles.legendText}>Wiatr</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendLine, { backgroundColor: '#93c5fd' }]} />
              <Text style={styles.legendText}>Porywy</Text>
            </View>
          </View>
        ) : null}
        {active ? (
          <Text style={styles.activeInfo}>
            {formatTime(active.time)} ·{' '}
            {isWind
              ? `wiatr ${metricText(active.speed)} km/h · porywy ${metricText(active.gusts)} km/h`
              : `EU AQI ${metricText(active.aqi)} · ${getAqiStatus(active.aqi).label}`}
          </Text>
        ) : null}
      </View>

      {!isWind ? (
        <View style={styles.statRow}>
          <Stat label="Pył PM2.5">{formatAirQualityValue(currentAir.pm25, 'µg/m³')}</Stat>
          <Stat label="Pył PM10">{formatAirQualityValue(currentAir.pm10, 'µg/m³')}</Stat>
        </View>
      ) : null}

      <View style={styles.insightBox}>
        <Text style={styles.insightText}>
          {isWind ? (
            peakGust ? (
              <>
                Najsilniejsze {incomplete ? 'dostępne ' : ''}porywy:{' '}
                <Text style={styles.insightStrong}>
                  {metricText(peakGust.gusts)} km/h o {formatTime(peakGust.time)}
                </Text>
                .
              </>
            ) : (
              'Brak danych o porywach.'
            )
          ) : lowestAqi ? (
            <>
              Najniższy {incomplete ? 'dostępny ' : ''}indeks:{' '}
              <Text style={styles.insightStrong}>
                {metricText(lowestAqi.aqi)} o {formatTime(lowestAqi.time)}
              </Text>
              .
              {lastAqi?.aqi !== null && lastAqi?.aqi !== undefined ? (
                <>
                  {' '}Na koniec:{' '}
                  <Text style={styles.insightStrong}>
                    {metricText(lastAqi.aqi)} o {formatTime(lastAqi.time)}
                  </Text>
                  .
                </>
              ) : null}
            </>
          ) : (
            'Brak prognozy jakości powietrza.'
          )}
        </Text>
        {incomplete ? (
          <Text style={styles.insightNote}>Prognoza niepełna. Kreska oznacza brak danych.</Text>
        ) : null}
      </View>

      <Text style={styles.footNote}>
        Open-Meteo · prognoza{dataTime ? ` · ${formatForecastDateTime(dataTime)}` : ' · brak godziny danych'}
      </Text>
    </View>
  );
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
  const windTheme = getWindColorTheme(speedNow ?? 0, gustsNow ?? 0);

  const aqiNow = summary.currentAir.value;
  const aqiStatus = getAqiStatus(aqiNow);

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <Pressable
          onPress={() => setExpanded(prev => (prev === 'wind' ? null : 'wind'))}
          style={[
            styles.tile,
            expanded === 'wind' ? { borderColor: windTheme.borderColor } : null,
          ]}
          accessibilityState={{ expanded: expanded === 'wind' }}
        >
          <View style={styles.tileTop}>
            <Text style={styles.tileLabel}>Wiatr</Text>
            <Icon
              name="chevron-down"
              size={10}
              color="#a1a1aa"
              style={expanded === 'wind' ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          </View>
          <View style={styles.valueRow}>
            <Text style={styles.tileValue}>{metricText(speedNow)}</Text>
            <Text style={styles.tileUnit}>km/h</Text>
          </View>
          <Text style={styles.tileSub} numberOfLines={1}>
            Porywy <Text style={styles.gustStrong}>{metricText(gustsNow)}</Text> · {dirInfo?.code ?? '—'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setExpanded(prev => (prev === 'aqi' ? null : 'aqi'))}
          style={[
            styles.tile,
            expanded === 'aqi' ? { borderColor: aqiStatus.color } : null,
          ]}
          accessibilityState={{ expanded: expanded === 'aqi' }}
        >
          <View style={styles.tileTop}>
            <Text style={styles.tileLabel}>Powietrze</Text>
            <Icon
              name="chevron-down"
              size={10}
              color="#a1a1aa"
              style={expanded === 'aqi' ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          </View>
          <View style={styles.valueRow}>
            <Text style={[styles.tileValue, { color: aqiStatus.color }]}>{metricText(aqiNow)}</Text>
            <Text style={styles.tileUnit}>EU AQI</Text>
          </View>
          <Text style={[styles.tileSub, { color: aqiStatus.color }]} numberOfLines={1}>
            {aqiStatus.label}
          </Text>
        </Pressable>
      </View>

      {expanded ? (
        <WindAirDetails
          key={expanded}
          kind={expanded}
          hours={summary.hours}
          currentAir={summary.currentAir}
          direction={dirDeg}
          onClose={() => setExpanded(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 2,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    justifyContent: 'space-between',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    height: 11,
  },
  tileLabel: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    height: 19,
  },
  tileValue: {
    fontSize: 17,
    lineHeight: 19,
    fontWeight: '700',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  tileUnit: {
    fontSize: 9,
    lineHeight: 10,
    fontWeight: '400',
    color: '#a1a1aa',
  },
  tileSub: {
    fontSize: 9,
    lineHeight: 11,
    color: '#d4d4d8',
  },
  gustStrong: {
    fontWeight: '600',
    color: '#bfdbfe',
  },
  bubble: {
    marginTop: 2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(9,9,11,0.88)',
    padding: 12,
    gap: 10,
  },
  bubbleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bubbleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stat: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    backgroundColor: 'rgba(255,255,255,0.03)',
    padding: 8,
  },
  statLabel: {
    fontSize: 10,
    lineHeight: 13,
    color: '#a1a1aa',
  },
  statValue: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  statUnit: {
    fontSize: 10,
    fontWeight: '400',
  },
  aqiHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  aqiBig: {
    fontSize: 30,
    lineHeight: 32,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  aqiLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  aqiSub: {
    fontSize: 10,
    color: '#a1a1aa',
    marginTop: 1,
  },
  aqiScale: {
    flexDirection: 'row',
    gap: 2,
    height: 6,
    position: 'relative',
  },
  aqiScaleSeg: {
    flex: 1,
    borderRadius: 2,
  },
  aqiTriangle: {
    position: 'absolute',
    top: -8,
    marginLeft: -4,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#ffffff',
  },
  aqiScaleLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  aqiScaleLabel: {
    fontSize: 9,
    color: '#a1a1aa',
  },
  chartBox: {
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    backgroundColor: 'rgba(255,255,255,0.025)',
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 6,
  },
  chartHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  chartHeadStrong: {
    fontSize: 10,
    color: '#d4d4d8',
    fontWeight: '700',
  },
  chartHeadText: {
    fontSize: 10,
    color: '#d4d4d8',
  },
  hitRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  hitCell: {
    flex: 1,
  },
  emptyText: {
    fontSize: 12,
    color: '#a1a1aa',
    padding: 8,
  },
  legendRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 4,
    marginTop: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendLine: {
    width: 12,
    height: 2,
    borderRadius: 1,
  },
  legendText: {
    fontSize: 10,
    color: '#d4d4d8',
  },
  activeInfo: {
    marginTop: 4,
    paddingTop: 4,
    paddingHorizontal: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.05)',
    fontSize: 10,
    color: '#e0f2fe',
  },
  insightBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.15)',
    backgroundColor: 'rgba(56,189,248,0.05)',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  insightText: {
    fontSize: 11,
    lineHeight: 16,
    color: '#d4d4d8',
  },
  insightStrong: {
    color: '#f4f4f5',
    fontWeight: '700',
  },
  insightNote: {
    fontSize: 10,
    color: '#a1a1aa',
    marginTop: 2,
  },
  footNote: {
    fontSize: 9,
    color: '#a1a1aa',
  },
});
