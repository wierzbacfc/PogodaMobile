import React, { useMemo, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { HourlyData } from '../lib/types';
import {
  formatPrecipitationProbability,
  formatTemp,
  formatTime,
  getDateKeyFromHour,
  getDayLabel,
  getSvgSpline,
  selectPrecipLabelIndices,
} from '../lib/utils';
import { CardRainOverlay, type RainIntensity } from './CardRainOverlay';
import { Icon } from './Icon';
import { UniversalSvg } from './UniversalSvg';

interface HourlyStripProps {
  hourly: HourlyData;
  currentIdx: number;
  onOpenLandscape: (hourIso?: string) => void;
  onHorizontalLock?: (locked: boolean) => void;
  rainIntensity?: RainIntensity;
  rainPaused?: boolean;
}

type StripItem =
  | { type: 'separator'; key: string; text: string }
  | {
      type: 'hour';
      key: string;
      idx: number;
      label: string;
      missingAmount: boolean;
      temp: number | null;
      code: number;
      isDay: boolean;
      precipProb: number | null;
      isNow: boolean;
    };

const CELL_HEIGHT = 112;

function PrecipChart({
  cols,
  maxRain,
  showByDefault,
  onCollapse,
  partial,
  hasMissingProb,
  hasMissingAmount,
}: {
  cols: { time: string; prob: number | null; amount: number | null; code: number | undefined }[];
  maxRain: number;
  showByDefault: boolean;
  onCollapse: () => void;
  partial: boolean;
  hasMissingProb: boolean;
  hasMissingAmount: boolean;
}) {
  const [layerW, setLayerW] = useState(0);
  const VIEW_W = 360;
  const VIEW_H = 76;
  const AREA_H = 80;
  const sx = layerW > 0 ? layerW / VIEW_W : 1;
  const sy = AREA_H / VIEW_H;

  const svg = useMemo(() => {
    if (!cols.length || layerW <= 0) return '';
    const labelIndices = selectPrecipLabelIndices(cols.map(c => c.prob), 35);
    const segments: { x: number; y: number; prob: number; colIdx: number }[][] = [[]];
    cols.forEach((col, idx) => {
      const segment = segments[segments.length - 1];
      if (col.prob === null) {
        if (segment.length) segments.push([]);
        return;
      }
      const x = (idx * 29 + 17) * sx;
      const y = (64 - (col.prob / 100) * 52) * sy;
      segment.push({ x, y, prob: col.prob, colIdx: idx });
    });

    const grid = `
      <line x1="${8 * sx}" y1="${12 * sy}" x2="${352 * sx}" y2="${12 * sy}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="${3 * sx} ${3 * sy}" />
      <line x1="${8 * sx}" y1="${38 * sy}" x2="${352 * sx}" y2="${38 * sy}" stroke="rgba(255,255,255,0.14)" stroke-dasharray="${3 * sx} ${3 * sy}" />
      <line x1="${8 * sx}" y1="${64 * sy}" x2="${352 * sx}" y2="${64 * sy}" stroke="rgba(255,255,255,0.08)" />
    `;

    const curves = segments
      .map(points => {
        if (!points.length) return '';
        if (points.length === 1) {
          return `<circle cx="${points[0].x.toFixed(1)}" cy="${points[0].y.toFixed(1)}" r="2" fill="#22d3ee" />`;
        }
        const d = getSvgSpline(points);
        const first = points[0];
        const last = points[points.length - 1];
        const area = showByDefault
          ? `<path d="${d} L ${last.x.toFixed(1)} ${(64 * sy).toFixed(1)} L ${first.x.toFixed(1)} ${(64 * sy).toFixed(1)} Z" fill="url(#probGrad)" />`
          : '';
        return `${area}<path d="${d}" fill="none" stroke="#22d3ee" stroke-width="${showByDefault ? 2 : 1.2}" stroke-linecap="round" stroke-linejoin="round" opacity="${showByDefault ? 1 : 0.4}" />`;
      })
      .join('');

    const nodes = segments
      .flat()
      .filter(p => p.prob >= 20)
      .map(p => {
        const label = labelIndices.has(p.colIdx)
          ? `<text x="${p.x.toFixed(1)}" y="${Math.max(10 * sy, p.y - 5 * sy).toFixed(1)}" fill="#a5f3fc" font-size="9.5" font-weight="bold" text-anchor="middle" font-family="sans-serif" stroke="#09090b" stroke-width="2.6" paint-order="stroke">${formatPrecipitationProbability(p.prob)}</text>`
          : '';
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.2" fill="#22d3ee" stroke="#09090b" stroke-width="1" />${label}`;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layerW} ${AREA_H}" width="${layerW}" height="${AREA_H}">
      <defs>
        <linearGradient id="probGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.3" />
          <stop offset="85%" stop-color="#22d3ee" stop-opacity="0.04" />
          <stop offset="100%" stop-color="#22d3ee" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid}${curves}${nodes}
    </svg>`;
  }, [cols, layerW, showByDefault, sx, sy]);

  const maxRainCap = Math.max(1.5, Math.ceil((maxRain || 0) * 1.25 * 10) / 10);

  return (
    <View style={styles.chartCard}>
      {partial && showByDefault ? (
        <Text style={styles.partialNote}>Dane o opadach na {cols.length} h</Text>
      ) : null}

      <View style={styles.visualizer}>
        <View style={styles.pctLabels} pointerEvents="none">
          <Text style={[styles.pctLabel, { top: AREA_H * 0.158 - 6 }]}>100%</Text>
          <Text style={[styles.pctLabel, { top: AREA_H * 0.5 - 6 }]}>50%</Text>
        </View>

        <View
          style={styles.svgArea}
          onLayout={(e: LayoutChangeEvent) => setLayerW(Math.round(e.nativeEvent.layout.width))}
        >
          {svg ? <UniversalSvg xml={svg} width={layerW} height={AREA_H} /> : null}
        </View>

        {/* Bars overlay */}
        <View style={styles.barsLayer} pointerEvents="none">
          {cols.map((col, idx) => {
            const amount = col.amount ?? 0;
            const hasAmount = amount > 0;
            const barHeight = hasAmount ? Math.max(8, Math.min(38, Math.round((amount / maxRainCap) * 36))) : 3;
            const mmLabel =
              col.amount === null
                ? '—'
                : hasAmount
                  ? amount < 0.1
                    ? '<0,1'
                    : amount.toFixed(1)
                  : '';
            const labelColor = hasAmount ? '#67e8f9' : (col.prob ?? 0) >= 20 ? '#67e8f9' : '#a1a1aa';
            return (
              <View key={idx} style={styles.barCol}>
                <Text style={[styles.mmLabel, { color: labelColor }]}>{mmLabel}</Text>
                {hasAmount ? (
                  <LinearGradient
                    colors={['rgba(29,78,216,0.82)', 'rgba(59,130,246,0.62)']}
                    start={{ x: 0.5, y: 1 }}
                    end={{ x: 0.5, y: 0 }}
                    style={[styles.barWet, { height: barHeight }]}
                  />
                ) : (
                  <View style={[styles.barDry, { height: col.amount === null ? 0 : barHeight }]} />
                )}
              </View>
            );
          })}
        </View>
      </View>

      {/* Hour labels row */}
      <View style={styles.hourLabelsRow}>
        {cols.map((col, idx) => {
          const highlight = (col.prob ?? 0) >= 30 || (col.amount ?? 0) > 0;
          return (
            <Text key={idx} style={[styles.hourLabel, highlight && styles.hourLabelHi]}>
              {col.time.split(':')[0]}
            </Text>
          );
        })}
      </View>

      {/* Legend row */}
      <View style={styles.legendRow}>
        <View style={styles.legendLeft}>
          <View style={styles.legendBarSwatch} />
          <Text style={styles.legendLabel}>Ilość opadów (mm/h)</Text>
        </View>
        <View style={styles.legendRight}>
          <View style={styles.legendLineSwatch} />
          <Text style={styles.legendLabel}>Szansa opadów (%)</Text>
          {!showByDefault ? (
            <Pressable onPress={onCollapse} style={styles.collapseBtn} accessibilityLabel="Zwiń wykres opadów">
              <Text style={styles.collapseText}>Zwiń</Text>
              <Icon name="chevron-up" size={11} color="#d4d4d8" strokeWidth={2.4} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {hasMissingProb ? (
        <Text style={styles.chartNote}>Przerwa na linii oznacza brak danych o szansie opadów.</Text>
      ) : null}
      {hasMissingAmount ? (
        <Text style={styles.chartNote}>Kreska oznacza brak danych o ilości opadów.</Text>
      ) : null}
    </View>
  );
}

export const HourlyStrip = React.memo(function HourlyStrip({
  hourly,
  currentIdx,
  onOpenLandscape,
  onHorizontalLock,
  rainIntensity = 'none',
  rainPaused = false,
}: HourlyStripProps) {
  const [showPrecipChart, setShowPrecipChart] = useState(false);
  const [viewportW, setViewportW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const [scrollXAnim] = useState(() => new Animated.Value(0));
  const { width: winW } = useWindowDimensions();
  const compactHeader = winW < 410;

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
          text: getDayLabel(dayKey, todayKey).toLocaleUpperCase('pl-PL'),
        });
        prevDay = dayKey;
      }
      list.push({
        type: 'hour',
        key: `hr-${i}`,
        idx: i,
        label: i === currentIdx ? 'Teraz' : formatTime(iso),
        missingAmount: hourly.precipitation?.[i] == null,
        temp: hourly.temperature_2m[i] ?? null,
        code: hourly.weathercode[i] ?? 0,
        isDay: hourly.is_day[i] === 1,
        precipProb: hourly.precipitation_probability?.[i] ?? null,
        isNow: i === currentIdx,
      });
    }
    return list;
  }, [hourly, currentIdx]);

  const next12 = useMemo(() => {
    const sliceEnd = Math.min(currentIdx + 12, hourly.time.length);
    const data: { time: string; prob: number | null; amount: number | null; code: number | undefined }[] = [];
    let showByDefault = false;
    let maxRain = 0;

    for (let i = currentIdx; i < sliceEnd; i++) {
      const prob = hourly.precipitation_probability?.[i] ?? null;
      const amount = hourly.precipitation?.[i] ?? null;
      if ((prob ?? 0) >= 15 || (amount ?? 0) >= 0.1) showByDefault = true;
      maxRain = Math.max(maxRain, amount ?? 0);
      data.push({ time: formatTime(hourly.time[i]), prob, amount, code: hourly.weathercode?.[i] });
    }

    const hasMissingProb = data.some(col => col.prob === null);
    const hasMissingAmount = data.some(col => col.amount === null);
    const firstPrecip =
      data.find(col => (col.code ?? 0) >= 51 || (col.amount ?? 0) > 0) ?? data.find(col => (col.prob ?? 0) > 0);
    const partial = data.length < 12;
    let summary = 'Brak opadów przez najbliższe 12 h';
    if (firstPrecip) {
      const code = firstPrecip.code ?? 0;
      const phenomenon =
        code >= 95
          ? 'Możliwa burza'
          : [71, 73, 75, 77, 85, 86].includes(code)
            ? 'Możliwy śnieg'
            : [56, 57, 66, 67].includes(code)
              ? 'Możliwe marznące opady'
              : [51, 53, 55].includes(code)
                ? 'Możliwa mżawka'
                : 'Możliwe opady';
      const timing = firstPrecip === data[0] ? 'teraz' : `od ${firstPrecip.time}`;
      summary = `${phenomenon} ${timing}${partial ? ` · dane na ${data.length} h` : ''}`;
    } else if (!data.length) {
      summary = 'Brak danych o opadach';
    } else if (hasMissingProb || hasMissingAmount || data.some(col => col.code == null)) {
      summary = `Niepełne dane o opadach${partial ? ` · dane na ${data.length} h` : ''}`;
    } else if (partial) {
      summary = `Brak opadów w prognozie na ${data.length} h`;
    }

    return { data, maxRain, showByDefault, hasMissingProb, hasMissingAmount, partial, summary };
  }, [hourly, currentIdx]);

  const cardW = viewportW > 0 ? Math.max(50, Math.min(68, (viewportW - 24) / 5.5)) : 54;

  const indicatorWidth = contentW > viewportW && contentW > 0 ? (viewportW / contentW) * viewportW : 0;
  const maxScroll = Math.max(1, contentW - viewportW);
  const maxThumbX = Math.max(0, viewportW - indicatorWidth);
  const thumbTranslateX = useMemo(
    () =>
      scrollXAnim.interpolate({
        inputRange: [0, maxScroll],
        outputRange: [0, maxThumbX],
        extrapolate: 'clamp',
      }),
    [scrollXAnim, maxScroll, maxThumbX],
  );

  const onScroll = useMemo(
    () =>
      Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollXAnim } } }],
        { useNativeDriver: Platform.OS !== 'web' },
      ),
    [scrollXAnim],
  );

  return (
    <View style={styles.rainShell}>
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Icon name="clock" size={14} color="#60a5fa" strokeWidth={2.2} />
          <Text style={styles.title}>{compactHeader ? 'GODZINOWA · 36 H' : 'PROGNOZA GODZINOWA'}</Text>
        </View>
        <View style={styles.headerRight}>
          {!compactHeader ? <Text style={styles.hoursTag}>36 h</Text> : null}
          <Pressable onPress={() => onOpenLandscape()} style={styles.chartBtn} accessibilityRole="button" accessibilityLabel="Otwórz pełnoekranowy wykres 7-dniowy">
            <Icon name="maximize-2" size={11} color="#60a5fa" strokeWidth={2.4} />
            <Text style={styles.chartBtnText}>Wykres 7 dni</Text>
          </Pressable>
        </View>
      </View>

      {/* Horizontal hour cards */}
      <View
        onLayout={(e: LayoutChangeEvent) => setViewportW(Math.round(e.nativeEvent.layout.width))}
        onTouchStart={() => onHorizontalLock?.(true)}
        onTouchEnd={() => onHorizontalLock?.(false)}
        onTouchCancel={() => onHorizontalLock?.(false)}
      >
        <Animated.ScrollView
          horizontal
          nestedScrollEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          onScrollBeginDrag={() => onHorizontalLock?.(true)}
          onScrollEndDrag={() => onHorizontalLock?.(false)}
          onMomentumScrollEnd={() => onHorizontalLock?.(false)}
          scrollEventThrottle={16}
          onContentSizeChange={w => setContentW(w)}
          contentContainerStyle={styles.listContent}
          style={Platform.OS === 'web' ? ({ touchAction: 'pan-x pan-y' } as never) : undefined}
        >
          {items.map((item, index) => {
            if (item.type === 'separator') {
              return (
                <View key={item.key} style={styles.sepCol}>
                  <View style={styles.sepLine} />
                  <View style={styles.sepTextWrap}>
                    <Text style={styles.sepText} numberOfLines={1}>
                      {item.text}
                    </Text>
                  </View>
                </View>
              );
            }
            const showProb = !item.missingAmount && item.precipProb !== null && item.precipProb >= 15;
            return (
              <Pressable
                key={item.key}
                onPress={() => onOpenLandscape(hourly.time[item.idx])}
                style={[
                  styles.cell,
                  { width: cardW, marginRight: index === items.length - 1 ? 0 : 6 },
                  item.isNow && styles.cellNow,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Szczegóły pogody o ${formatTime(hourly.time[item.idx])}`}
              >
                <Text style={[styles.hour, item.isNow && styles.hourNow]}>{item.label}</Text>
                <View style={styles.iconWrap}>
                  <Weather3DIcon code={item.code} isDay={item.isDay} size={24} />
                </View>
                <Text style={styles.temp}>{formatTemp(item.temp)}</Text>
                {item.missingAmount ? (
                  <Text style={styles.badgeMuted}>— mm</Text>
                ) : item.precipProb === null ? (
                  <Text style={styles.badgeMuted}>—</Text>
                ) : showProb ? (
                  <View style={styles.probRow}>
                    <Icon name="droplets" size={9} color="#67e8f9" strokeWidth={2.4} />
                    <Text style={styles.probText}>{formatPrecipitationProbability(item.precipProb)}</Text>
                  </View>
                ) : (
                  <View style={styles.badgeSpacer} />
                )}
              </Pressable>
            );
          })}
        </Animated.ScrollView>
      </View>

      {/* Scroll indicator */}
      {indicatorWidth > 0 ? (
        <View style={styles.indicatorTrack}>
          <Animated.View
            style={[styles.indicatorThumb, { width: indicatorWidth, transform: [{ translateX: thumbTranslateX }] }]}
          />
        </View>
      ) : null}

      {/* Hybrid precipitation section */}
      <View style={styles.precipSection}>
        {!next12.showByDefault && !showPrecipChart ? (
          <Pressable
            onPress={() => setShowPrecipChart(true)}
            disabled={!next12.data.length}
            style={styles.precipCollapsedBtn}
            accessibilityRole="button"
            accessibilityState={{ expanded: false }}
          >
            <View style={styles.precipCollapsedLeft}>
              <Icon name="droplets" size={13} color="#a1a1aa" strokeWidth={2.2} />
              <Text style={styles.precipSummary} numberOfLines={2}>
                {next12.summary}
              </Text>
            </View>
            {next12.data.length > 0 ? (
              <View style={styles.precipShowRow}>
                <Text style={styles.precipShowText}>Opady 12 h</Text>
                <Icon name="chevron-down" size={12} color="#93c5fd" strokeWidth={2.4} />
              </View>
            ) : null}
          </Pressable>
        ) : (
          <PrecipChart
            cols={next12.data}
            maxRain={next12.maxRain}
            showByDefault={next12.showByDefault}
            onCollapse={() => setShowPrecipChart(false)}
            partial={next12.partial}
            hasMissingProb={next12.hasMissingProb}
            hasMissingAmount={next12.hasMissingAmount}
          />
        )}
      </View>
    </View>
    <CardRainOverlay intensity={rainIntensity} paused={rainPaused} seed={2} borderRadius={24} density="card" />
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
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 10,
    boxShadow: '0px 10px 16px rgba(0, 0, 0, 0.35)',
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    rowGap: 4,
    paddingHorizontal: 4,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  title: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: '#e4e4e7',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  hoursTag: {
    fontSize: 11,
    color: '#d4d4d8',
    fontWeight: '500',
  },
  chartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(59,130,246,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.34)',
  },
  chartBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#bfdbfe',
  },
  listContent: {
    paddingVertical: 2,
    paddingHorizontal: 2,
    alignItems: 'stretch',
  },
  sepCol: {
    height: CELL_HEIGHT,
    minWidth: 52,
    marginRight: 6,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sepLine: {
    position: 'absolute',
    left: '50%',
    top: 8,
    bottom: 8,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  sepTextWrap: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(59,130,246,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sepText: {
    textAlign: 'center',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: '#bfdbfe',
  },
  cell: {
    height: CELL_HEIGHT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingVertical: 9,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cellNow: {
    backgroundColor: 'rgba(59,130,246,0.26)',
    borderColor: 'rgba(96,165,250,0.55)',
  },
  hour: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '600',
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  hourNow: {
    color: '#bfdbfe',
  },
  iconWrap: {
    marginVertical: 2,
  },
  temp: {
    fontSize: 14,
    lineHeight: 17,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  probRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 14,
  },
  probText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  badgeMuted: {
    fontSize: 10.5,
    lineHeight: 14,
    height: 14,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  badgeSpacer: {
    height: 14,
  },
  indicatorTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    marginHorizontal: 2,
  },
  indicatorThumb: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(147,197,253,0.7)',
  },
  precipSection: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  precipCollapsedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  precipCollapsedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  precipSummary: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '500',
    color: '#e4e4e7',
    flexShrink: 1,
  },
  precipShowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  precipShowText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#93c5fd',
  },
  chartCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 8,
    gap: 6,
    overflow: 'hidden',
  },
  partialNote: {
    fontSize: 11,
    color: '#d4d4d8',
  },
  visualizer: {
    height: 80,
    width: '100%',
    position: 'relative',
  },
  pctLabels: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 30,
  },
  pctLabel: {
    position: 'absolute',
    right: 0,
    fontSize: 10.5,
    lineHeight: 12,
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  svgArea: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    right: 32,
  },
  barsLayer: {
    position: 'absolute',
    left: 0,
    right: 32,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 4,
    paddingBottom: 12,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  mmLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginBottom: 2,
  },
  barWet: {
    width: 14,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(96,165,250,0.4)',
  },
  barDry: {
    width: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  hourLabelsRow: {
    flexDirection: 'row',
    paddingLeft: 4,
    paddingRight: 36,
  },
  hourLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 13,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  hourLabelHi: {
    color: '#ffffff',
    fontWeight: '600',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    rowGap: 4,
    columnGap: 8,
    paddingHorizontal: 4,
    paddingTop: 6,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendBarSwatch: {
    width: 10,
    height: 8,
    borderRadius: 2,
    backgroundColor: 'rgba(59,130,246,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.4)',
  },
  legendLineSwatch: {
    width: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#22d3ee',
  },
  legendLabel: {
    fontSize: 11.5,
    color: '#e4e4e7',
    fontWeight: '500',
  },
  collapseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  collapseText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  chartNote: {
    fontSize: 11,
    color: '#d4d4d8',
  },
});
