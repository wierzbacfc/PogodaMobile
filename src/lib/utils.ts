import type { DailyData, HourlyData, SavedLocation } from './types';

export interface ColorStop {
  value: number;
  rgb: [number, number, number];
}

export const TEMP_COLOR_STOPS: ColorStop[] = [
  { value: -10, rgb: [167, 139, 250] },
  { value: -2, rgb: [129, 140, 248] },
  { value: 4, rgb: [96, 165, 250] },
  { value: 10, rgb: [56, 189, 248] },
  { value: 16, rgb: [45, 212, 191] },
  { value: 21, rgb: [251, 191, 36] },
  { value: 26, rgb: [251, 146, 60] },
  { value: 32, rgb: [248, 113, 113] },
  { value: 38, rgb: [244, 63, 94] },
];

export const WIND_COLOR_STOPS: ColorStop[] = [
  { value: 0, rgb: [148, 163, 184] },
  { value: 7, rgb: [52, 211, 153] },
  { value: 13, rgb: [56, 189, 248] },
  { value: 18, rgb: [250, 204, 21] },
  { value: 24, rgb: [251, 146, 60] },
  { value: 32, rgb: [248, 113, 113] },
  { value: 45, rgb: [192, 132, 252] },
];

export function interpolateMultiStops(value: number, stops: ColorStop[]): string {
  if (value <= stops[0].value) {
    const [r, g, b] = stops[0].rgb;
    return `rgb(${r},${g},${b})`;
  }
  const last = stops[stops.length - 1];
  if (value >= last.value) {
    const [r, g, b] = last.rgb;
    return `rgb(${r},${g},${b})`;
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const s1 = stops[i];
    const s2 = stops[i + 1];
    if (value >= s1.value && value <= s2.value) {
      const f = (value - s1.value) / (s2.value - s1.value);
      const r = Math.round(s1.rgb[0] + (s2.rgb[0] - s1.rgb[0]) * f);
      const g = Math.round(s1.rgb[1] + (s2.rgb[1] - s1.rgb[1]) * f);
      const b = Math.round(s1.rgb[2] + (s2.rgb[2] - s1.rgb[2]) * f);
      return `rgb(${r},${g},${b})`;
    }
  }
  const [r, g, b] = last.rgb;
  return `rgb(${r},${g},${b})`;
}

export function getSmoothTempColor(temp: number): string {
  return interpolateMultiStops(temp, TEMP_COLOR_STOPS);
}

export function getSmoothWindColor(speedKmh: number): string {
  return interpolateMultiStops(speedKmh, WIND_COLOR_STOPS);
}

export function formatTemp(celsius: number | null | undefined): string {
  if (celsius == null || !Number.isFinite(celsius)) return '—';
  return `${Math.round(celsius)}°`;
}

export function formatTime(isoString: string | undefined): string {
  if (!isoString) return '';
  return isoString.slice(11, 16);
}

export function formatHourShort(isoString: string | undefined): string {
  if (!isoString) return '';
  return isoString.slice(11, 13);
}

export function getDateKeyFromHour(isoString: string | undefined): string {
  if (!isoString) return '';
  return isoString.split('T')[0];
}

export function getCurrentHourKey(timezone?: string, now = new Date()): string {
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  };
  if (timezone) opts.timeZone = timezone;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('sv-SE', opts);
  } catch {
    formatter = new Intl.DateTimeFormat('sv-SE', { ...opts, timeZone: 'UTC' });
  }
  const parts = formatter.formatToParts(now);
  let y = '';
  let m = '';
  let d = '';
  let h = '';
  for (const part of parts) {
    if (part.type === 'year') y = part.value;
    else if (part.type === 'month') m = part.value;
    else if (part.type === 'day') d = part.value;
    else if (part.type === 'hour') h = part.value;
  }
  if (!y || !m || !d || !h) {
    return now.toISOString().substring(0, 13) + ':00';
  }
  return `${y}-${m}-${d}T${h}:00`;
}

export function getCurrentHourIndex(hourlyTimes: string[], timezone?: string, now?: Date): number {
  const key = getCurrentHourKey(timezone, now);
  return hourlyTimes.findIndex(t => t.startsWith(key));
}

export function getLastWeatherHourIndex(hourlyTimes: string[], timezone?: string, now?: Date): number {
  const currentKey = getCurrentHourKey(timezone, now);
  for (let i = hourlyTimes.length - 1; i >= 0; i--) {
    if (hourlyTimes[i].slice(0, 16) < currentKey) return i;
  }
  return -1;
}

export function getGappedChartPaths(
  points: { x: number; y: number }[],
  hasPoint: (index: number) => boolean,
  spline: (points: { x: number; y: number }[]) => string,
) {
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  points.forEach((point, index) => {
    if (hasPoint(index)) {
      if (!segment.length) segments.push(segment);
      segment.push(point);
    } else {
      segment = [];
    }
  });
  const paths = segments.map(seg => ({ points: seg, line: spline(seg) }));
  return {
    line: paths.map(({ line }) => line).join(' '),
    area: (baseline: number) =>
      paths
        .map(({ points: seg, line }) =>
          `${line} L ${seg[seg.length - 1].x.toFixed(1)} ${baseline.toFixed(1)} L ${seg[0].x.toFixed(1)} ${baseline.toFixed(1)} Z`,
        )
        .join(' '),
  };
}

/**
 * Weighted optical sunshine index (0-100%) ported 1:1 from PWA LandscapeChart.
 * Low clouds block ~100%, mid clouds ~75%, high clouds (cirrus) ~35%.
 */
export function computeHourlySunPercent(
  isDay: boolean,
  totalClouds: number | null | undefined,
  cloudLow: number | null | undefined,
  cloudMid: number | null | undefined,
  cloudHigh: number | null | undefined,
): number {
  if (!isDay) return 0;
  const total = totalClouds ?? 0;
  if (total >= 95) return 0;
  const cLow = cloudLow ?? 0;
  const cMid = cloudMid ?? 0;
  const cHigh = cloudHigh ?? 0;
  const hasLayerData = cLow + cMid + cHigh > 10;
  const layerObstruction = cLow * 1.0 + cMid * 0.75 + cHigh * 0.35;
  const cloudObstruction = hasLayerData ? Math.max(total, Math.min(100, layerObstruction)) : total;
  return Math.max(0, Math.min(100, Math.round(100 - cloudObstruction)));
}

/**
 * Tight Cardinal-Hermite spline for solar dome envelopes (tension 0.22, ported 1:1 from PWA).
 */
export function getTightSunSpline(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let k = 0; k < n - 1; k++) {
    const dX = points[k + 1].x - points[k].x;
    const dY = points[k + 1].y - points[k].y;
    dx.push(dX);
    dy.push(dY);
    m.push(dX === 0 ? 0 : dY / dX);
  }

  const tangents: number[] = [m[0]];
  for (let k = 1; k < n - 1; k++) {
    if (m[k - 1] * m[k] <= 0) {
      tangents.push(0);
    } else {
      tangents.push((m[k - 1] + m[k]) / 2);
    }
  }
  tangents.push(m[n - 2]);

  for (let k = 0; k < n - 1; k++) {
    if (dy[k] === 0) {
      tangents[k] = 0;
      tangents[k + 1] = 0;
    } else {
      const alpha = tangents[k] / m[k];
      const beta = tangents[k + 1] / m[k];
      const dist = alpha * alpha + beta * beta;
      if (dist > 9) {
        const tau = 3 / Math.sqrt(dist);
        tangents[k] = tau * alpha * m[k];
        tangents[k + 1] = tau * beta * m[k];
      }
    }
  }

  const tension = 0.22;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let k = 0; k < n - 1; k++) {
    const p1 = points[k];
    const p2 = points[k + 1];
    const dX = dx[k];
    if (Math.abs(p1.y - p2.y) < 0.2) {
      d += ` L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    } else {
      const cp1x = p1.x + dX * tension;
      const cp1y = p1.y + tangents[k] * dX * tension;
      const cp2x = p2.x - dX * tension;
      const cp2y = p2.y - tangents[k + 1] * dX * tension;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
  }
  return d;
}

export function getWarmerShadowShade(diff: number): { color: string; opacity: number } {
  if (diff <= 0) return { color: '#fb923c', opacity: 0.0 };
  if (diff === 1) return { color: '#f59e0b', opacity: 0.16 };
  if (diff === 2) return { color: '#f97316', opacity: 0.28 };
  if (diff === 3) return { color: '#ef4444', opacity: 0.42 };
  if (diff === 4) return { color: '#dc2626', opacity: 0.56 };
  return { color: '#b91c1c', opacity: 0.68 };
}

export function getColderShadowShade(coldDiff: number): { color: string; opacity: number } {
  if (coldDiff <= 0) return { color: '#38bdf8', opacity: 0.0 };
  if (coldDiff === 1) return { color: '#7dd3fc', opacity: 0.16 };
  if (coldDiff === 2) return { color: '#38bdf8', opacity: 0.28 };
  if (coldDiff === 3) return { color: '#2563eb', opacity: 0.42 };
  if (coldDiff === 4) return { color: '#1d4ed8', opacity: 0.56 };
  return { color: '#1e3a8a', opacity: 0.68 };
}

export function getDailyIndexForDate(dailyData: DailyData, dateKey: string): number {
  const idx = dailyData.time.findIndex(t => t === dateKey);
  return idx >= 0 ? idx : 0;
}

export function getDayLabel(isoDate: string, todayDateKey: string): string {
  const t1 = new Date(todayDateKey + 'T12:00:00Z').getTime();
  const t2 = new Date(isoDate + 'T12:00:00Z').getTime();
  const diff = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
  if (diff === 0) return 'Dziś';
  if (diff === 1) return 'Jutro';
  const days = ['Niedz.', 'Pon.', 'Wt.', 'Śr.', 'Czw.', 'Pt.', 'Sob.'];
  return days[new Date(isoDate + 'T12:00:00Z').getUTCDay()];
}

export function degreesToCardinal(deg: number): string {
  const dirs = ['Pn', 'Pn-Wsch', 'Wsch', 'Pd-Wsch', 'Pd', 'Pd-Zach', 'Zach', 'Pn-Zach'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function getWindDirectionDetails(deg: number) {
  const dirs = [
    { short: 'N', pl: 'Północny', code: 'Pn' },
    { short: 'NE', pl: 'Płn.-Wsch.', code: 'Pn-Wsch' },
    { short: 'E', pl: 'Wschodni', code: 'Wsch' },
    { short: 'SE', pl: 'Płd.-Wsch.', code: 'Pd-Wsch' },
    { short: 'S', pl: 'Południowy', code: 'Pd' },
    { short: 'SW', pl: 'Płd.-Zach.', code: 'Pd-Zach' },
    { short: 'W', pl: 'Zachodni', code: 'Zach' },
    { short: 'NW', pl: 'Płn.-Zach.', code: 'Pn-Zach' },
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return { ...dirs[idx], deg: Math.round(deg) };
}

export function getLocationSourceLabel(source: string): string {
  if (source === 'gps') return 'Pozycja GPS';
  if (source === 'last') return 'Ostatnia pozycja';
  if (source === 'default') return 'Lokalizacja domyślna';
  return '';
}

export interface WindColorTheme {
  levelLabel: string;
  textColor: string;
  borderColor: string;
  bgColor: string;
}

export function getWindColorTheme(speedKmh: number, gustsKmh = 0): WindColorTheme {
  const speed = Math.max(0, speedKmh || 0);
  const gusts = Math.max(speed, gustsKmh || 0);
  if (speed >= 55 || gusts >= 72) {
    return { levelLabel: 'Wichura', textColor: '#fb7185', borderColor: 'rgba(251,113,133,0.35)', bgColor: 'rgba(244,63,94,0.15)' };
  }
  if (speed >= 38 || gusts >= 55) {
    return { levelLabel: 'Silny wiatr', textColor: '#fb923c', borderColor: 'rgba(251,146,60,0.35)', bgColor: 'rgba(249,115,22,0.15)' };
  }
  if (speed >= 25 || gusts >= 38) {
    return { levelLabel: 'Porywisty', textColor: '#fbbf24', borderColor: 'rgba(251,191,36,0.35)', bgColor: 'rgba(245,158,11,0.15)' };
  }
  if (speed >= 12 || gusts >= 22) {
    return { levelLabel: 'Umiarkowany', textColor: '#22d3ee', borderColor: 'rgba(34,211,238,0.35)', bgColor: 'rgba(6,182,212,0.15)' };
  }
  return { levelLabel: 'Łagodny', textColor: '#34d399', borderColor: 'rgba(52,211,153,0.35)', bgColor: 'rgba(16,185,129,0.15)' };
}

export function getBeaufortInfo(speedKmh: number) {
  const kmh = Math.max(0, speedKmh || 0);
  if (kmh < 1) return { bft: 0, label: 'Cisza', percent: 2, desc: 'Dym unosi się pionowo.' };
  if (kmh <= 5) return { bft: 1, label: 'Powiew', percent: 8, desc: 'Ruch powietrza ledwo wyczuwalny.' };
  if (kmh <= 11) return { bft: 2, label: 'Słaby wiatr', percent: 16, desc: 'Liście szeleszczą, wiatr czuć na twarzy.' };
  if (kmh <= 19) return { bft: 3, label: 'Łagodny wiatr', percent: 25, desc: 'Liście i małe gałązki w ciągłym ruchu.' };
  if (kmh <= 28) return { bft: 4, label: 'Umiarkowany', percent: 34, desc: 'Podnosi kurz i kawałki papieru.' };
  if (kmh <= 38) return { bft: 5, label: 'Dość silny', percent: 45, desc: 'Małe drzewa kołyszą się.' };
  if (kmh <= 49) return { bft: 6, label: 'Silny wiatr', percent: 55, desc: 'Grube gałęzie w ruchu, trudność z parasolem.' };
  if (kmh <= 61) return { bft: 7, label: 'Bardzo silny', percent: 68, desc: 'Całe drzewa w ruchu, opór przy chodzeniu.' };
  if (kmh <= 74) return { bft: 8, label: 'Wichura', percent: 80, desc: 'Łamie gałęzie, utrudniony chód pod wiatr.' };
  if (kmh <= 88) return { bft: 9, label: 'Silna wichura', percent: 90, desc: 'Drobne uszkodzenia budynków, dachówki.' };
  return { bft: 10, label: 'Sztorm', percent: 100, desc: 'Wyrywa drzewa z korzeniami, znaczne szkody.' };
}

export function getMoonPhaseInfo(date: Date = new Date()) {
  const lp = 2551442.877;
  const now = date.getTime() / 1000;
  const newMoonRef = 947163600;
  const phase = ((((now - newMoonRef) % lp) + lp) % lp) / lp;
  if (phase < 0.03 || phase > 0.97) return { icon: '🌑', label: 'Nów', percent: 0 };
  if (phase < 0.22) return { icon: '🌒', label: 'Młody księżyc', percent: Math.round(phase * 100 * 2) };
  if (phase < 0.28) return { icon: '🌓', label: 'Pierwsza kwadra', percent: 50 };
  if (phase < 0.47) return { icon: '🌔', label: 'Przybywający', percent: Math.round(50 + (phase - 0.25) * 200) };
  if (phase < 0.53) return { icon: '🌕', label: 'Pełnia', percent: 100 };
  if (phase < 0.72) return { icon: '🌖', label: 'Ubywający', percent: Math.round(100 - (phase - 0.5) * 200) };
  if (phase < 0.78) return { icon: '🌗', label: 'Ostatnia kwadra', percent: 50 };
  return { icon: '🌘', label: 'Stary księżyc', percent: Math.round((1 - phase) * 100 * 2) };
}

export function getAqiStatus(aqi: number | null) {
  if (aqi === null) {
    return { label: 'Brak', color: '#a1a1aa', advice: 'Brak danych o jakości powietrza.' };
  }
  if (aqi <= 20) return { label: 'Bardzo dobra', color: '#10b981', advice: 'Świetne warunki na zewnątrz.' };
  if (aqi <= 40) return { label: 'Dobra', color: '#34d399', advice: 'Dobra jakość powietrza.' };
  if (aqi <= 60) return { label: 'Umiarkowana', color: '#fbbf24', advice: 'Akceptowalna jakość powietrza.' };
  if (aqi <= 80) return { label: 'Dostateczna', color: '#f97316', advice: 'Wrażliwe osoby powinny ograniczyć wysiłek.' };
  if (aqi <= 100) return { label: 'Zła', color: '#ef4444', advice: 'Ogranicz dłuższe przebywanie na zewnątrz.' };
  return { label: 'Bardzo zła', color: '#a855f7', advice: 'Silne zanieczyszczenie powietrza.' };
}

// Fog strength from visibility: 1 = light (>= 1 km), 2 = moderate (200 m - 1 km), 3 = dense (< 200 m).
export function getFogLevel(visibilityM: number | null): 1 | 2 | 3 {
  if (visibilityM === null) return 2;
  if (visibilityM < 200) return 3;
  if (visibilityM < 1000) return 2;
  return 1;
}

// Continuous fog strength 0.12..1 on log scale: 20 km = weakest, <= 200 m = strongest.
export function getFogStrength(visibilityM: number | null): number {
  if (visibilityM === null) return 0.5;
  const s = Math.log(20000 / Math.max(visibilityM, 1)) / Math.log(100);
  return Math.min(1, Math.max(0.12, s));
}

export function getFogLabel(visibilityM: number | null): string {
  const lvl = getFogLevel(visibilityM);
  if (lvl === 3) return 'gęsta mgła';
  if (lvl === 2) return 'umiarkowana mgła';
  return 'lekka mgła';
}

export function formatVisibilityKm(visibilityM: number | null | undefined): string {
  if (visibilityM == null || !Number.isFinite(visibilityM)) return '—';
  if (visibilityM >= 10000) return '10+ km';
  if (visibilityM < 1000) return `${(visibilityM / 1000).toFixed(1).replace('.', ',')} km`;
  return `${(visibilityM / 1000).toFixed(1).replace('.', ',')} km`;
}

export function formatMm(mm: number | null | undefined): string {
  if (mm == null || !Number.isFinite(mm) || mm <= 0) return '0';
  return mm < 10 ? mm.toFixed(1).replace('.', ',') : String(Math.round(mm));
}

export function getSvgSpline(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function getWeatherStoryline(hourly: HourlyData, currentIdx: number): string {
  if (!hourly?.time?.length || currentIdx < 0) return 'Stabilna pogoda';
  const next12 = hourly.time.slice(currentIdx, currentIdx + 12);
  const rainIdx = next12.findIndex((_, offset) => {
    const i = currentIdx + offset;
    return (hourly.precipitation?.[i] ?? 0) >= 0.2 || (hourly.precipitation_probability?.[i] ?? 0) >= 50;
  });
  const fogIdx = next12.findIndex((_, offset) => {
    const code = hourly.weathercode[currentIdx + offset];
    return code === 45 || code === 48;
  });

  if (rainIdx === 0) {
    const dryIdx = next12.findIndex((_, offset) => {
      const i = currentIdx + offset;
      return offset > 0 && (hourly.precipitation?.[i] ?? 0) < 0.1 && (hourly.precipitation_probability?.[i] ?? 0) < 35;
    });
    return dryIdx > 0 ? `Opady ustaną ok. ${formatTime(hourly.time[currentIdx + dryIdx])}` : 'Opady utrzymają się przez kilka godzin';
  }
  if (rainIdx > 0) {
    return `Deszcz możliwy od ${formatTime(hourly.time[currentIdx + rainIdx])}`;
  }
  if (fogIdx === 0) {
    const clearIdx = next12.findIndex((_, offset) => offset > 0 && ![45, 48].includes(hourly.weathercode[currentIdx + offset]));
    return clearIdx > 0 ? `Mgła ustąpi ok. ${formatTime(hourly.time[currentIdx + clearIdx])}` : 'Utrzymująca się mgła';
  }
  if (fogIdx > 0) {
    return `Mgła możliwa od ${formatTime(hourly.time[currentIdx + fogIdx])}`;
  }

  const maxGust = next12.reduce((max, _, offset) => Math.max(max, hourly.windgusts_10m?.[currentIdx + offset] ?? 0), 0);
  if (maxGust >= 45) return `Silniejsze porywy wiatru do ${Math.round(maxGust)} km/h`;

  return 'Spokojna pogoda przez najbliższe godziny';
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isWeekendDay(isoDate: string): boolean {
  if (!isoDate) return false;
  const d = new Date(isoDate + 'T12:00:00Z');
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

export function degreesToArrow(deg: number): string {
  const dirs = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatForecastDateTime(isoString: string): string {
  const [year, month, day] = getDateKeyFromHour(isoString).split('-');
  return `${day}.${month}.${year}, ${formatTime(isoString)}`;
}

export function formatAirQualityValue(value: number | null | undefined, unit?: string): string {
  if (value == null) return '—';
  return unit ? `${Math.round(value)} ${unit}` : String(Math.round(value));
}

export function formatPrecipitationProbability(probability: number | null | undefined): string {
  return probability == null ? '—' : `${Math.round(probability)}%`;
}

export function forecastWallTime(isoString: string): number {
  return Date.parse(`${isoString.slice(0, 16)}:00Z`);
}

export function uvColor(index: number): string {
  if (index < 3) return '#34d399';
  if (index < 6) return '#fbbf24';
  if (index < 8) return '#f97316';
  if (index < 11) return '#ef4444';
  return '#8b5cf6';
}

export function uvDescription(index: number): string {
  if (index < 3) return 'Niski';
  if (index < 6) return 'Umiarkowany';
  if (index < 8) return 'Wysoki';
  if (index < 11) return 'Bardzo wysoki';
  return 'Ekstremalny';
}

export function getVisibilityInfo(m: number | null | undefined) {
  if (m == null) return { km: '—', label: 'Brak danych', color: '#a1a1aa', advice: 'Brak danych o widoczności.' };
  const km = (m / 1000).toFixed(1);
  if (m >= 10000) return { km: '10+', label: 'Doskonała', color: '#34d399', advice: 'Idealna widoczność na drodze i w podróży.' };
  if (m >= 5000) return { km, label: 'Dobra', color: '#5eead4', advice: 'Warunki w pełni bezpieczne.' };
  if (m >= 2000) return { km, label: 'Umiarkowana', color: '#fcd34d', advice: 'Lekkie zamglenie w oddali.' };
  if (m >= 1000) return { km, label: 'Słaba (Zamglenie)', color: '#fb923c', advice: 'Zachowaj ostrożność podczas jazdy.' };
  return { km, label: 'Gęsta mgła', color: '#fb7185', advice: 'Bardzo niebezpieczne warunki na drodze!' };
}

export function getCloudCoverInfo(percent?: number) {
  const val = Math.min(100, Math.max(0, percent ?? 0));
  if (val < 15) return { percent: val, label: 'Bezchmurnie', desc: 'Czyste niebo z pełnym nasłonecznieniem.' };
  if (val < 40) return { percent: val, label: 'Małe zachmurzenie', desc: 'Pojedyncze obłoki, dużo słońca.' };
  if (val < 70) return { percent: val, label: 'Częściowe zachm.', desc: 'Słońce na przemian z chmurami.' };
  if (val < 90) return { percent: val, label: 'Duże zachmurzenie', desc: 'Niebo w większości przesłonięte chmurami.' };
  return { percent: val, label: 'Całkowite zachm.', desc: 'Jednolita, gęsta pokrywa chmur.' };
}

export function getSunArcProgress(sunriseIso?: string, sunsetIso?: string, utcOffsetSeconds = 0, now = Date.now()) {
  if (!sunriseIso || !sunsetIso) {
    return { progress: 0.5, isDay: true, countdown: 'Dzień', daylightStr: '--' };
  }
  const offsetMs = utcOffsetSeconds * 1000;
  const rise = forecastWallTime(sunriseIso) - offsetMs;
  const set = forecastWallTime(sunsetIso) - offsetMs;
  const isDay = now >= rise && now <= set;

  const daylightMs = Math.max(0, set - rise);
  const dHours = Math.floor(daylightMs / (1000 * 60 * 60));
  const dMins = Math.floor((daylightMs % (1000 * 60 * 60)) / (1000 * 60));
  const daylightStr = `${dHours}h ${dMins < 10 ? '0' : ''}${dMins}m`;

  if (isDay) {
    const progress = Math.max(0, Math.min(1, (now - rise) / Math.max(1, set - rise)));
    const diffMs = set - now;
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return { progress, isDay: true, countdown: `Zachód za ${hours}h ${mins}m`, daylightStr };
  }
  if (now < rise) {
    const diffMs = rise - now;
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return { progress: 0, isDay: false, countdown: `Wschód za ${hours}h ${mins}m`, daylightStr };
  }
  return { progress: 1, isDay: false, countdown: 'Noc', daylightStr };
}

export function getMoonPhase(date: Date = new Date()) {
  let year = date.getFullYear();
  let month = date.getMonth() + 1;
  const day = date.getDate();
  if (month < 3) {
    year--;
    month += 12;
  }
  const jd = 365.25 * year + 30.6 * month + day - 694039.09;
  let phase = (jd / 29.53058867) % 1;
  if (phase < 0) phase += 1;
  const illumination = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);

  if (phase < 0.03 || phase > 0.97) return { name: 'Nów', icon: '🌑', illumination };
  if (phase < 0.22) return { name: 'Przybywający sierp', icon: '🌒', illumination };
  if (phase < 0.28) return { name: 'Pierwsza kwadra', icon: '🌓', illumination };
  if (phase < 0.47) return { name: 'Przybywający garb', icon: '🌔', illumination };
  if (phase < 0.53) return { name: 'Pełnia', icon: '🌕', illumination };
  if (phase < 0.72) return { name: 'Ubywający garb', icon: '🌖', illumination };
  if (phase < 0.78) return { name: 'Ostatnia kwadra', icon: '🌗', illumination };
  return { name: 'Ubywający sierp', icon: '🌘', illumination };
}

export function selectPrecipLabelIndices(probs: (number | null)[], minProb = 35): Set<number> {
  const selected = new Set<number>();
  const qualifying: number[] = [];
  for (let i = 0; i < probs.length; i++) {
    const p = probs[i];
    if (p !== null && Number.isFinite(p) && p >= minProb) {
      qualifying.push(i);
    }
  }
  if (!qualifying.length) return selected;

  const isFarEnough = (idx: number) => {
    for (const chosen of selected) {
      if (Math.abs(chosen - idx) < 2) return false;
    }
    return true;
  };

  let maxIdx = qualifying[0];
  for (const idx of qualifying) {
    if ((probs[idx] ?? -Infinity) > (probs[maxIdx] ?? -Infinity)) {
      maxIdx = idx;
    }
  }
  selected.add(maxIdx);

  const localPeaks = qualifying
    .filter(idx => {
      const val = probs[idx] ?? -Infinity;
      const left = idx > 0 ? probs[idx - 1] : null;
      const right = idx < probs.length - 1 ? probs[idx + 1] : null;
      const leftVal = left !== null && Number.isFinite(left) ? left : -Infinity;
      const rightVal = right !== null && Number.isFinite(right) ? right : -Infinity;
      return val >= leftVal && val >= rightVal;
    })
    .sort((a, b) => (probs[b] ?? 0) - (probs[a] ?? 0) || a - b);

  for (const idx of localPeaks) {
    if (isFarEnough(idx)) selected.add(idx);
  }

  for (const idx of qualifying) {
    if (isFarEnough(idx)) selected.add(idx);
  }

  return selected;
}

export interface PressureTrend {
  direction: 'up' | 'down' | 'steady';
  label: string;
  delta: number;
}

export function getPressureTrend(
  pressures: (number | null | undefined)[] | undefined,
  currentIdx: number,
): PressureTrend | null {
  if (!pressures || currentIdx < 0 || currentIdx >= pressures.length) return null;
  const cur = pressures[currentIdx];
  if (cur == null || !Number.isFinite(cur)) return null;

  let ref: number | null = null;
  let isForward = false;

  for (const offset of [3, 2, 1]) {
    const idx = currentIdx - offset;
    if (idx >= 0) {
      const candidate = pressures[idx];
      if (candidate != null && Number.isFinite(candidate)) {
        ref = candidate;
        break;
      }
    }
  }

  if (ref === null) {
    for (const offset of [3, 2, 1]) {
      const idx = currentIdx + offset;
      if (idx < pressures.length) {
        const candidate = pressures[idx];
        if (candidate != null && Number.isFinite(candidate)) {
          ref = candidate;
          isForward = true;
          break;
        }
      }
    }
  }

  if (ref === null) return null;

  const rawDelta = isForward ? ref - cur : cur - ref;
  const delta = Math.round(rawDelta);
  if (rawDelta >= 1.5) return { direction: 'up', label: 'Rośnie', delta };
  if (rawDelta <= -1.5) return { direction: 'down', label: 'Spada', delta };
  return { direction: 'steady', label: 'Stabilne', delta };
}

export function formatCitySubtitle(
  location: Pick<SavedLocation, 'name' | 'source' | 'admin1' | 'country' | 'countryCode'>,
): string {
  if (location.source === 'gps' || location.source === 'last' || location.source === 'default') {
    return getLocationSourceLabel(location.source);
  }
  const stripped = (location.admin1 ?? '').replace(/^województwo\s+/i, '').trim();
  const cleaned = stripped ? stripped.charAt(0).toLocaleUpperCase('pl-PL') + stripped.slice(1) : '';
  if (!cleaned) return location.country || location.countryCode || '';
  if (cleaned.toLocaleLowerCase('pl-PL') === location.name.trim().toLocaleLowerCase('pl-PL')) {
    return location.country || location.countryCode || '';
  }
  return cleaned;
}

export function gpsDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

