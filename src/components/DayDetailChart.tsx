import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { HourlyData } from '../lib/types';
import {
  formatPrecipitationProbability,
  formatTemp,
  getCloudCoverInfo,
  getGappedChartPaths,
  getSmoothTempColor,
  getSmoothWindColor,
  getSvgSpline,
} from '../lib/utils';
import { getWeatherInfo } from '../lib/weather-codes';
import { Icon } from './Icon';
import { UniversalSvg } from './UniversalSvg';

interface DayDetailChartProps {
  dateStr: string;
  isToday: boolean;
  currentIdx: number;
  hourly: HourlyData;
  onHorizontalLock?: (locked: boolean) => void;
}

const COL_WIDTH = 38;
const SVG_HEIGHT = 64;

export function DayDetailChart({ dateStr, isToday, currentIdx, hourly, onHorizontalLock }: DayDetailChartProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [activeHourIdx, setActiveHourIdx] = useState<number | null>(null);

  const hours = useMemo(() => {
    const list: {
      idx: number;
      timeStr: string;
      hourNum: number;
      temp: number;
      hasTemp: boolean;
      apparentTemp: number;
      weathercode: number;
      isDay: boolean;
      cloudCover: number;
      precipAmount: number;
      hasPrecipAmount: boolean;
      precipProb: number | null;
      windSpeed: number;
      windDir: number;
      windGusts: number;
      humidity: number;
      uvIndex: number;
      pressure: number;
    }[] = [];

    for (let i = 0; i < hourly.time.length; i++) {
      const timeStr = hourly.time[i];
      if (!timeStr.startsWith(dateStr)) continue;
      const hourNum = parseInt(timeStr.slice(11, 13), 10) || 0;
      const rawTemp = hourly.temperature_2m[i];
      const rawPrecip = hourly.precipitation?.[i];
      list.push({
        idx: i,
        timeStr,
        hourNum,
        temp: Math.round(rawTemp ?? 0),
        hasTemp: rawTemp != null,
        apparentTemp: Math.round(hourly.apparent_temperature?.[i] ?? rawTemp ?? 0),
        weathercode: hourly.weathercode[i] ?? 0,
        isDay: hourly.is_day[i] === 1,
        cloudCover: Math.round(hourly.cloudcover?.[i] ?? 0),
        precipAmount: rawPrecip ?? 0,
        hasPrecipAmount: rawPrecip != null,
        precipProb: hourly.precipitation_probability?.[i] ?? null,
        windSpeed: Math.round(hourly.windspeed_10m?.[i] ?? 0),
        windDir: Math.round(hourly.winddirection_10m?.[i] ?? 0),
        windGusts: Math.round(hourly.windgusts_10m?.[i] ?? hourly.windspeed_10m?.[i] ?? 0),
        humidity: Math.round(hourly.relativehumidity_2m?.[i] ?? 0),
        uvIndex: Math.round(hourly.uv_index?.[i] ?? 0),
        pressure: Math.round(hourly.surface_pressure?.[i] ?? 1013),
      });
    }
    return list;
  }, [hourly, dateStr]);

  const stats = useMemo(() => {
    if (!hours.length) return { minTemp: 0, maxTemp: 0, maxRain: 0 };
    const temps = hours.filter(h => h.hasTemp).map(h => h.temp);
    return {
      minTemp: temps.length ? Math.min(...temps) : 0,
      maxTemp: temps.length ? Math.max(...temps) : 0,
      maxRain: Math.max(...hours.map(h => h.precipAmount)),
    };
  }, [hours]);

  // Align "Teraz" for today or 06:00 for future days on mount
  useEffect(() => {
    if (!hours.length) return;
    let targetIdx = -1;
    if (isToday) {
      targetIdx = hours.findIndex(h => h.idx === currentIdx);
      if (targetIdx < 0) {
        const curHr = parseInt(hourly.time[currentIdx]?.slice(11, 13) ?? '0', 10);
        targetIdx = hours.findIndex(h => h.hourNum === curHr);
      }
    } else {
      targetIdx = hours.findIndex(h => h.hourNum === 6);
    }
    if (targetIdx > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({ x: targetIdx * COL_WIDTH, y: 0, animated: false });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [hours, isToday, currentIdx, hourly.time]);

  const chartWidth = hours.length * COL_WIDTH;
  const tempSpan = Math.max(3, stats.maxTemp - stats.minTemp);
  const maxTempIdx = hours.findIndex(h => h.hasTemp && h.temp === stats.maxTemp);
  const minTempIdx = hours.findIndex(h => h.hasTemp && h.temp === stats.minTemp);

  const svgXml = useMemo(() => {
    if (!hours.length) return '';
    const getTempY = (t: number) => 52 - ((t - stats.minTemp) / tempSpan) * 30;
    const getCloudY = (c: number) => Math.max(1.5, (c / 100) * 56);

    const tempPoints = hours.map((h, i) => ({ x: i * COL_WIDTH + COL_WIDTH / 2, y: getTempY(h.temp) }));
    const cloudPoints = hours.map((h, i) => ({ x: i * COL_WIDTH + COL_WIDTH / 2, y: getCloudY(h.cloudCover) }));

    const tempPaths = getGappedChartPaths(tempPoints, index => hours[index].hasTemp, getSvgSpline);
    const tempSplineD = tempPaths.line;
    const cloudSplineD = cloudPoints.length >= 2 ? getSvgSpline(cloudPoints) : '';

    const firstX = tempPoints[0]?.x ?? 0;
    const lastX = tempPoints[tempPoints.length - 1]?.x ?? chartWidth;

    const tempAreaD = tempPaths.area(58);
    const cloudAreaD = cloudSplineD
      ? `M ${firstX.toFixed(1)} 0 L ${cloudSplineD.slice(1)} L ${lastX.toFixed(1)} 0 Z`
      : '';

    const stops = hours
      .map((h, i) => {
        const pct = (((i + 0.5) / hours.length) * 100).toFixed(1);
        return `<stop offset="${pct}%" stop-color="${getSmoothTempColor(h.temp)}" />`;
      })
      .join('');

    const nightRects = hours
      .map((h, i) =>
        h.isDay
          ? ''
          : `<rect x="${i * COL_WIDTH}" y="0" width="${COL_WIDTH}" height="${SVG_HEIGHT}" fill="#020617" fill-opacity="0.22" />`,
      )
      .join('');

    const nodes = tempPoints
      .map((p, idx) => {
        const h = hours[idx];
        if (!h.hasTemp) {
          return `<text x="${p.x.toFixed(1)}" y="38" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="9">—</text>`;
        }
        const isCurrent = isToday && h.idx === currentIdx;
        const isPeak = idx === maxTempIdx;
        const isLow = idx === minTempIdx && stats.maxTemp !== stats.minTemp;
        const isScrub = activeHourIdx === idx;
        const tColor = getSmoothTempColor(h.temp);
        const r = isPeak || isCurrent || isScrub ? 2.6 : 2.1;
        const labelFill = isScrub ? '#a5f3fc' : isCurrent ? '#bfdbfe' : '#ffffff';
        const weight = isPeak || isCurrent || isScrub ? '700' : '600';

        return `
          ${isCurrent ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.8" fill="none" stroke="#60a5fa" stroke-width="1.5" />` : ''}
          ${isPeak || isLow ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="none" stroke="${tColor}" stroke-width="1" opacity="0.8" />` : ''}
          ${isScrub ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7.5" fill="none" stroke="#22d3ee" stroke-width="1.8" />` : ''}
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${isScrub ? '#22d3ee' : tColor}" stroke="#09090b" stroke-width="1" />
          <text x="${p.x.toFixed(1)}" y="${(p.y - 6.5).toFixed(1)}" text-anchor="middle" fill="${labelFill}" font-family="sans-serif" font-size="11" font-weight="${weight}">${h.temp}°</text>
        `;
      })
      .join('');

    const uid = dateStr.replace(/[^0-9]/g, '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${chartWidth} ${SVG_HEIGHT}">
      <defs>
        <linearGradient id="tl_${uid}" x1="0%" y1="0%" x2="100%" y2="0%">${stops}</linearGradient>
        <linearGradient id="ta_${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.18" />
          <stop offset="60%" stop-color="#38bdf8" stop-opacity="0.04" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="cc_${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.28" />
          <stop offset="70%" stop-color="#94a3b8" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#64748b" stop-opacity="0.05" />
        </linearGradient>
      </defs>
      ${nightRects}
      <line x1="0" y1="28" x2="${chartWidth}" y2="28" stroke="rgba(255,255,255,0.08)" stroke-width="0.8" stroke-dasharray="2 3" />
      <line x1="0" y1="56" x2="${chartWidth}" y2="56" stroke="rgba(255,255,255,0.10)" stroke-width="0.8" stroke-dasharray="2 3" />
      <text x="3" y="26" fill="rgba(203,213,225,0.42)" font-family="sans-serif" font-size="7" font-style="italic">50%</text>
      <text x="3" y="54" fill="rgba(203,213,225,0.42)" font-family="sans-serif" font-size="7" font-style="italic">100%</text>
      ${cloudAreaD ? `<path d="${cloudAreaD}" fill="url(#cc_${uid})" />` : ''}
      ${cloudSplineD ? `<path d="${cloudSplineD}" fill="none" stroke="#cbd5e1" stroke-width="1.2" stroke-dasharray="2 2" stroke-linecap="round" opacity="0.45" />` : ''}
      ${tempAreaD ? `<path d="${tempAreaD}" fill="url(#ta_${uid})" />` : ''}
      ${tempSplineD ? `<path d="${tempSplineD}" fill="none" stroke="url(#tl_${uid})" stroke-width="2.4" stroke-linecap="round" />` : ''}
      ${nodes}
    </svg>`;
  }, [hours, stats.minTemp, stats.maxTemp, tempSpan, chartWidth, isToday, currentIdx, maxTempIdx, minTempIdx, activeHourIdx, dateStr]);

  if (!hours.length) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Brak szczegółowych danych godzinowych dla tego dnia.</Text>
      </View>
    );
  }

  const maxRainCap = Math.max(1.5, Math.ceil(stats.maxRain * 1.25 * 10) / 10);
  const needsRainBars = hours.some(
    h => !h.hasPrecipAmount || h.precipAmount > 0 || h.precipProb === null || h.precipProb >= 20,
  );
  const currentLocalIdx = isToday ? hours.findIndex(h => h.idx === currentIdx) : -1;
  const activeHour = activeHourIdx !== null ? hours[activeHourIdx] : null;

  const toggleHour = (idx: number) => {
    setActiveHourIdx(prev => (prev === idx ? null : idx));
  };

  return (
    <View style={styles.container}>
      {/* Header: Title, Range Pill & Compact 4-metric Legend */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>PRZEBIEG DOBY</Text>
          <View style={styles.rangePill}>
            <Text style={styles.rangeMax}>{stats.maxTemp}°</Text>
            <Text style={styles.rangeSlash}> / </Text>
            <Text style={styles.rangeMin}>{stats.minTemp}°</Text>
          </View>
        </View>

        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { backgroundColor: '#fbbf24' }]} />
            <Text style={[styles.legendText, { color: '#d4d4d8' }]}>°C</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { backgroundColor: 'rgba(203,213,225,0.7)' }]} />
            <Text style={[styles.legendText, { color: '#cbd5e1' }]}>Chmury %</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={styles.legendSquare} />
            <Text style={[styles.legendText, { color: '#67e8f9' }]}>mm / %</Text>
          </View>
          <View style={styles.legendItem}>
            <Text style={styles.legendArrow}>↗</Text>
            <Text style={[styles.legendText, { color: '#6ee7b7' }]}>km/h</Text>
          </View>
        </View>
      </View>

      {/* Interactive Hour HUD */}
      {activeHour ? (
        <View style={styles.hud}>
          <View style={styles.hudTop}>
            <View style={styles.hudTopLeft}>
              <View style={styles.hudTimeCol}>
                <View style={styles.hudTimeBadge}>
                  <Text style={styles.hudTimeText}>
                    {isToday && activeHour.idx === currentIdx
                      ? 'TERAZ'
                      : `${String(activeHour.hourNum).padStart(2, '0')}:00`}
                  </Text>
                </View>
                <Text style={styles.hudDayNight}>{activeHour.isDay ? 'DZIEŃ' : 'NOC'}</Text>
              </View>

              <View style={styles.hudDivider} />

              <View style={styles.hudCondRow}>
                <Weather3DIcon code={activeHour.weathercode} isDay={activeHour.isDay} size={24} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.hudCondLabel} numberOfLines={1}>
                    {getWeatherInfo(activeHour.weathercode, activeHour.isDay).label}
                  </Text>
                  <Text style={styles.hudTempLine}>
                    <Text style={styles.hudTempBold}>{formatTemp(activeHour.hasTemp ? activeHour.temp : null)}</Text>
                    <Text style={styles.hudFeels}>  odcz. {activeHour.apparentTemp}°</Text>
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              onPress={() => setActiveHourIdx(null)}
              style={styles.hudClose}
              accessibilityLabel="Zamknij podgląd godziny"
              hitSlop={6}
            >
              <Icon name="x" size={12} color="#a1a1aa" strokeWidth={2.5} />
            </Pressable>
          </View>

          <View style={styles.hudGrid}>
            <View style={styles.hudRow}>
              <View style={styles.hudTile}>
                <View style={styles.hudTileHead}>
                  <Icon name="cloud" size={12} color="#cbd5e1" strokeWidth={2.2} />
                  <Text style={styles.hudTileLabel} numberOfLines={1}>CHMURY</Text>
                </View>
                <Text style={styles.hudTileVal}>{activeHour.cloudCover}%</Text>
                <Text style={styles.hudTileSub} numberOfLines={1}>
                  {getCloudCoverInfo(activeHour.cloudCover).label}
                </Text>
              </View>

              <View style={styles.hudTile}>
                <View style={styles.hudTileHead}>
                  <Icon name="droplets" size={12} color="#22d3ee" strokeWidth={2.2} />
                  <Text style={styles.hudTileLabel} numberOfLines={1}>OPADY</Text>
                </View>
                <Text style={[styles.hudTileVal, { color: '#67e8f9' }]}>
                  {activeHour.hasPrecipAmount ? `${activeHour.precipAmount.toFixed(1)} mm` : '— mm'}
                </Text>
                <Text style={[styles.hudTileSub, { color: 'rgba(103,232,249,0.92)' }]} numberOfLines={1}>
                  {activeHour.precipProb === null ? 'Brak szans' : `${formatPrecipitationProbability(activeHour.precipProb)} szans`}
                </Text>
              </View>
            </View>

            <View style={styles.hudRow}>
              <View style={styles.hudTile}>
                <View style={styles.hudTileHead}>
                  <Icon name="wind" size={12} color="#34d399" strokeWidth={2.2} />
                  <Text style={styles.hudTileLabel} numberOfLines={1}>WIATR</Text>
                </View>
                <View style={styles.hudWindValRow}>
                  <Icon
                    name="arrow-up"
                    size={11}
                    color="#34d399"
                    strokeWidth={3}
                    style={{ transform: [{ rotate: `${activeHour.windDir + 180}deg` }] }}
                  />
                  <Text style={[styles.hudTileVal, { color: '#6ee7b7' }]} numberOfLines={1}>
                    {activeHour.windSpeed}
                    <Text style={styles.hudUnit}> km/h</Text>
                  </Text>
                </View>
                <Text style={[styles.hudTileSub, { color: 'rgba(52,211,153,0.92)' }]} numberOfLines={1}>
                  por. {activeHour.windGusts} km/h
                </Text>
              </View>

              <View style={styles.hudTile}>
                <View style={styles.hudTileHead}>
                  <Icon name="gauge" size={12} color="#fbbf24" strokeWidth={2.2} />
                  <Text style={styles.hudTileLabel} numberOfLines={1}>WARUNKI</Text>
                </View>
                <Text style={styles.hudTileVal} numberOfLines={1}>
                  {activeHour.humidity}%<Text style={styles.hudUnit}> wilg.</Text>
                </Text>
                <Text style={styles.hudTileSub} numberOfLines={1}>
                  {activeHour.pressure} hPa{activeHour.uvIndex > 0 ? ` · UV ${activeHour.uvIndex}` : ''}
                </Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* Synchronized Horizontal Scroll Timeline */}
      <ScrollView
        ref={scrollRef}
        horizontal
        nestedScrollEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        onTouchStart={() => onHorizontalLock?.(true)}
        onTouchEnd={() => onHorizontalLock?.(false)}
        onTouchCancel={() => onHorizontalLock?.(false)}
        onScrollBeginDrag={() => onHorizontalLock?.(true)}
        onScrollEndDrag={() => onHorizontalLock?.(false)}
        onMomentumScrollEnd={() => onHorizontalLock?.(false)}
        contentContainerStyle={{ paddingVertical: 2 }}
      >
        <View style={{ width: chartWidth, position: 'relative', gap: 4 }}>
          {/* 1. Hour Buttons Row */}
          <View style={styles.rowStrip}>
            {hours.map((h, idx) => {
              const isCurrent = isToday && h.idx === currentIdx;
              const isScrub = activeHourIdx === idx;
              return (
                <Pressable
                  key={h.idx}
                  onPress={() => toggleHour(idx)}
                  accessibilityRole="button"
                  accessibilityLabel={`Szczegóły pogody o ${String(h.hourNum).padStart(2, '0')}:00`}
                  style={[
                    styles.hourBtn,
                    isScrub
                      ? styles.hourBtnScrub
                      : isCurrent
                        ? styles.hourBtnNow
                        : h.isDay
                          ? styles.hourBtnDay
                          : styles.hourBtnNight,
                  ]}
                >
                  <Text
                    style={[
                      styles.hourBtnText,
                      isScrub
                        ? styles.hourTextScrub
                        : isCurrent
                          ? styles.hourTextNow
                          : h.isDay
                            ? styles.hourTextDay
                            : styles.hourTextNight,
                    ]}
                    numberOfLines={1}
                  >
                    {isCurrent ? 'Teraz' : String(h.hourNum).padStart(2, '0')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 2. Upper Zone: Temperature + Cloud Cover SVG + Weather Icons Row */}
          <View style={styles.zoneCard}>
            <View style={{ width: chartWidth, height: SVG_HEIGHT }}>
              <UniversalSvg xml={svgXml} width={chartWidth} height={SVG_HEIGHT} />
              {/* Transparent tap columns over the chart */}
              <View style={[StyleSheet.absoluteFill, styles.rowStrip]}>
                {hours.map((h, idx) => (
                  <Pressable key={h.idx} onPress={() => toggleHour(idx)} style={{ width: COL_WIDTH, height: SVG_HEIGHT }} />
                ))}
              </View>
            </View>

            <View style={styles.iconsRow}>
              {hours.map((h, idx) => (
                <Pressable key={h.idx} onPress={() => toggleHour(idx)} style={styles.iconCell}>
                  <Weather3DIcon code={h.weathercode} isDay={h.isDay} size={15} />
                </Pressable>
              ))}
            </View>
          </View>

          {/* 3. Lower Zone: Precipitation Bars + Wind Speed & Direction */}
          <View style={styles.zoneCard}>
            {/* Precipitation row */}
            <View style={[styles.precipRow, { height: needsRainBars ? 40 : 18 }]}>
              {hours.map((h, idx) => {
                const hasAmount = h.precipAmount > 0;
                const barHeight = hasAmount
                  ? Math.max(3, Math.min(16, Math.round((h.precipAmount / maxRainCap) * 15)))
                  : 0;
                const barWidth = Math.max(4, Math.min(22, Math.round(((h.precipProb ?? 0) / 100) * 17) + 4));

                return (
                  <Pressable key={h.idx} onPress={() => toggleHour(idx)} style={styles.precipCell}>
                    {!h.hasPrecipAmount ? (
                      <Text style={styles.precipDry}>—</Text>
                    ) : hasAmount ? (
                      <>
                        <Text style={styles.precipMm}>{h.precipAmount.toFixed(1)}</Text>
                        <LinearGradient
                          colors={['#22d3ee', '#2563eb']}
                          style={[styles.precipBar, { width: barWidth, height: barHeight }]}
                        />
                        <Text style={styles.precipProbSmall}>{formatPrecipitationProbability(h.precipProb)}</Text>
                      </>
                    ) : h.precipProb === null || h.precipProb >= 20 ? (
                      <Text style={styles.precipProbOnly}>{formatPrecipitationProbability(h.precipProb)}</Text>
                    ) : (
                      <Text style={styles.precipDry}>0</Text>
                    )}
                  </Pressable>
                );
              })}
            </View>

            {/* Wind Speed & Direction row */}
            <View style={styles.windRow}>
              {hours.map((h, idx) => {
                const isScrub = activeHourIdx === idx;
                const windColor = getSmoothWindColor(h.windSpeed);
                const pct = Math.min(100, Math.max(15, (h.windSpeed / 35) * 100));
                return (
                  <Pressable
                    key={h.idx}
                    onPress={() => toggleHour(idx)}
                    style={[
                      styles.windCell,
                      isScrub ? styles.windCellScrub : { backgroundColor: 'rgba(255,255,255,0.03)' },
                    ]}
                  >
                    <View style={styles.windTop}>
                      <Icon
                        name="arrow-up"
                        size={8}
                        color={windColor}
                        strokeWidth={3}
                        style={{ transform: [{ rotate: `${h.windDir + 180}deg` }] }}
                      />
                      <Text style={[styles.windNum, { color: windColor }]}>{h.windSpeed}</Text>
                    </View>
                    <View style={styles.windTrack}>
                      <View style={[styles.windFill, { width: `${pct}%`, backgroundColor: windColor }]} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 4. Full-height Vertical Dashed Guides (Teraz + Active Selection) */}
          {currentLocalIdx >= 0 ? (
            <View
              pointerEvents="none"
              style={[styles.guideNow, { left: currentLocalIdx * COL_WIDTH + COL_WIDTH / 2 }]}
            />
          ) : null}
          {activeHourIdx !== null ? (
            <View
              pointerEvents="none"
              style={[styles.guideScrub, { left: activeHourIdx * COL_WIDTH + COL_WIDTH / 2 }]}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 4,
    marginBottom: 8,
    marginHorizontal: -6,
    padding: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(24,24,27,0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    gap: 6,
  },
  emptyBox: {
    marginVertical: 6,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(24,24,27,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12,
    color: '#71717a',
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 4,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#ffffff',
  },
  rangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  rangeMax: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fcd34d',
  },
  rangeSlash: {
    fontSize: 10.5,
    color: '#a1a1aa',
  },
  rangeMin: {
    fontSize: 11,
    fontWeight: '600',
    color: '#67e8f9',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  legendLine: {
    width: 7,
    height: 2,
    borderRadius: 2,
  },
  legendSquare: {
    width: 6,
    height: 6,
    borderRadius: 2,
    backgroundColor: '#22d3ee',
  },
  legendArrow: {
    fontSize: 9,
    fontWeight: '700',
    color: '#34d399',
  },
  legendText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  hud: {
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.50)',
    gap: 8,
  },
  hudTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hudTopLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudTimeCol: {
    alignItems: 'flex-start',
    flexShrink: 0,
  },
  hudTimeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(6,182,212,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.32)',
  },
  hudTimeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#67e8f9',
    letterSpacing: 0.4,
  },
  hudDayNight: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#a1a1aa',
    marginTop: 2,
    marginLeft: 2,
  },
  hudDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  hudCondRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudCondLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  hudTempLine: {
    marginTop: 1,
    fontSize: 11.5,
  },
  hudTempBold: {
    fontWeight: '700',
    color: '#ffffff',
  },
  hudFeels: {
    color: '#a1a1aa',
  },
  hudClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudGrid: {
    flexDirection: 'column',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
  },
  hudRow: {
    flexDirection: 'row',
    gap: 6,
  },
  hudTile: {
    flex: 1,
    minWidth: 0,
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 3,
  },
  hudTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hudTileLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#d4d4d8',
    flexShrink: 1,
  },
  hudTileVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  hudUnit: {
    fontSize: 10.5,
    fontWeight: '400',
    color: '#d4d4d8',
  },
  hudWindValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  hudTileSub: {
    fontSize: 11,
    fontWeight: '500',
    color: '#e4e4e7',
  },
  rowStrip: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hourBtn: {
    width: COL_WIDTH,
    paddingVertical: 3,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourBtnDay: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  hourBtnNight: {
    backgroundColor: 'rgba(9,9,11,0.40)',
  },
  hourBtnNow: {
    backgroundColor: 'rgba(59,130,246,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.55)',
  },
  hourBtnScrub: {
    backgroundColor: 'rgba(6,182,212,0.42)',
    borderWidth: 1,
    borderColor: '#67e8f9',
  },
  hourBtnText: {
    fontSize: 11,
    lineHeight: 14,
  },
  hourTextDay: {
    color: '#e4e4e7',
    fontWeight: '600',
  },
  hourTextNight: {
    color: '#a1a1aa',
    fontWeight: '500',
  },
  hourTextNow: {
    color: '#bfdbfe',
    fontWeight: '700',
  },
  hourTextScrub: {
    color: '#cffafe',
    fontWeight: '900',
  },
  zoneCard: {
    borderRadius: 12,
    backgroundColor: 'rgba(24,24,27,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
  },
  iconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  iconCell: {
    width: COL_WIDTH,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  precipRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingTop: 4,
    paddingBottom: 3,
  },
  precipCell: {
    width: COL_WIDTH,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  precipMm: {
    fontSize: 10,
    fontWeight: '800',
    color: '#67e8f9',
    marginBottom: 1,
  },
  precipBar: {
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderTopWidth: 1,
    borderColor: 'rgba(103,232,249,0.5)',
  },
  precipProbSmall: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#a5f3fc',
    marginTop: 1,
  },
  precipProbOnly: {
    fontSize: 10,
    fontWeight: '600',
    color: '#67e8f9',
    marginBottom: 1,
  },
  precipDry: {
    fontSize: 9.5,
    color: '#a1a1aa',
    marginBottom: 1,
  },
  windRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  windCell: {
    width: COL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    borderRadius: 7,
    gap: 3,
  },
  windCellScrub: {
    backgroundColor: 'rgba(6,182,212,0.25)',
    borderWidth: 1,
    borderColor: '#22d3ee',
  },
  windTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  windNum: {
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
  windTrack: {
    width: 18,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden',
  },
  windFill: {
    height: '100%',
    borderRadius: 2,
  },
  guideNow: {
    position: 'absolute',
    top: 24,
    bottom: 0,
    width: 1,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(96,165,250,0.50)',
  },
  guideScrub: {
    position: 'absolute',
    top: 24,
    bottom: 0,
    width: 1.5,
    borderLeftWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#22d3ee',
  },
});
