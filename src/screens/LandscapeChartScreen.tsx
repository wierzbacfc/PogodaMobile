import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UniversalSvg } from '../components/UniversalSvg';
import type { SavedLocation, WeatherResult } from '../lib/types';
import {
  degreesToArrow,
  escapeXml,
  formatHourShort,
  formatMm,
  formatTemp,
  formatTime,
  formatVisibilityKm,
  getCurrentHourIndex,
  getDateKeyFromHour,
  getDayLabel,
  getFogLabel,
  getFogLevel,
  getFogStrength,
  getSmoothTempColor,
  getSmoothWindColor,
  getSvgSpline,
  getWindDirectionDetails,
} from '../lib/utils';
import { getWeatherInfo, type WeatherIconType } from '../lib/weather-codes';

interface LandscapeChartScreenProps {
  location: SavedLocation;
  weather: WeatherResult;
  initialHourIso?: string;
  onClose: () => void;
}

const COL_WIDTH = 44;
const CHART_HEIGHT = 248;

function buildTimelineIcon(iconType: WeatherIconType, cx: number, cy: number, fogLevel: 1 | 2 | 3): string {
  switch (iconType) {
    case 'Sun':
      return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="#fde047" />`;
    case 'Moon':
      return `<path d="M${cx + 3.2} ${cy + 3} a4 4 0 0 1 -5 -5 a4 4 0 1 0 5 5 z" fill="#e0e7ff" />`;
    case 'CloudSun':
      return `<circle cx="${cx + 2.8}" cy="${cy - 2}" r="3" fill="#fde047" />
        <rect x="${cx - 5.5}" y="${cy - 1}" width="10.5" height="5" rx="2.5" fill="rgba(255,255,255,0.92)" />`;
    case 'CloudMoon':
      return `<circle cx="${cx + 2.6}" cy="${cy - 2}" r="2.8" fill="#c7d2fe" />
        <rect x="${cx - 5.5}" y="${cy - 1}" width="10.5" height="5" rx="2.5" fill="rgba(226,232,240,0.88)" />`;
    case 'CloudDrizzle':
      return `<rect x="${cx - 5.5}" y="${cy - 3.5}" width="11" height="5" rx="2.5" fill="#cbd5e1" />
        <circle cx="${cx}" cy="${cy + 4.2}" r="1.4" fill="#38bdf8" />`;
    case 'CloudRain':
      return `<rect x="${cx - 5.5}" y="${cy - 3.5}" width="11" height="5" rx="2.5" fill="#dbeafe" />
        <line x1="${cx - 2.2}" y1="${cy + 2.8}" x2="${cx - 3.2}" y2="${cy + 6}" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" />
        <line x1="${cx + 2.2}" y1="${cy + 2.8}" x2="${cx + 1.2}" y2="${cy + 6}" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round" />`;
    case 'CloudLightning':
      return `<rect x="${cx - 5.5}" y="${cy - 3.5}" width="11" height="5" rx="2.5" fill="#cbd5e1" />
        <polygon points="${cx + 1},${cy + 1.5} ${cx - 2.2},${cy + 5} ${cx + 0.5},${cy + 5} ${cx - 1},${cy + 8} ${cx + 3.2},${cy + 3.8} ${cx + 0.8},${cy + 3.8}" fill="#fde047" />`;
    case 'Snowflake':
      return `<rect x="${cx - 5.5}" y="${cy - 3.5}" width="11" height="5" rx="2.5" fill="#e0f2fe" />
        <circle cx="${cx - 2.2}" cy="${cy + 4.2}" r="1.3" fill="#ffffff" />
        <circle cx="${cx + 2.2}" cy="${cy + 4.2}" r="1.3" fill="#ffffff" />`;
    case 'CloudFog': {
      // 1 to 3 bars depending on fog density (exact PWA rule!)
      const bars: string[] = [
        `<line x1="${cx - 5.5}" y1="${cy + 2.5}" x2="${cx + 5.5}" y2="${cy + 2.5}" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" />`,
      ];
      if (fogLevel >= 2) {
        bars.push(
          `<line x1="${cx - 4.5}" y1="${cy - 0.5}" x2="${cx + 5.5}" y2="${cy - 0.5}" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round" />`,
        );
      }
      if (fogLevel >= 3) {
        bars.push(
          `<line x1="${cx - 5.5}" y1="${cy - 3.5}" x2="${cx + 4.5}" y2="${cy - 3.5}" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round" />`,
        );
      }
      return bars.join('');
    }
    case 'Cloud':
    default:
      return `<rect x="${cx - 5.5}" y="${cy - 2}" width="11" height="5" rx="2.5" fill="rgba(226,232,240,0.86)" />`;
  }
}

export function LandscapeChartScreen({
  location,
  weather,
  initialHourIso,
  onClose,
}: LandscapeChartScreenProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const currentIdx = useMemo(
    () => getCurrentHourIndex(weather.hourly.time, weather.timezone),
    [weather.hourly.time, weather.timezone],
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  const hours = useMemo(() => {
    const start = Math.max(0, currentIdx);
    const end = Math.min(start + 72, weather.hourly.time.length);
    const todayKey = getDateKeyFromHour(weather.hourly.time[start]);
    let prevDay = '';

    const list = [];
    for (let i = start; i < end; i++) {
      const iso = weather.hourly.time[i];
      const dayKey = getDateKeyFromHour(iso);
      const isNewDay = dayKey !== prevDay;
      prevDay = dayKey;
      const code = weather.hourly.weathercode[i] ?? 0;
      const vis = weather.hourly.visibility?.[i] ?? null;
      const isFog = code === 45 || code === 48;
      list.push({
        idx: i,
        offset: i - start,
        timeIso: iso,
        dayKey,
        dayLabel: isNewDay ? getDayLabel(dayKey, todayKey) : '',
        hourLabel: formatHourShort(iso),
        temp: weather.hourly.temperature_2m[i] ?? null,
        feelsLike: weather.hourly.apparent_temperature[i] ?? null,
        precipMm: weather.hourly.precipitation[i] ?? 0,
        precipProb: weather.hourly.precipitation_probability[i] ?? null,
        windKmh: weather.hourly.windspeed_10m[i] ?? 0,
        gustsKmh: weather.hourly.windgusts_10m?.[i] ?? null,
        windDir: weather.hourly.winddirection_10m[i] ?? 0,
        cloudCover: weather.hourly.cloudcover?.[i] ?? null,
        code,
        isDay: weather.hourly.is_day[i] === 1,
        visibilityM: vis,
        isFog,
        fogLevel: getFogLevel(vis),
        fogStrength: isFog ? getFogStrength(vis) : 0,
      });
    }
    return list;
  }, [weather, currentIdx]);

  // Day jump tabs matching PWA LandscapeChart
  const dayTabs = useMemo(() => {
    const tabs: { dayKey: string; label: string; offset: number }[] = [];
    hours.forEach(h => {
      if (h.dayLabel) {
        tabs.push({ dayKey: h.dayKey, label: h.dayLabel, offset: h.offset });
      }
    });
    return tabs;
  }, [hours]);

  const initialSelectedOffset = useMemo(() => {
    if (!initialHourIso) return 0;
    const found = hours.findIndex(h => h.timeIso === initialHourIso);
    return found >= 0 ? found : 0;
  }, [hours, initialHourIso]);

  const [selectedOffset, setSelectedOffset] = useState(initialSelectedOffset);
  const [scrolledPastNow, setScrolledPastNow] = useState(false);

  const selected = hours[selectedOffset] ?? hours[0];
  const totalWidth = Math.max(400, hours.length * COL_WIDTH + 24);

  const jumpToOffset = (offset: number) => {
    setSelectedOffset(offset);
    scrollRef.current?.scrollTo({ x: Math.max(0, offset * COL_WIDTH - 24), animated: true });
  };

  const chartSvg = useMemo(() => {
    if (hours.length < 2) return '';
    const allT: number[] = [];
    hours.forEach(h => {
      if (h.temp !== null) allT.push(h.temp);
      if (h.feelsLike !== null) allT.push(h.feelsLike);
    });
    const minT = allT.length ? Math.min(...allT) : 0;
    const maxT = allT.length ? Math.max(...allT) : 15;
    const span = Math.max(4, maxT - minT);
    const lo = minT - span * 0.14;
    const hi = maxT + span * 0.14;
    const mapY = (t: number) => 136 - ((t - lo) / (hi - lo)) * 78;

    const xs = hours.map((_, i) => 12 + i * COL_WIDTH + COL_WIDTH / 2);
    const tempPts = hours.flatMap((h, i) => (h.temp !== null ? [{ x: xs[i], y: mapY(h.temp), val: h.temp }] : []));
    const feelsPts = hours.flatMap((h, i) => (h.feelsLike !== null ? [{ x: xs[i], y: mapY(h.feelsLike), val: h.feelsLike }] : []));

    const tempPath = getSvgSpline(tempPts);
    const feelsPath = getSvgSpline(feelsPts);
    const areaPath =
      tempPts.length >= 2
        ? `${tempPath} L ${tempPts[tempPts.length - 1].x.toFixed(1)} 150 L ${tempPts[0].x.toFixed(1)} 150 Z`
        : '';

    const maxRain = Math.max(1.5, ...hours.map(h => h.precipMm));

    let zeroLine = '';
    if (lo < 0 && hi > 0) {
      const y0 = mapY(0);
      zeroLine = `<line x1="0" y1="${y0.toFixed(1)}" x2="${totalWidth}" y2="${y0.toFixed(1)}" stroke="rgba(165,180,252,0.4)" stroke-width="1" stroke-dasharray="4 4" />`;
    }

    const columns = hours
      .map((h, i) => {
        const x = xs[i];
        const isSel = i === selectedOffset;
        let out = '';

        if (isSel) {
          out += `<rect x="${(x - COL_WIDTH / 2 + 2).toFixed(1)}" y="18" width="${COL_WIDTH - 4}" height="214" rx="8" fill="rgba(56,189,248,0.16)" stroke="rgba(125,211,252,0.45)" stroke-width="1" />`;
        }

        if (h.dayLabel) {
          out += `<line x1="${(x - COL_WIDTH / 2).toFixed(1)}" y1="4" x2="${(x - COL_WIDTH / 2).toFixed(1)}" y2="236" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-dasharray="3 3" />
            <text x="${(x - COL_WIDTH / 2 + 5).toFixed(1)}" y="13" fill="#fde047" font-family="sans-serif" font-size="9.5" font-weight="800">${escapeXml(h.dayLabel.toUpperCase())}</text>`;
        }

        // Weather icon per hour at y=28
        const { iconType } = getWeatherInfo(h.code, h.isDay);
        out += buildTimelineIcon(iconType, x, 29, h.fogLevel);

        // Fog density column (bottom baseline y=184, rising with log visibility strength)
        if (h.isFog) {
          const fh = Math.max(12, Math.round(h.fogStrength * 44));
          const fy = 184 - fh;
          out += `<rect x="${(x - 16).toFixed(1)}" y="${fy}" width="32" height="${fh}" rx="4" fill="url(#fogLC)" />
            <line x1="${(x - 16).toFixed(1)}" y1="${fy}" x2="${(x + 16).toFixed(1)}" y2="${fy}" stroke="#f8fafc" stroke-width="1.5" />
            <text x="${x.toFixed(1)}" y="${fy - 3}" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="7.5" font-weight="700">Mgła</text>`;
        }

        // Precipitation bar
        if (h.precipMm >= 0.1) {
          const rh = Math.max(6, Math.round((h.precipMm / maxRain) * 32));
          const ry = 184 - rh;
          out += `<rect x="${(x - 11).toFixed(1)}" y="${ry}" width="22" height="${rh}" rx="3" fill="url(#rainLC)" />
            <text x="${x.toFixed(1)}" y="${ry - 3}" text-anchor="middle" fill="#bae6fd" font-family="sans-serif" font-size="8" font-weight="700">${escapeXml(formatMm(h.precipMm))}</text>`;
        } else if ((h.precipProb ?? 0) >= 25) {
          out += `<text x="${x.toFixed(1)}" y="180" text-anchor="middle" fill="rgba(125,211,252,0.75)" font-family="sans-serif" font-size="8">${Math.round(h.precipProb!)}%</text>`;
        }

        // Temperature number above curve
        if (h.temp !== null) {
          const ty = mapY(h.temp);
          out += `<circle cx="${x.toFixed(1)}" cy="${ty.toFixed(1)}" r="${isSel ? 3.6 : 2.3}" fill="${isSel ? '#ffffff' : getSmoothTempColor(h.temp)}" />
            <text x="${x.toFixed(1)}" y="${(ty - 7).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="10.5" font-weight="800">${Math.round(h.temp)}°</text>`;
        }

        // Wind speed + direction arrow + yellow gusts row
        const wCol = getSmoothWindColor(h.windKmh);
        const arrow = degreesToArrow(h.windDir);
        out += `<text x="${x.toFixed(1)}" y="200" text-anchor="middle" fill="${wCol}" font-family="sans-serif" font-size="9" font-weight="800">${Math.round(h.windKmh)}${arrow}</text>`;
        if (h.gustsKmh !== null && h.gustsKmh > h.windKmh + 5) {
          out += `<text x="${x.toFixed(1)}" y="211" text-anchor="middle" fill="#fde047" font-family="sans-serif" font-size="8" font-weight="700">${Math.round(h.gustsKmh)}</text>`;
        }

        // Hour axis
        out += `<text x="${x.toFixed(1)}" y="230" text-anchor="middle" fill="${i === 0 || isSel ? '#ffffff' : '#a1a1aa'}" font-family="sans-serif" font-size="10" font-weight="${i === 0 || isSel ? '800' : '600'}">${h.hourLabel}:00</text>`;
        return out;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${CHART_HEIGHT}" viewBox="0 0 ${totalWidth} ${CHART_HEIGHT}">
      <defs>
        <linearGradient id="tempAreaLC" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="rainLC" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.9" />
          <stop offset="100%" stop-color="#0284c7" stop-opacity="0.3" />
        </linearGradient>
        <linearGradient id="fogLC" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.48" />
          <stop offset="100%" stop-color="#e2e8f0" stop-opacity="0.06" />
        </linearGradient>
      </defs>
      ${zeroLine}
      ${areaPath ? `<path d="${areaPath}" fill="url(#tempAreaLC)" />` : ''}
      ${feelsPath ? `<path d="${feelsPath}" fill="none" stroke="rgba(224,242,254,0.84)" stroke-width="1.8" stroke-dasharray="5 3.5" stroke-linecap="round" />` : ''}
      ${tempPath ? `<path d="${tempPath}" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round" />` : ''}
      ${columns}
    </svg>`;
  }, [hours, selectedOffset, totalWidth]);

  const selectedInfo = selected ? getWeatherInfo(selected.code, selected.isDay) : null;
  const selectedDir = selected ? getWindDirectionDetails(selected.windDir) : null;

  return (
    <SafeAreaView style={styles.root}>
      {/* Compact Inspector HUD + Day Selector Pills */}
      <View style={styles.hud}>
        <View style={styles.hudLeft}>
          <View style={styles.hudTopLine}>
            <Text style={styles.city}>{location.name}</Text>
            <View style={styles.dayTabs}>
              {dayTabs.map(tab => {
                const active = selected?.dayKey === tab.dayKey;
                return (
                  <Pressable
                    key={tab.dayKey}
                    onPress={() => jumpToOffset(tab.offset)}
                    style={[styles.dayPill, active && styles.dayPillActive]}
                  >
                    <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {selected ? (
            <Text style={styles.hudStats} numberOfLines={1}>
              {formatTime(selected.timeIso)} · {formatTemp(selected.temp)} (odcz. {formatTemp(selected.feelsLike)}) ·{' '}
              {selectedInfo?.label}
              {selected.isFog ? ` (${getFogLabel(selected.visibilityM)}, ${formatVisibilityKm(selected.visibilityM)})` : ''}
              {' · '}Wiatr {Math.round(selected.windKmh)}
              {selected.gustsKmh ? `/${Math.round(selected.gustsKmh)}` : ''} km/h {selectedDir?.code}
              {selected.precipMm >= 0.1 ? ` · ${formatMm(selected.precipMm)} mm` : ''}
              {selected.cloudCover != null ? ` · Chmury ${Math.round(selected.cloudCover)}%` : ''}
            </Text>
          ) : null}
        </View>

        <View style={styles.hudActions}>
          {scrolledPastNow ? (
            <Pressable onPress={() => jumpToOffset(0)} style={styles.nowBtn}>
              <Text style={styles.nowBtnText}>Wróć do teraz</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕ Zamknij</Text>
          </Pressable>
        </View>
      </View>

      {/* Scrollable 72h Chart */}
      <View style={styles.chartWrap}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={e => {
            setScrolledPastNow(e.nativeEvent.contentOffset.x > 80);
          }}
        >
          <View style={{ width: totalWidth, height: CHART_HEIGHT, position: 'relative' }}>
            {chartSvg ? <UniversalSvg xml={chartSvg} width={totalWidth} height={CHART_HEIGHT} /> : null}
            <View style={styles.touchLayer}>
              {hours.map((h, i) => (
                <Pressable
                  key={h.timeIso}
                  onPress={() => setSelectedOffset(i)}
                  style={{ width: COL_WIDTH, height: CHART_HEIGHT }}
                  accessibilityLabel={`Godzina ${h.hourLabel}:00`}
                />
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Compact Legend */}
      <View style={styles.footer}>
        <Text style={styles.legendText}>
          ━ Temp. (°C)   ╌ Odczuwalna (°C)   ■ Opad (mm)   ■ Mgła (gęstość)   ■ Wiatr + kierunek / żółte: porywy (km/h)
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#070b14',
    paddingHorizontal: 12,
    paddingVertical: 6,
    justifyContent: 'space-between',
  },
  hud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.14)',
  },
  hudLeft: {
    flex: 1,
    gap: 3,
  },
  hudTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  city: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
  },
  dayTabs: {
    flexDirection: 'row',
    gap: 4,
  },
  dayPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  dayPillActive: {
    backgroundColor: 'rgba(59,130,246,0.28)',
    borderColor: 'rgba(96,165,250,0.55)',
  },
  dayPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#a1a1aa',
  },
  dayPillTextActive: {
    color: '#ffffff',
  },
  hudStats: {
    fontSize: 11,
    fontWeight: '600',
    color: '#bae6fd',
    fontVariant: ['tabular-nums'],
  },
  hudActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nowBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(56,189,248,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.4)',
  },
  nowBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#bae6fd',
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  closeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  chartWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  touchLayer: {
    position: 'absolute',
    top: 0,
    left: 12,
    bottom: 0,
    flexDirection: 'row',
  },
  footer: {
    paddingTop: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  legendText: {
    fontSize: 10,
    color: '#cbd5e1',
  },
});
