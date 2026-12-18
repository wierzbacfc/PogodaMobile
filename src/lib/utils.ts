import type { DailyData, HourlyData } from './types';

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
  const idx = hourlyTimes.findIndex(t => t.startsWith(key));
  return idx >= 0 ? idx : 0;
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

export function getWindDirectionDetails(deg: number) {
  const dirs = [
    { short: 'N', pl: 'z północy', code: 'Pn' },
    { short: 'NE', pl: 'z płn.-wsch.', code: 'Pn-W' },
    { short: 'E', pl: 'ze wschodu', code: 'Wsch' },
    { short: 'SE', pl: 'z płd.-wsch.', code: 'Pd-W' },
    { short: 'S', pl: 'z południa', code: 'Pd' },
    { short: 'SW', pl: 'z płd.-zach.', code: 'Pd-Z' },
    { short: 'W', pl: 'z zachodu', code: 'Zach' },
    { short: 'NW', pl: 'z płn.-zach.', code: 'Pn-Z' },
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return { ...dirs[idx], deg: Math.round(deg) };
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
  const km = (m / 1000).toFixed(1).replace('.', ',');
  if (m >= 10000) return { km: '10+', label: 'Doskonała', color: '#34d399', advice: 'Idealna widoczność na drodze i w podróży.' };
  if (m >= 5000) return { km, label: 'Dobra', color: '#5eead4', advice: 'Warunki w pełni bezpieczne.' };
  if (m >= 2000) return { km, label: 'Umiarkowana', color: '#fcd34d', advice: 'Lekkie zamglenie w oddali.' };
  if (m >= 1000) return { km, label: 'Słaba (Zamglenie)', color: '#fb923c', advice: 'Zachowaj ostrożność podczas jazdy.' };
  return { km, label: 'Gęsta mgła', color: '#fb7185', advice: 'Bardzo trudne warunki widoczności na drodze.' };
}

export function getCloudCoverInfo(percent?: number) {
  const val = Math.min(100, Math.max(0, Math.round(percent ?? 0)));
  if (val < 15) return { percent: val, label: 'Bezchmurnie', desc: 'Czyste niebo z pełnym słońcem.' };
  if (val < 40) return { percent: val, label: 'Małe zachm.', desc: 'Pojedyncze obłoki, dużo przejaśnień.' };
  if (val < 70) return { percent: val, label: 'Częściowe zachm.', desc: 'Słońce na przemian z chmurami.' };
  if (val < 90) return { percent: val, label: 'Duże zachm.', desc: 'Niebo w większości przesłonięte chmurami.' };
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
