import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, useWindowDimensions, LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { UniversalSvg } from '../components/UniversalSvg';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import type { SavedLocation, WeatherResult } from '../lib/types';
import {
  computeHourlySunPercent,
  escapeXml,
  forecastWallTime,
  formatMm,
  formatPrecipitationProbability,
  formatTemp,
  formatTime,
  formatVisibilityKm,
  getCloudCoverInfo,
  getColderShadowShade,
  getCurrentHourIndex,
  getDailyIndexForDate,
  getDateKeyFromHour,
  getDayLabel,
  getFogLabel,
  getFogLevel,
  getFogStrength,
  getGappedChartPaths,
  getSmoothTempColor,
  getSmoothWindColor,
  getSunArcProgress,
  getSvgSpline,
  getTightSunSpline,
  getWarmerShadowShade,
} from '../lib/utils';
import { getWeatherInfo } from '../lib/weather-codes';

interface LandscapeChartScreenProps {
  location: SavedLocation;
  weather: WeatherResult;
  initialHourIso?: string;
  rotationDeg?: 90 | -90;
  /** False while the chart is pre-rendered off screen, waiting for a tilt. */
  active?: boolean;
  onClose: () => void;
}

const COL_WIDTH = 34;
const TIMELINE_H = 38;
const PANEL_GAP = 6;
const PAD_LEFT = 14;

function getShortDayTitle(dayKey: string, todayKey: string): string {
  const base = getDayLabel(dayKey, todayKey).replace(/\.$/, '');
  return `${base}, ${dayKey.slice(8, 10)}.${dayKey.slice(5, 7)}`;
}

export function LandscapeChartScreen({
  location,
  weather,
  initialHourIso,
  rotationDeg = 90,
  active = true,
  onClose,
}: LandscapeChartScreenProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const { width: windowW, height: windowH } = useWindowDimensions();
  // When the system keeps portrait orientation (auto-rotate off, web preview or
  // a refused landscape lock), rotate the landscape chart by 90° like the PWA.
  const rotateForPortrait = windowW < windowH;
  const currentIdx = useMemo(
    () => getCurrentHourIndex(weather.hourly.time, weather.timezone),
    [weather.hourly.time, weather.timezone],
  );

  // Android system Back closes the full-screen chart instead of leaving the app.
  useEffect(() => {
    if (Platform.OS !== 'android' || !active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, active]);

  // Build up to 7 full days starting at today's 00:00 (1:1 with PWA LandscapeChart)
  const hours = useMemo(() => {
    const safeCurIdx = Math.max(0, currentIdx);
    const todayKey = getDateKeyFromHour(weather.hourly.time[safeCurIdx]);
    const dayStart = weather.hourly.time.findIndex(t => t.startsWith(todayKey));
    const start = dayStart >= 0 ? dayStart : safeCurIdx;
    const end = Math.min(start + 168, weather.hourly.time.length);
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
      const isDay = weather.hourly.is_day[i] === 1;
      const isSnow = (code >= 71 && code <= 77) || (code >= 85 && code <= 86);
      const rawPrecip = weather.hourly.precipitation[i];
      const cloudCover = weather.hourly.cloudcover?.[i] ?? null;
      const sunPercent = computeHourlySunPercent(
        isDay,
        cloudCover,
        weather.hourly.cloud_cover_low?.[i],
        weather.hourly.cloud_cover_mid?.[i],
        weather.hourly.cloud_cover_high?.[i],
      );
      const hourInt = parseInt(iso.slice(11, 13), 10) || 0;
      list.push({
        idx: i,
        offset: i - start,
        timeIso: iso,
        dayKey,
        dayLabel: isNewDay ? getShortDayTitle(dayKey, todayKey) : '',
        hourInt,
        hourNum: iso.slice(11, 13),
        temp: weather.hourly.temperature_2m[i] ?? null,
        feelsLike: weather.hourly.apparent_temperature[i] ?? null,
        precipMm: rawPrecip ?? 0,
        hasPrecipAmount: rawPrecip != null,
        precipProb: weather.hourly.precipitation_probability?.[i] ?? null,
        windKmh: weather.hourly.windspeed_10m[i] ?? 0,
        gustsKmh: weather.hourly.windgusts_10m?.[i] ?? null,
        windDir: weather.hourly.winddirection_10m[i] ?? 0,
        cloudCover,
        sunPercent,
        humidity: weather.hourly.relativehumidity_2m?.[i] ?? 0,
        pressure: weather.hourly.surface_pressure?.[i] ?? null,
        uvIndex: weather.hourly.uv_index?.[i] ?? 0,
        code,
        isDay,
        isSnow,
        visibilityM: vis,
        isFog,
        fogLevel: getFogLevel(vis),
        fogStrength: isFog ? getFogStrength(vis) : 0,
        isCurrent: i === currentIdx,
      });
    }
    return list;
  }, [weather, currentIdx]);

  const nowOffset = useMemo(() => {
    const idx = hours.findIndex(h => h.isCurrent);
    return idx >= 0 ? idx : 0;
  }, [hours]);

  const dayTabs = useMemo(() => {
    const tabs: { dayKey: string; label: string; offset: number; count: number; minOffset: number; maxOffset: number }[] = [];
    hours.forEach(h => {
      if (h.dayLabel) {
        tabs.push({ dayKey: h.dayKey, label: h.dayLabel, offset: h.offset, count: 0, minOffset: h.offset, maxOffset: h.offset });
      }
    });
    tabs.forEach((tab, ti) => {
      const nextOffset = tabs[ti + 1]?.offset ?? hours.length;
      tab.count = nextOffset - tab.offset;
      let minV = Infinity;
      let maxV = -Infinity;
      for (let k = tab.offset; k < nextOffset; k++) {
        const t = hours[k].temp;
        if (t === null) continue;
        if (t < minV) {
          minV = t;
          tab.minOffset = k;
        }
        if (t > maxV) {
          maxV = t;
          tab.maxOffset = k;
        }
      }
    });
    return tabs;
  }, [hours]);

  const initialSelectedOffset = useMemo(() => {
    if (!initialHourIso) return null;
    const found = hours.findIndex(h => h.timeIso === initialHourIso);
    return found >= 0 ? found : null;
  }, [hours, initialHourIso]);

  const [selectedOffset, setSelectedOffset] = useState<number | null>(initialSelectedOffset);
  const [dayMenuOpen, setDayMenuOpen] = useState(false);
  const [scrollX, setScrollX] = useState(0);
  const [viewportW, setViewportW] = useState(800);
  const [chartH, setChartH] = useState(340);

  // Auto-scroll so "Teraz" (or the tapped hour) sits near the middle-left, showing morning + evening
  // The chart stays mounted (hidden) so opening it on tilt is instant; every
  // activation re-applies the selected hour and scroll position.
  const didInitialScroll = useRef(false);
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    if (active) {
      setSelectedOffset(initialSelectedOffset);
      setDayMenuOpen(false);
    }
  }
  useEffect(() => {
    if (!active) didInitialScroll.current = false;
  }, [active]);
  useEffect(() => {
    if (!active || didInitialScroll.current || !hours.length || viewportW < 200) return;
    const anchor = initialSelectedOffset ?? nowOffset;
    const targetX = Math.max(0, PAD_LEFT + anchor * COL_WIDTH - viewportW * 0.44);
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ x: targetX, y: 0, animated: false });
      didInitialScroll.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, [active, hours.length, initialSelectedOffset, nowOffset, viewportW]);

  const timelineH = TIMELINE_H;
  const usableH = Math.max(210, chartH - timelineH - PANEL_GAP);
  const panel1H = Math.round(usableH * 0.50);
  const panel2H = usableH - panel1H;
  const P1_Y = timelineH;
  const P2_Y = timelineH + panel1H + PANEL_GAP;
  const CHART_H = timelineH + panel1H + PANEL_GAP + panel2H;
  const totalWidth = Math.max(viewportW, PAD_LEFT * 2 + hours.length * COL_WIDTH);

  const selected = selectedOffset !== null ? hours[selectedOffset] ?? null : null;

  const jumpToOffset = (offset: number, select = false) => {
    if (select) setSelectedOffset(offset);
    setDayMenuOpen(false);
    const targetX = Math.max(0, PAD_LEFT + offset * COL_WIDTH - 24);
    scrollRef.current?.scrollTo({ x: targetX, y: 0, animated: true });
  };

  // Exact clock X-positions of sunrise and sunset
  const sunEvents = useMemo(() => {
    const events: { x: number; type: 'sunrise' | 'sunset'; timeLabel: string; dayKey: string }[] = [];
    if (!hours.length) return events;
    const firstDay = hours[0].dayKey;
    const lastDay = hours[hours.length - 1].dayKey;
    const add = (iso: string | undefined, type: 'sunrise' | 'sunset') => {
      if (!iso) return;
      const key = iso.slice(0, 10);
      if (key < firstDay || key > lastDay) return;
      const hour = iso.slice(11, 13);
      const minute = parseInt(iso.slice(14, 16) || '0', 10) || 0;
      const offset = hours.findIndex(h => h.dayKey === key && h.hourNum === hour);
      if (offset < 0) return;
      events.push({
        x: PAD_LEFT + offset * COL_WIDTH + COL_WIDTH / 2 + (minute / 60) * COL_WIDTH,
        type,
        timeLabel: iso.slice(11, 16),
        dayKey: key,
      });
    };
    weather.daily.sunrise?.forEach(iso => add(iso, 'sunrise'));
    weather.daily.sunset?.forEach(iso => add(iso, 'sunset'));
    events.sort((a, b) => a.x - b.x);
    return events;
  }, [hours, weather.daily.sunrise, weather.daily.sunset]);

  // Pair sunrise/sunset per day for daylight highlight bands
  const daylightBands = useMemo(() => {
    const bands: { x1: number; x2: number }[] = [];
    const byDay = new Map<string, { rise?: number; set?: number }>();
    sunEvents.forEach(ev => {
      const cur = byDay.get(ev.dayKey) ?? {};
      if (ev.type === 'sunrise') cur.rise = ev.x;
      else cur.set = ev.x;
      byDay.set(ev.dayKey, cur);
    });
    byDay.forEach(({ rise, set }) => {
      if (rise !== undefined && set !== undefined && set > rise) {
        bands.push({ x1: rise, x2: set });
      }
    });
    return bands;
  }, [sunEvents]);

  const chartModel = useMemo(() => {
    if (hours.length < 2) {
      return {
        svg: '',
        xs: [] as number[],
        tempYs: [] as (number | null)[],
        sunYs: [] as (number | null)[],
        windYs: [] as number[],
      };
    }

    const allT: number[] = [];
    hours.forEach(h => {
      if (h.temp !== null) allT.push(h.temp);
      if (h.feelsLike !== null) allT.push(h.feelsLike);
    });
    const minT = allT.length ? Math.min(...allT) : 0;
    const maxT = allT.length ? Math.max(...allT) : 15;
    const span = Math.max(5, maxT - minT);
    const lo = minT - span * 0.28;
    const hi = maxT + span * 0.34;

    const xs = hours.map((_, i) => PAD_LEFT + i * COL_WIDTH + COL_WIDTH / 2);

    // Panel 1 coordinates (Temperature + Apparent Temp + Precip)
    const tempTop = P1_Y + 34;
    const tempBottom = P1_Y + panel1H - 36;
    const tempY = (t: number) => tempBottom - ((t - lo) / (hi - lo)) * (tempBottom - tempTop);
    const rainBase = P1_Y + panel1H - 4;
    const maxRain = Math.max(1.5, ...hours.map(h => h.precipMm));

    // Panel 2 coordinates (Icons + Clouds + Solar Dome + Fog Columns + Wind + Gust Cones + Arrows)
    const iconRowH = 38;
    const cloudTop = P2_Y + iconRowH;
    const sunPeakY = P2_Y + iconRowH + 2;
    const sunBaseY = P2_Y + panel2H - 18;
    const getSunY = (s: number) =>
      sunBaseY - (Math.max(0, Math.min(100, s)) / 100) * Math.max(24, sunBaseY - sunPeakY);
    const windTop = P2_Y + iconRowH + 14;
    const windBottom = P2_Y + panel2H - 22;
    const maxWindScale = Math.max(38, ...hours.map(h => Math.max(h.windKmh, h.gustsKmh ?? 0) * 1.15));
    const windY = (w: number) => windBottom - Math.min(1, Math.max(0, w / maxWindScale)) * (windBottom - windTop);
    const cloudY = (c: number) => cloudTop + ((100 - Math.min(100, Math.max(0, c))) / 100) * 18;

    const tempYs = hours.map(h => (h.temp !== null ? tempY(h.temp) : null));
    const sunYs = hours.map(h => (h.isDay && h.sunPercent > 0 ? getSunY(h.sunPercent) : null));
    const windYs = hours.map(h => windY(h.windKmh));

    const dayMinSet = new Set(dayTabs.map(t => t.minOffset));
    const dayMaxSet = new Set(dayTabs.map(t => t.maxOffset));

    let defs = `
      <linearGradient id="daySky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.22" />
        <stop offset="55%" stop-color="#0284c7" stop-opacity="0.09" />
        <stop offset="100%" stop-color="#030712" stop-opacity="0.02" />
      </linearGradient>
      <linearGradient id="tempArea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.24" />
        <stop offset="65%" stop-color="#1d4ed8" stop-opacity="0.08" />
        <stop offset="100%" stop-color="#030712" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="rainGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.85" />
        <stop offset="100%" stop-color="#1d4ed8" stop-opacity="0.25" />
      </linearGradient>
      <linearGradient id="snowGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.90" />
        <stop offset="100%" stop-color="#7dd3fc" stop-opacity="0.32" />
      </linearGradient>
      <linearGradient id="sunAreaGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${sunPeakY.toFixed(1)}" x2="0" y2="${sunBaseY.toFixed(1)}">
        <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.85" />
        <stop offset="15%" stop-color="#fef08a" stop-opacity="0.76" />
        <stop offset="35%" stop-color="#fbbf24" stop-opacity="0.58" />
        <stop offset="60%" stop-color="#f59e0b" stop-opacity="0.40" />
        <stop offset="82%" stop-color="#f97316" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#ea580c" stop-opacity="0.05" />
      </linearGradient>
      <linearGradient id="sunLineGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${sunPeakY.toFixed(1)}" x2="0" y2="${sunBaseY.toFixed(1)}">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
        <stop offset="20%" stop-color="#fef08a" stop-opacity="1" />
        <stop offset="50%" stop-color="#fde047" stop-opacity="0.95" />
        <stop offset="78%" stop-color="#fbbf24" stop-opacity="0.88" />
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.78" />
      </linearGradient>
      <linearGradient id="cloudVeil" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.26" />
        <stop offset="55%" stop-color="#64748b" stop-opacity="0.08" />
        <stop offset="100%" stop-color="#030712" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="fogColGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.32" />
        <stop offset="60%" stop-color="#94a3b8" stop-opacity="0.20" />
        <stop offset="100%" stop-color="#cbd5e1" stop-opacity="0.40" />
      </linearGradient>
    `;

    // Horizontal gradient stops for temperature & wind curves
    const tempStops = hours
      .map((h, i) => {
        const pct = ((xs[i] / totalWidth) * 100).toFixed(2);
        return `<stop offset="${pct}%" stop-color="${getSmoothTempColor(h.temp ?? 5)}" />`;
      })
      .join('');
    const windStops = hours
      .map((h, i) => {
        const pct = ((xs[i] / totalWidth) * 100).toFixed(2);
        return `<stop offset="${pct}%" stop-color="${getSmoothWindColor(h.windKmh)}" />`;
      })
      .join('');
    defs += `<linearGradient id="tempLine" x1="0%" y1="0%" x2="100%" y2="0%">${tempStops}</linearGradient>`;
    defs += `<linearGradient id="windLine" x1="0%" y1="0%" x2="100%" y2="0%">${windStops}</linearGradient>`;

    let body = '';

    // 1. Base panel frames
    body += `<rect x="0" y="0" width="${totalWidth}" height="${timelineH}" fill="#050914" />`;
    body += `<rect x="0" y="${P1_Y}" width="${totalWidth}" height="${panel1H}" rx="10" fill="#060c1b" stroke="rgba(255,255,255,0.10)" stroke-width="1" />`;
    body += `<rect x="0" y="${P2_Y}" width="${totalWidth}" height="${panel2H}" rx="10" fill="#060c1b" stroke="rgba(255,255,255,0.10)" stroke-width="1" />`;
    body += `<line x1="0" y1="${timelineH - 1}" x2="${totalWidth}" y2="${timelineH - 1}" stroke="rgba(255,255,255,0.10)" stroke-width="1" />`;

    // 2. Daylight bands (in both panels + golden highlight in timeline)
    daylightBands.forEach(({ x1, x2 }) => {
      const bw = x2 - x1;
      body += `<rect x="${x1.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${timelineH}" fill="rgba(251,191,36,0.06)" />`;
      body += `<line x1="${x1.toFixed(1)}" y1="${timelineH - 1}" x2="${x2.toFixed(1)}" y2="${timelineH - 1}" stroke="#f59e0b" stroke-opacity="0.7" stroke-width="1.5" />`;
      body += `<rect x="${x1.toFixed(1)}" y="${P1_Y + 1}" width="${bw.toFixed(1)}" height="${panel1H - 2}" fill="url(#daySky)" />`;
      body += `<rect x="${x1.toFixed(1)}" y="${P2_Y + 1}" width="${bw.toFixed(1)}" height="${panel2H - 2}" fill="url(#daySky)" fill-opacity="0.65" />`;
      body += `<line x1="${x1.toFixed(1)}" y1="${P2_Y + panel2H - 16}" x2="${x2.toFixed(1)}" y2="${P2_Y + panel2H - 16}" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="1.2" />`;
    });

    // 3. Subtle vertical hour gridlines & day boundary markers
    hours.forEach((h, i) => {
      const x = xs[i];
      if (h.hourInt === 0 && i > 0) {
        const bx = x - COL_WIDTH / 2;
        body += `<line x1="${bx.toFixed(1)}" y1="0" x2="${bx.toFixed(1)}" y2="${CHART_H}" stroke="rgba(255,255,255,0.14)" stroke-width="1" stroke-dasharray="3 3" />`;
      } else if (h.hourInt % 2 === 0) {
        body += `<line x1="${x.toFixed(1)}" y1="${P1_Y}" x2="${x.toFixed(1)}" y2="${P1_Y + panel1H}" stroke="rgba(255,255,255,0.04)" stroke-width="1" />`;
        body += `<line x1="${x.toFixed(1)}" y1="${P2_Y}" x2="${x.toFixed(1)}" y2="${P2_Y + panel2H}" stroke="rgba(255,255,255,0.04)" stroke-width="1" />`;
      }
    });

    // 4. Day headers in top row of timeline
    dayTabs.forEach(tab => {
      const x0 = PAD_LEFT + tab.offset * COL_WIDTH;
      body += `<text x="${(x0 + 4).toFixed(1)}" y="13.5" fill="#fde68a" font-family="sans-serif" font-size="11" font-weight="800">${escapeXml(tab.label)} ⌄</text>`;
    });

    // 5. Hour labels in bottom row of timeline (every 2h + Teraz pill)
    hours.forEach((h, i) => {
      const x = xs[i];
      if (h.isCurrent) {
        body += `<rect x="${(x - 19).toFixed(1)}" y="19" width="38" height="16" rx="5" fill="rgba(37,99,235,0.58)" stroke="#60a5fa" stroke-width="1" />`;
        body += `<text x="${x.toFixed(1)}" y="30" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="9.5" font-weight="800">Teraz</text>`;
      } else if (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1) {
        const fill = h.isDay ? '#fef3c7' : '#cbd5e1';
        body += `<text x="${x.toFixed(1)}" y="30.5" text-anchor="middle" fill="${fill}" font-family="monospace" font-size="10.5" font-weight="${h.isDay ? '700' : '500'}">${h.hourNum}</text>`;
      }
    });

    // 6. Vertical sunrise/sunset dashed lines + glowing amber pills
    sunEvents.forEach(ev => {
      const col = ev.type === 'sunrise' ? '#f59e0b' : '#fb923c';
      body += `<line x1="${ev.x.toFixed(1)}" y1="0" x2="${ev.x.toFixed(1)}" y2="${CHART_H}" stroke="${col}" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="3 3" />`;
      const pillW = 48;
      const pillX = Math.max(4, Math.min(totalWidth - pillW - 4, ev.x - pillW / 2));
      const pillY = P1_Y + 5;
      body += `<rect x="${pillX.toFixed(1)}" y="${pillY}" width="${pillW}" height="15" rx="7.5" fill="rgba(120,53,15,0.82)" stroke="${col}" stroke-width="1" />`;
      body += `<text x="${(pillX + pillW / 2).toFixed(1)}" y="${pillY + 10.5}" text-anchor="middle" fill="#fef3c7" font-family="monospace" font-size="9" font-weight="800">${ev.type === 'sunrise' ? '↑' : '↓'} ${ev.timeLabel}</text>`;
    });

    // 7. Vertical cyan "Teraz" line across both panels
    if (hours[nowOffset]) {
      const nx = xs[nowOffset];
      body += `<line x1="${nx.toFixed(1)}" y1="${timelineH}" x2="${nx.toFixed(1)}" y2="${CHART_H}" stroke="#22d3ee" stroke-opacity="0.72" stroke-width="1.3" stroke-dasharray="3 3" />`;
    }

    // 8. 0°C Reference Line (if 0°C is inside or near chart bounds)
    if (lo <= 0 && hi >= 0) {
      const y0 = tempY(0);
      body += `<line x1="0" y1="${y0.toFixed(1)}" x2="${totalWidth}" y2="${y0.toFixed(1)}" stroke="rgba(148,163,184,0.38)" stroke-width="1" stroke-dasharray="3 4" />`;
      body += `<rect x="8" y="${(y0 - 7).toFixed(1)}" width="22" height="14" rx="4" fill="#0f172a" stroke="rgba(148,163,184,0.45)" stroke-width="0.9" />`;
      body += `<text x="19" y="${(y0 + 3).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-family="monospace" font-size="8.5" font-weight="700">0°</text>`;
    }

    // 9. Panel 1: Precipitation bars (rain vs snow) + probability capsules + missing mark
    hours.forEach((h, i) => {
      const x = xs[i];
      if (!h.hasPrecipAmount) {
        body += `<text x="${x.toFixed(1)}" y="${rainBase - 4}" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="9">—</text>`;
      } else if (h.precipMm >= 0.1) {
        const rh = Math.max(8, Math.round((h.precipMm / maxRain) * 32));
        const ry = rainBase - rh;
        const fillUrl = h.isSnow ? 'url(#snowGrad)' : 'url(#rainGrad)';
        const strokeCol = h.isSnow ? 'rgba(191,219,254,0.85)' : 'rgba(56,189,248,0.65)';
        body += `<rect x="${(x - 10).toFixed(1)}" y="${ry}" width="20" height="${rh}" rx="5" fill="${fillUrl}" stroke="${strokeCol}" stroke-width="0.9" />`;
        body += `<text x="${x.toFixed(1)}" y="${ry - 3}" text-anchor="middle" fill="${h.isSnow ? '#e0f2fe' : '#7dd3fc'}" font-family="sans-serif" font-size="8.5" font-weight="800">${escapeXml(formatMm(h.precipMm))}</text>`;
      } else if ((h.precipProb ?? 0) >= 25) {
        const ph = Math.max(10, Math.round(((h.precipProb ?? 0) / 100) * 24));
        const py = rainBase - ph;
        body += `<rect x="${(x - 10).toFixed(1)}" y="${py}" width="20" height="${ph}" rx="5" fill="rgba(56,189,248,0.13)" stroke="rgba(56,189,248,0.32)" stroke-width="0.9" stroke-dasharray="2 2" />`;
        if (i === 0 || (hours[i - 1]?.precipProb ?? 0) < 25 || (h.precipProb ?? 0) > (hours[i - 1]?.precipProb ?? 0)) {
          body += `<text x="${x.toFixed(1)}" y="${py - 3}" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="8.5" font-weight="700">${Math.round(h.precipProb!)}%</text>`;
        }
      }
    });

    // 10. Panel 1: Temperature Area, Apparent-Temp Difference Shading, Dashed Curve & Thermal Temperature Curve
    const allTempCoords = hours.map((h, i) => ({ x: xs[i], y: tempY(h.temp ?? 0) }));
    const allFeelsCoords = hours.map((h, i) => ({ x: xs[i], y: tempY(h.feelsLike ?? 0) }));
    const tempPaths = getGappedChartPaths(allTempCoords, i => hours[i].temp !== null, getSvgSpline);
    const feelsPaths = getGappedChartPaths(allFeelsCoords, i => hours[i].feelsLike !== null, getSvgSpline);

    if (tempPaths.line) {
      body += `<path d="${tempPaths.area(rainBase)}" fill="url(#tempArea)" />`;
    }

    // Dynamic apparent-vs-actual temperature difference band (warm amber/red vs cold blue)
    for (let i = 0; i < hours.length - 1; i++) {
      const a = hours[i];
      const b = hours[i + 1];
      if (a.temp === null || a.feelsLike === null || b.temp === null || b.feelsLike === null) continue;
      const avgDiff = Math.round(((a.feelsLike - a.temp) + (b.feelsLike - b.temp)) / 2);
      if (avgDiff === 0) continue;
      const shade = avgDiff > 0 ? getWarmerShadowShade(avgDiff) : getColderShadowShade(-avgDiff);
      if (shade.opacity <= 0) continue;
      const p1 = `${xs[i].toFixed(1)},${tempY(a.temp).toFixed(1)}`;
      const p2 = `${xs[i + 1].toFixed(1)},${tempY(b.temp).toFixed(1)}`;
      const p3 = `${xs[i + 1].toFixed(1)},${tempY(b.feelsLike).toFixed(1)}`;
      const p4 = `${xs[i].toFixed(1)},${tempY(a.feelsLike).toFixed(1)}`;
      body += `<polygon points="${p1} ${p2} ${p3} ${p4}" fill="${shade.color}" fill-opacity="${(shade.opacity * 0.65).toFixed(2)}" />`;
    }

    // Vertical drop connectors between real temp & apparent temp
    hours.forEach((h, i) => {
      if (h.temp === null || h.feelsLike === null) return;
      if (Math.abs(h.temp - h.feelsLike) < 0.8) return;
      const yt = tempY(h.temp);
      const yf = tempY(h.feelsLike);
      body += `<line x1="${xs[i].toFixed(1)}" y1="${yt.toFixed(1)}" x2="${xs[i].toFixed(1)}" y2="${yf.toFixed(1)}" stroke="rgba(148,163,184,0.35)" stroke-width="1" stroke-dasharray="2 2" />`;
    });

    if (feelsPaths.line) {
      body += `<path d="${feelsPaths.line}" fill="none" stroke="rgba(203,213,225,0.62)" stroke-width="1.4" stroke-dasharray="4 3" stroke-linecap="round" />`;
    }

    if (tempPaths.line) {
      body += `<path d="${tempPaths.line}" fill="none" stroke="url(#tempLine)" stroke-width="2.8" stroke-linecap="round" />`;
    }

    // Temperature & apparent-temp nodes + min/max callouts
    hours.forEach((h, i) => {
      const x = xs[i];
      if (h.feelsLike !== null && (h.isCurrent || (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1))) {
        const yf = tempY(h.feelsLike);
        body += `<circle cx="${x.toFixed(1)}" cy="${yf.toFixed(1)}" r="2.8" fill="#1d4ed8" stroke="#e2e8f0" stroke-width="1.2" />`;
        if (h.temp === null || Math.abs(h.temp - h.feelsLike) >= 0.8) {
          body += `<text x="${x.toFixed(1)}" y="${(yf + 12.5).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="9.5" font-weight="600">${Math.round(h.feelsLike)}°</text>`;
        }
      }
      if (h.temp === null) return;
      const yt = tempY(h.temp);
      const col = getSmoothTempColor(h.temp);
      const isDayMin = dayMinSet.has(i);
      const isDayMax = dayMaxSet.has(i) && !isDayMin;

      if (h.isCurrent) {
        body += `<circle cx="${x.toFixed(1)}" cy="${yt.toFixed(1)}" r="6.5" fill="rgba(34,211,238,0.22)" stroke="#38bdf8" stroke-width="1.8" />`;
      } else if (isDayMax) {
        body += `<circle cx="${x.toFixed(1)}" cy="${yt.toFixed(1)}" r="5.2" fill="rgba(251,146,60,0.20)" stroke="#fb923c" stroke-width="1.6" />`;
      }
      body += `<circle cx="${x.toFixed(1)}" cy="${yt.toFixed(1)}" r="${h.isCurrent ? 3.2 : 2.4}" fill="${col}" stroke="#060c1b" stroke-width="1.1" />`;

      if (isDayMin) {
        const pillW = 30;
        body += `<rect x="${(x - pillW / 2).toFixed(1)}" y="${(yt - 22).toFixed(1)}" width="${pillW}" height="14" rx="7" fill="#0284c7" stroke="#7dd3fc" stroke-width="0.9" />`;
        body += `<text x="${x.toFixed(1)}" y="${(yt - 12).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="9" font-weight="800">▼ ${Math.round(h.temp)}°</text>`;
      } else if (isDayMax) {
        const pillW = 30;
        body += `<rect x="${(x - pillW / 2).toFixed(1)}" y="${(yt - 22).toFixed(1)}" width="${pillW}" height="14" rx="7" fill="#b45309" stroke="#fcd34d" stroke-width="0.9" />`;
        body += `<text x="${x.toFixed(1)}" y="${(yt - 12).toFixed(1)}" text-anchor="middle" fill="#fef3c7" font-family="sans-serif" font-size="9" font-weight="800">▲ ${Math.round(h.temp)}°</text>`;
      } else if (h.isCurrent || (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1)) {
        body += `<text x="${x.toFixed(1)}" y="${(yt - 8).toFixed(1)}" text-anchor="middle" fill="${h.isCurrent ? '#67e8f9' : '#ffffff'}" font-family="sans-serif" font-size="10.5" font-weight="800">${Math.round(h.temp)}°</text>`;
      }
    });

    // 11. Panel 2: Cloud cover veil & dashed curve + % labels
    const cloudPts = hours.map((h, i) => ({ x: xs[i], y: cloudY(h.cloudCover ?? 0) }));
    if (cloudPts.length >= 2) {
      const cPath = getSvgSpline(cloudPts);
      const cArea = `M ${cloudPts[0].x.toFixed(1)} ${P2_Y + 2} L ${cPath.slice(1)} L ${cloudPts[cloudPts.length - 1].x.toFixed(1)} ${P2_Y + 2} Z`;
      body += `<path d="${cArea}" fill="url(#cloudVeil)" />`;
      body += `<path d="${cPath}" fill="none" stroke="rgba(203,213,225,0.45)" stroke-width="1" stroke-dasharray="2 3" />`;
    }
    hours.forEach((h, i) => {
      if (h.cloudCover === null) return;
      if (h.isFog || h.isCurrent || (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1)) {
        const fill = h.isCurrent ? '#67e8f9' : '#cbd5e1';
        body += `<text x="${xs[i].toFixed(1)}" y="${(P2_Y + 33).toFixed(1)}" text-anchor="middle" fill="${fill}" font-family="monospace" font-size="9" font-weight="${h.isCurrent || h.isFog ? '800' : '600'}">${Math.round(h.cloudCover)}%</text>`;
      }
    });

    // 11b. Panel 2: Daytime Solar Insolation Domes (Nasłonecznienie 0-100%, 1:1 with PWA)
    const sunrises = sunEvents.filter(e => e.type === 'sunrise');
    const sunsets = sunEvents.filter(e => e.type === 'sunset');
    const drawSolarDome = (srX: number, ssX: number, openLeft = false) => {
      const pts: { x: number; y: number; idx: number }[] = [];
      for (let i = 0; i < hours.length; i++) {
        const hx = xs[i];
        if (hours[i].isDay && hx > srX && hx < ssX) {
          pts.push({ x: hx, y: getSunY(hours[i].sunPercent), idx: i });
        }
      }
      if (!pts.length) return;
      const coords = [
        { x: srX, y: openLeft ? pts[0].y : sunBaseY },
        ...pts.map(p => ({ x: p.x, y: p.y })),
        { x: ssX, y: sunBaseY },
      ];
      const strokeD = getTightSunSpline(coords);
      const areaD = `${strokeD} L ${ssX.toFixed(1)} ${sunBaseY.toFixed(1)} L ${srX.toFixed(1)} ${sunBaseY.toFixed(1)} Z`;
      body += `<path d="${areaD}" fill="url(#sunAreaGrad)" fill-opacity="0.24" />`;
      body += `<path d="${strokeD}" fill="none" stroke="#fbbf24" stroke-width="3.2" stroke-opacity="0.14" stroke-linecap="round" stroke-linejoin="round" />`;
      body += `<path d="${strokeD}" fill="none" stroke="url(#sunLineGrad)" stroke-width="1.7" stroke-opacity="0.72" stroke-linecap="round" stroke-linejoin="round" />`;
    };
    if (sunEvents.length > 0 && sunEvents[0].type === 'sunset' && hours[0]?.isDay) {
      drawSolarDome(0, sunEvents[0].x, true);
    }
    sunrises.forEach(sr => {
      const ss = sunsets.find(s => s.x > sr.x && s.x - sr.x < 24 * COL_WIDTH);
      const ssX = ss ? ss.x : Math.min(totalWidth, sr.x + 14 * COL_WIDTH);
      drawSolarDome(sr.x, ssX, false);
    });

    // 12. Panel 2: Fog density columns rising from bottom (with horizontal ladder ticks + crisp white top cap)
    hours.forEach((h, i) => {
      if (!h.isFog) return;
      const x0 = xs[i] - COL_WIDTH / 2 + 1;
      const colW = COL_WIDTH - 2;
      const maxFogH = panel2H - iconRowH - 2;
      const fh = Math.max(22, Math.round(maxFogH * (0.22 + 0.78 * h.fogStrength)));
      const fy = P2_Y + panel2H - fh;
      body += `<rect x="${x0.toFixed(1)}" y="${fy.toFixed(1)}" width="${colW}" height="${fh}" fill="url(#fogColGrad)" />`;
      body += `<rect x="${x0.toFixed(1)}" y="${fy.toFixed(1)}" width="${colW}" height="2" fill="#f8fafc" fill-opacity="${(0.65 + 0.35 * h.fogStrength).toFixed(2)}" />`;
      // Graduated horizontal density lines inside fog column
      for (let tickY = fy + 10; tickY < P2_Y + panel2H - 14; tickY += 10) {
        body += `<line x1="${(x0 + 3).toFixed(1)}" y1="${tickY.toFixed(1)}" x2="${(x0 + colW - 3).toFixed(1)}" y2="${tickY.toFixed(1)}" stroke="rgba(248,250,252,0.16)" stroke-width="0.9" />`;
      }
    });

    // 13. Panel 2: Tapered Vertical Gust Cones (matching PWA gust beams + flat colored top cap)
    hours.forEach((h, i) => {
      if (h.gustsKmh === null || h.gustsKmh <= h.windKmh + 2) return;
      const x = xs[i];
      const yWind = windY(h.windKmh);
      const yGust = windY(h.gustsKmh);
      const gustCol = getSmoothWindColor(h.gustsKmh);
      // Tapered cone from gust top (wider) down to wind curve (narrow)
      const poly = `${(x - 4.5).toFixed(1)},${yGust.toFixed(1)} ${(x + 4.5).toFixed(1)},${yGust.toFixed(1)} ${(x + 1.2).toFixed(1)},${yWind.toFixed(1)} ${(x - 1.2).toFixed(1)},${yWind.toFixed(1)}`;
      body += `<polygon points="${poly}" fill="${gustCol}" fill-opacity="0.24" stroke="${gustCol}" stroke-opacity="0.5" stroke-width="0.6" />`;
      body += `<rect x="${(x - 6.5).toFixed(1)}" y="${(yGust - 1.5).toFixed(1)}" width="13" height="2.8" rx="1.4" fill="${gustCol}" />`;

      // Show gust label every 2h or at local peak (avoiding crowding neighbors of Teraz)
      const prevG = hours[i - 1]?.gustsKmh ?? 0;
      const nextG = hours[i + 1]?.gustsKmh ?? 0;
      const isPeak = h.gustsKmh >= prevG && h.gustsKmh >= nextG && h.gustsKmh >= 18;
      if (h.isCurrent || ((h.hourInt % 2 === 0 || isPeak) && Math.abs(i - nowOffset) > 1)) {
        body += `<text x="${x.toFixed(1)}" y="${(yGust - 5).toFixed(1)}" text-anchor="middle" fill="${gustCol}" font-family="sans-serif" font-size="9.5" font-weight="800">${Math.round(h.gustsKmh)}</text>`;
      }
    });

    // 14. Panel 2: Smooth color-graded Wind curve + nodes + wind speed numbers + directional arrowheads
    const windPts = hours.map((h, i) => ({ x: xs[i], y: windY(h.windKmh) }));
    if (windPts.length >= 2) {
      body += `<path d="${getSvgSpline(windPts)}" fill="none" stroke="url(#windLine)" stroke-width="2.2" stroke-linecap="round" />`;
    }
    hours.forEach((h, i) => {
      const x = xs[i];
      const wy = windY(h.windKmh);
      const wCol = getSmoothWindColor(h.windKmh);
      body += `<circle cx="${x.toFixed(1)}" cy="${wy.toFixed(1)}" r="2.1" fill="${wCol}" stroke="#060c1b" stroke-width="0.9" />`;
      if (h.isCurrent || (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1)) {
        body += `<text x="${x.toFixed(1)}" y="${Math.min(P2_Y + panel2H - 16, wy + 13).toFixed(1)}" text-anchor="middle" fill="${wCol}" font-family="sans-serif" font-size="9" font-weight="800">${Math.round(h.windKmh)}</text>`;
      }
      // Small rotated wind-flow arrowhead at bottom edge of panel 2
      const rot = (h.windDir + 180) % 360;
      const ay = P2_Y + panel2H - 7;
      body += `<path d="M 0 -4 L 2.8 3.2 L 0 1.5 L -2.8 3.2 Z" transform="translate(${x.toFixed(1)}, ${ay.toFixed(1)}) rotate(${rot})" fill="${wCol}" fill-opacity="0.9" />`;
    });

    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${CHART_H}" viewBox="0 0 ${totalWidth} ${CHART_H}">
      <defs>${defs}</defs>
      ${body}
    </svg>`,
      xs,
      tempYs,
      sunYs,
      windYs,
    };
  }, [hours, totalWidth, dayTabs, sunEvents, daylightBands, nowOffset, timelineH, panel1H, panel2H, CHART_H, P1_Y, P2_Y]);

  const chartSvg = chartModel.svg;
  const selectedX = selectedOffset !== null ? chartModel.xs[selectedOffset] : undefined;
  const selectedTempY = selectedOffset !== null ? chartModel.tempYs[selectedOffset] : null;
  const selectedSunY = selectedOffset !== null ? chartModel.sunYs[selectedOffset] : null;
  const selectedWindY = selectedOffset !== null ? chartModel.windYs[selectedOffset] : undefined;

  const hudAnchorLeft = selected ? PAD_LEFT + selectedOffset! * COL_WIDTH - scrollX > viewportW / 2 : false;
  const selectedInfo = selected ? getWeatherInfo(selected.code, selected.isDay) : null;
  const selectedDayIdx = selected ? getDailyIndexForDate(weather.daily, selected.dayKey) : 0;
  // Match the PWA HUD: day Min/Maks come from the rounded hourly values of the selected
  // hour's day (not from the daily summary), so Maks - Min always equals the shown delta.
  const selectedDayTab = selected ? dayTabs.find(tab => tab.dayKey === selected.dayKey) : undefined;
  const dayMin = selectedDayTab ? Math.round(hours[selectedDayTab.minOffset]?.temp ?? 0) : 0;
  const dayMax = selectedDayTab ? Math.round(hours[selectedDayTab.maxOffset]?.temp ?? 0) : 0;
  const dayDelta = dayMax - dayMin;
  const tempPos =
    selected && selected.temp !== null
      ? Math.max(0, Math.min(100, ((Math.round(selected.temp) - dayMin) / Math.max(1, dayMax - dayMin)) * 100))
      : 0;
  const selectedSunPosPct = useMemo(() => {
    if (!selected) return null;
    const sr = weather.daily.sunrise?.[selectedDayIdx];
    const ss = weather.daily.sunset?.[selectedDayIdx];
    if (!sr || !ss) return null;
    const riseMs = forecastWallTime(sr);
    const setMs = forecastWallTime(ss);
    const curMs = forecastWallTime(selected.timeIso);
    if (setMs <= riseMs || curMs < riseMs || curMs > setMs) return null;
    return Math.max(0, Math.min(100, ((curMs - riseMs) / (setMs - riseMs)) * 100));
  }, [selected, selectedDayIdx, weather.daily.sunrise, weather.daily.sunset]);
  const sunInfo = getSunArcProgress(
    weather.daily.sunrise?.[selectedDayIdx],
    weather.daily.sunset?.[selectedDayIdx],
    weather.utc_offset_seconds,
  );
  const nowPixelX = PAD_LEFT + nowOffset * COL_WIDTH;
  const farFromNow = Math.abs(scrollX + viewportW * 0.44 - nowPixelX) > 180;
  const visibleLeftOffset = Math.max(0, Math.floor((scrollX + 24 - PAD_LEFT) / COL_WIDTH));
  const stickyDayTab = useMemo(() => {
    let cur = dayTabs[0];
    for (const tab of dayTabs) {
      if (tab.offset <= visibleLeftOffset) cur = tab;
    }
    return cur;
  }, [dayTabs, visibleLeftOffset]);
  const showStickyDay = stickyDayTab ? PAD_LEFT + stickyDayTab.offset * COL_WIDTH < scrollX + 4 : false;

  const chartBody = (
    <SafeAreaView
      style={[styles.root, rotateForPortrait && styles.rootRotated]}
      edges={rotateForPortrait ? [] : ['top', 'bottom', 'left', 'right']}
    >
      {/* Main Full-Bleed Scrollable Double-Panel Chart */}
      <View
        style={styles.chartWrap}
        onLayout={(e: LayoutChangeEvent) => {
          const { width, height } = e.nativeEvent.layout;
          setViewportW(Math.round(width));
          const nextH = Math.max(240, Math.round(height));
          setChartH(prev => (Math.abs(prev - nextH) > 1 ? nextH : prev));
        }}
      >
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={e => setScrollX(e.nativeEvent.contentOffset.x)}
        >
          <View style={{ width: totalWidth, height: CHART_H, position: 'relative' }}>
            {chartSvg ? <UniversalSvg xml={chartSvg} width={totalWidth} height={CHART_H} /> : null}

            {/* Lightweight selection highlight overlay (avoids rebuilding the 7-day SVG on every hour tap) */}
            {selected && selectedX !== undefined ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View
                  style={[
                    styles.selColBox,
                    { left: selectedX - COL_WIDTH / 2 + 1, top: P1_Y + 1, width: COL_WIDTH - 2, height: panel1H - 2 },
                  ]}
                />
                <View
                  style={[
                    styles.selColBox,
                    { left: selectedX - COL_WIDTH / 2 + 1, top: P2_Y + 1, width: COL_WIDTH - 2, height: panel2H - 2 },
                  ]}
                />
                {!selected.isCurrent ? (
                  <View style={[styles.selHourPill, { left: selectedX - 14 }]}>
                    <Text style={styles.selHourText}>{selected.hourNum}</Text>
                  </View>
                ) : null}
                {selectedTempY !== null ? (
                  <View style={[styles.selTempRing, { left: selectedX - 7, top: selectedTempY - 7 }]}>
                    <View style={styles.selTempDot} />
                  </View>
                ) : null}
                {selectedSunY !== null ? (
                  <View style={[styles.selSunDot, { left: selectedX - 4.5, top: selectedSunY - 4.5 }]} />
                ) : null}
                {selectedWindY !== undefined ? (
                  <View
                    style={[
                      styles.selWindDot,
                      {
                        left: selectedX - 4.5,
                        top: selectedWindY - 4.5,
                        backgroundColor: getSmoothWindColor(selected.windKmh),
                      },
                    ]}
                  />
                ) : null}
              </View>
            ) : null}

            {/* 3D Weather Icons + Fog Density Badges along top of Panel 2 */}
            <View
              pointerEvents="none"
              style={[styles.iconsOverlay, { top: P2_Y + 4, left: PAD_LEFT }]}
            >
              {hours.map((h, i) => {
                const showIcon = h.isFog || h.isCurrent || (h.hourInt % 2 === 0 && Math.abs(i - nowOffset) > 1);
                return (
                  <View key={h.timeIso} style={styles.iconSlot}>
                    {h.isFog ? (
                      <View style={styles.fogBadge}>
                        <Text style={styles.fogText}>Mgła</Text>
                        <View style={styles.fogBars}>
                          {Array.from({ length: h.fogLevel }).map((_, bi) => (
                            <View key={bi} style={[styles.fogBar, { width: 16 - bi * 3 }]} />
                          ))}
                        </View>
                      </View>
                    ) : showIcon ? (
                      <Weather3DIcon code={h.code} isDay={h.isDay} size={18} />
                    ) : null}
                  </View>
                );
              })}
            </View>

            {/* Tap Day Headers to open quick day jump menu */}
            {dayTabs.map(tab => (
              <Pressable
                key={`daytap-${tab.dayKey}`}
                onPress={() => setDayMenuOpen(v => !v)}
                style={[styles.dayHeaderHit, { left: PAD_LEFT + tab.offset * COL_WIDTH, width: Math.min(120, tab.count * COL_WIDTH) }]}
                accessibilityRole="button"
                accessibilityLabel={`Wybierz dzień, ${tab.label}`}
              />
            ))}

            {/* Touch columns for tapping any hour */}
            <View style={[styles.touchLayer, { left: PAD_LEFT, top: timelineH, height: CHART_H - timelineH }]}>
              {hours.map((h, i) => (
                <Pressable
                  key={h.timeIso}
                  onPress={() => {
                    setDayMenuOpen(false);
                    setSelectedOffset(prev => (prev === i ? null : i));
                  }}
                  style={{ width: COL_WIDTH, height: CHART_H - timelineH }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedOffset === i }}
                  accessibilityLabel={`Godzina ${h.hourNum}:00`}
                />
              ))}
            </View>
          </View>
        </ScrollView>

        {/* Sticky Top-Left Active Day Pill when day header scrolled offscreen */}
        {showStickyDay && stickyDayTab ? (
          <Pressable
            onPress={() => setDayMenuOpen(v => !v)}
            style={styles.stickyDayBtn}
            accessibilityRole="button"
            accessibilityLabel={`Aktywny dzień, ${stickyDayTab.label}`}
          >
            <Text style={styles.stickyDayText}>{stickyDayTab.label} ⌄</Text>
          </Pressable>
        ) : null}

        {/* Floating Day Jump Dropdown */}
        {dayMenuOpen ? (
          <View style={styles.dayMenu}>
            <Text style={styles.dayMenuTitle}>{location.name} · Skocz do dnia</Text>
            <View style={styles.dayMenuRow}>
              {dayTabs.map(tab => (
                <Pressable
                  key={tab.dayKey}
                  onPress={() => jumpToOffset(tab.offset)}
                  style={styles.dayMenuPill}
                  accessibilityRole="button"
                  accessibilityLabel={`Skocz do ${tab.label}`}
                >
                  <Text style={styles.dayMenuPillText}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Floating Top-Right Controls: Teraz + Close (matching PWA) */}
        <View style={styles.floatingControls}>
          {farFromNow ? (
            <Pressable
              onPress={() => jumpToOffset(nowOffset)}
              style={styles.nowBtn}
              accessibilityRole="button"
              accessibilityLabel="Wróć do teraz"
            >
              <Icon name="locate-fixed" size={12} color="#a5f3fc" strokeWidth={2.2} />
              <Text style={styles.nowBtnText}>Teraz</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Zamknij wykres">
            <Icon name="x" size={16} color="#e4e4e7" strokeWidth={2.3} />
          </Pressable>
        </View>
      </View>

      {/* Floating Hour Inspector HUD anchored opposite the tapped hour */}
      {selected && selectedInfo ? (
        <View style={[styles.hud, hudAnchorLeft ? { left: 10 } : { right: 56 }]}>
          <View style={styles.hudHead}>
            <View style={styles.hourBadge}>
              <Text style={styles.hourBadgeText}>{selected.isCurrent ? 'TERAZ' : `${selected.hourNum}:00`}</Text>
            </View>
            <Text style={styles.dayNight}>{selected.isDay ? 'DZIEŃ' : 'NOC'}</Text>
            <View style={styles.hudDivider} />
            <Weather3DIcon code={selected.code} isDay={selected.isDay} size={22} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.hudCond} numberOfLines={1}>
                {selected.isFog ? getFogLabel(selected.visibilityM) : selectedInfo.label}
              </Text>
              <Text style={styles.hudTempLine} numberOfLines={1}>
                <Text style={styles.hudTemp}>{formatTemp(selected.temp)}</Text>
                <Text style={styles.hudFeels}> odcz. {formatTemp(selected.feelsLike)}</Text>
              </Text>
              <Text style={styles.hudVis} numberOfLines={1}>
                Widoczność: {formatVisibilityKm(selected.visibilityM)}
              </Text>
            </View>
            <View style={styles.hudNav}>
              <Pressable
                onPress={() => selectedOffset !== null && setSelectedOffset(Math.max(0, selectedOffset - 1))}
                style={styles.hudNavBtn}
                disabled={selectedOffset === 0}
                accessibilityRole="button"
                accessibilityLabel="Poprzednia godzina"
              >
                <Icon name="chevron-left" size={13} color={selectedOffset === 0 ? '#52525b' : '#d4d4d8'} strokeWidth={2.5} />
              </Pressable>
              <Pressable
                onPress={() =>
                  selectedOffset !== null && setSelectedOffset(Math.min(hours.length - 1, selectedOffset + 1))
                }
                style={styles.hudNavBtn}
                disabled={selectedOffset === hours.length - 1}
                accessibilityRole="button"
                accessibilityLabel="Następna godzina"
              >
                <Icon
                  name="chevron-right"
                  size={13}
                  color={selectedOffset === hours.length - 1 ? '#52525b' : '#d4d4d8'}
                  strokeWidth={2.5}
                />
              </Pressable>
              <Pressable
                onPress={() => setSelectedOffset(null)}
                style={styles.hudNavBtn}
                accessibilityRole="button"
                accessibilityLabel="Zamknij podgląd"
              >
                <Icon name="x" size={11} color="#d4d4d8" strokeWidth={2.5} />
              </Pressable>
            </View>
          </View>

          <View style={styles.hudMid}>
            <View style={[styles.hudCard, { borderColor: 'rgba(34,211,238,0.25)' }]}>
              <View style={styles.hudCardHead}>
                <View style={[styles.hudMiniIcon, { backgroundColor: 'rgba(6,182,212,0.2)', borderColor: 'rgba(34,211,238,0.3)' }]}>
                  <Icon name="thermometer" size={9} color="#22d3ee" strokeWidth={2.4} />
                </View>
                <Text style={styles.hudCardTitle}>MIN / MAKS</Text>
                <Text style={styles.deltaBadge}>Δ {dayDelta}°</Text>
              </View>
              <View style={styles.hudCardRow}>
                <Text style={styles.hudMax}>
                  <Text style={styles.hudArrowAmber}>↑ </Text>Maks {dayMax}°
                </Text>
                <Text style={styles.hudMin}>
                  <Text style={styles.hudArrowCyan}>↓ </Text>Min {dayMin}°
                </Text>
              </View>
              <View style={styles.spectrumTrack}>
                <View style={styles.spectrumFill} />
                {selected.temp !== null ? <View style={[styles.spectrumMarker, { left: `${tempPos}%` }]} /> : null}
              </View>
            </View>

            <View style={[styles.hudCard, { borderColor: 'rgba(251,191,36,0.25)' }]}>
              <View style={styles.hudCardHead}>
                <View style={[styles.hudMiniIcon, { backgroundColor: 'rgba(245,158,11,0.2)', borderColor: 'rgba(251,191,36,0.3)' }]}>
                  <Icon name="sun" size={9} color="#fbbf24" strokeWidth={2.4} />
                </View>
                <Text style={styles.hudCardTitle}>SŁOŃCE</Text>
                <Text style={styles.daylightBadge}>{sunInfo.daylightStr}</Text>
              </View>
              <View style={styles.hudCardRow}>
                <Text style={styles.hudSunrise} numberOfLines={1}>
                  ↑ {formatTime(weather.daily.sunrise?.[selectedDayIdx]) || '—'}
                </Text>
                <Text style={styles.hudSunset} numberOfLines={1}>
                  ↓ {formatTime(weather.daily.sunset?.[selectedDayIdx]) || '—'}
                </Text>
              </View>
              <View style={styles.sunBarTrack}>
                <View style={styles.sunBarFill} />
                {selectedSunPosPct !== null ? (
                  <View style={[styles.sunBarMarker, { left: `${selectedSunPosPct}%` }]} />
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.hudBottom}>
            <View style={styles.microCard}>
              <View style={styles.microHead}>
                <Icon
                  name={selected.isDay && selected.sunPercent > 20 ? 'sun' : 'cloud'}
                  size={8}
                  color={selected.isDay && selected.sunPercent > 20 ? '#fbbf24' : '#cbd5e1'}
                  strokeWidth={2.4}
                />
                <Text style={styles.microLabel} numberOfLines={1}>
                  {selected.isDay ? 'Słońce' : 'Chmury'}
                </Text>
              </View>
              <Text
                style={[
                  styles.microValue,
                  selected.isDay && selected.sunPercent > 20 ? { color: '#fde047' } : null,
                ]}
              >
                {selected.isDay
                  ? `${selected.sunPercent}%`
                  : selected.cloudCover === null
                    ? '—'
                    : `${Math.round(selected.cloudCover)}%`}
              </Text>
              <Text style={styles.microSub} numberOfLines={1}>
                {selected.isDay
                  ? `Chmury ${selected.cloudCover === null ? '—' : `${Math.round(selected.cloudCover)}%`}`
                  : getCloudCoverInfo(selected.cloudCover ?? 0).label}
              </Text>
            </View>
            <View style={styles.microCard}>
              <Text style={styles.microLabel}>Opady</Text>
              <Text style={[styles.microValue, { color: '#67e8f9' }]}>
                {!selected.hasPrecipAmount ? '— mm' : selected.precipMm > 0 ? `${selected.precipMm.toFixed(1)} mm` : '0.0 mm'}
              </Text>
              <Text style={[styles.microSub, { color: 'rgba(103,232,249,0.85)' }]} numberOfLines={1}>
                {selected.precipProb === null ? 'Brak danych' : `${formatPrecipitationProbability(selected.precipProb)} szans`}
              </Text>
            </View>
            <View style={styles.microCard}>
              <Text style={styles.microLabel}>Wiatr</Text>
              <Text style={[styles.microValue, { color: '#6ee7b7' }]} numberOfLines={1}>
                {Math.round(selected.windKmh)} <Text style={styles.microUnit}>km/h</Text>
              </Text>
              <Text style={[styles.microSub, { color: 'rgba(110,231,183,0.85)' }]} numberOfLines={1}>
                por. {selected.gustsKmh === null ? '—' : Math.round(selected.gustsKmh)} km/h
              </Text>
            </View>
            <View style={styles.microCard}>
              <Text style={styles.microLabel}>Warunki</Text>
              <Text style={styles.microValue} numberOfLines={1}>
                {Math.round(selected.humidity)}% <Text style={styles.microUnit}>wilg.</Text>
              </Text>
              <Text style={styles.microSub} numberOfLines={1}>
                {selected.pressure === null ? '— hPa' : `${Math.round(selected.pressure)} hPa`}
                {selected.uvIndex > 0 ? ` · UV ${Math.round(selected.uvIndex)}` : ''}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );

  if (rotateForPortrait) {
    return (
      <View style={styles.rotateHost}>
        <View
          style={[
            styles.rotateFrame,
            { width: windowH, height: windowW, transform: [{ rotate: `${rotationDeg}deg` }] },
          ]}
        >
          {chartBody}
        </View>
      </View>
    );
  }
  return chartBody;
}

const styles = StyleSheet.create({
  rotateHost: {
    flex: 1,
    backgroundColor: '#030712',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rotateFrame: {
    flexShrink: 0,
  },
  root: {
    flex: 1,
    backgroundColor: '#030712',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  rootRotated: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chartWrap: {
    flex: 1,
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  iconsOverlay: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    height: 20,
  },
  iconSlot: {
    width: COL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fogBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
  },
  fogText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#f8fafc',
    lineHeight: 11,
  },
  fogBars: {
    alignItems: 'center',
    gap: 1.2,
  },
  fogBar: {
    height: 1.3,
    borderRadius: 1,
    backgroundColor: 'rgba(248,250,252,0.85)',
  },
  dayHeaderHit: {
    position: 'absolute',
    top: 0,
    height: 19,
  },
  stickyDayBtn: {
    position: 'absolute',
    top: 1,
    left: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(5,9,20,0.92)',
  },
  stickyDayText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#fde68a',
  },
  touchLayer: {
    position: 'absolute',
    flexDirection: 'row',
  },
  selColBox: {
    position: 'absolute',
    borderRadius: 6,
    backgroundColor: 'rgba(34,211,238,0.11)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.58)',
  },
  selHourPill: {
    position: 'absolute',
    top: 19,
    width: 28,
    height: 16,
    borderRadius: 5,
    backgroundColor: 'rgba(8,51,68,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selHourText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#67e8f9',
    fontVariant: ['tabular-nums'],
  },
  selTempRing: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.8,
    borderColor: '#22d3ee',
    backgroundColor: 'rgba(34,211,238,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selTempDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
  },
  selSunDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#fef08a',
    borderWidth: 1.5,
    borderColor: '#f59e0b',
  },
  selWindDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.4,
    borderColor: '#060c1b',
  },
  floatingControls: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(6,182,212,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.45)',
  },
  nowBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#a5f3fc',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(9,9,11,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayMenu: {
    position: 'absolute',
    top: 38,
    left: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(9,9,11,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    gap: 8,
    boxShadow: '0px 8px 16px rgba(0, 0, 0, 0.7)',
  },
  dayMenuTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#a1a1aa',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  dayMenuRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayMenuPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  dayMenuPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fde68a',
  },
  hud: {
    position: 'absolute',
    top: 42,
    width: 310,
    maxWidth: '88%',
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(3,7,18,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.45)',
    gap: 8,
    boxShadow: '0px 10px 20px rgba(0, 0, 0, 0.85)',
  },
  hudHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hourBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(6,182,212,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.38)',
  },
  hourBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#67e8f9',
  },
  dayNight: {
    fontSize: 8,
    fontWeight: '700',
    color: '#a1a1aa',
  },
  hudDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  hudCond: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  hudTempLine: {
    fontSize: 10.5,
  },
  hudTemp: {
    fontWeight: '800',
    color: '#ffffff',
  },
  hudFeels: {
    color: '#a1a1aa',
  },
  hudVis: {
    fontSize: 9,
    color: '#a1a1aa',
  },
  hudNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hudNavBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudMid: {
    flexDirection: 'row',
    gap: 6,
  },
  hudCard: {
    flex: 1,
    padding: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    gap: 4,
  },
  hudCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hudMiniIcon: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudCardTitle: {
    flex: 1,
    fontSize: 8,
    fontWeight: '800',
    color: '#a1a1aa',
  },
  deltaBadge: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#67e8f9',
  },
  daylightBadge: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#fcd34d',
  },
  hudCardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  hudMax: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#fde68a',
  },
  hudMin: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#bae6fd',
  },
  hudArrowAmber: {
    color: '#f59e0b',
  },
  hudArrowCyan: {
    color: '#38bdf8',
  },
  hudSunrise: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#fde68a',
  },
  hudSunset: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#fdba74',
  },
  spectrumTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
    position: 'relative',
    justifyContent: 'center',
  },
  spectrumFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: 'rgba(56,189,248,0.45)',
  },
  spectrumMarker: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#ffffff',
    marginLeft: -3.5,
  },
  sunBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
    position: 'relative',
    justifyContent: 'center',
  },
  sunBarFill: {
    height: '100%',
    width: '100%',
    borderRadius: 2,
    backgroundColor: 'rgba(251,191,36,0.45)',
  },
  sunBarMarker: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#fef08a',
    marginLeft: -3.5,
  },
  hudBottom: {
    flexDirection: 'row',
    gap: 4,
  },
  microCard: {
    flex: 1,
    minWidth: 0,
    padding: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    gap: 1,
  },
  microHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  microLabel: {
    fontSize: 7.5,
    fontWeight: '700',
    color: '#a1a1aa',
    textTransform: 'uppercase',
  },
  microValue: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  microUnit: {
    fontSize: 7.5,
    fontWeight: '400',
    color: '#a1a1aa',
  },
  microSub: {
    fontSize: 7.5,
    color: '#d4d4d8',
  },
});
