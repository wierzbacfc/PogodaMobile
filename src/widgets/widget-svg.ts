import type { WeatherKind, WidgetHourPoint, WidgetSnapshot } from '../lib/types';
import { getSmoothTempColor } from '../lib/utils';
import { getWeatherInfo, type WeatherIconType } from '../lib/weather-codes';
import { formatWidgetUpdatedLabel } from '../lib/widget-snapshot';
import { WIDGET_ICONS_3D } from './widget-icons-3d';

/* ═══════════════════════════════════════════════════════════════════════
   Widżety „Grafit 3D” (wariant B wybrany przez Operatora):
   • 1×1 — ciemne szkło: miasto + ↑max/↓min, ikona 3D, duża temperatura,
     „Odcz.” oraz pasek zakresu dnia z punktem „teraz”.
   • 4×2 — ciemna karta grafitowa od krawędzi do krawędzi: nagłówek z ikoną
     3D i temperaturą, AQI, 10 godzin, wykres temperatury + odczuwalnej,
     opady w mm, linia 0°C, legenda i „Teraz”.
   Tło wypełnia cały viewBox (0..360), a wykres i legenda biegną od krawędzi
   do krawędzi — bez wciętego panelu, który zawężał treść.
   ═══════════════════════════════════════════════════════════════════════ */

let uidSeq = 0;
const nextUid = () => `wg${(++uidSeq).toString(36)}`;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const esc = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/** Przybliżone obcinanie tekstu do szerokości wyrażonej w jednostkach viewBox. */
function fitText(str: string | null | undefined, maxUnits: number, fontSize: number, factor = 0.58): string {
  const text = String(str ?? '').trim();
  const maxChars = Math.max(3, Math.floor(maxUnits / (fontSize * factor)));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

const fmtTemp = (t: number | null | undefined): string =>
  t == null || !Number.isFinite(t) ? '–' : `${Math.round(t)}°`;

const fmtDay = (t: number | null | undefined, showPlus = false): string =>
  t == null || !Number.isFinite(t) ? '–' : `${showPlus && t > 0 ? '+' : ''}${Math.round(t)}°`;

const fmtMm = (mm: number): string => String(Number(mm.toFixed(1))).replace('.', ',');

const SHORT_HOUR = (h: WidgetHourPoint): string => String(h.hourLabel ?? '').slice(0, 5);

/* ───────────── aura pogodowa wariantu Grafit 3D ───────────── */
interface GrafitAura {
  glow: string;
  accent: string;
  glowA: number;
}

const GRAFIT_AURA: Record<WeatherKind, GrafitAura> = {
  sunny: { glow: '#ffd54f', accent: '#fde047', glowA: 0.46 },
  'clear-night': { glow: '#7c8cf8', accent: '#a5b4fc', glowA: 0.42 },
  partly: { glow: '#fbbf24', accent: '#fde047', glowA: 0.46 },
  'partly-night': { glow: '#818cf8', accent: '#a5b4fc', glowA: 0.42 },
  cloudy: { glow: '#b0bec5', accent: '#e2e8f0', glowA: 0.3 },
  'cloudy-night': { glow: '#78909c', accent: '#94a3b8', glowA: 0.28 },
  drizzle: { glow: '#38bdf8', accent: '#7dd3fc', glowA: 0.38 },
  rain: { glow: '#38bdf8', accent: '#7dd3fc', glowA: 0.36 },
  storm: { glow: '#c084fc', accent: '#d8b4fe', glowA: 0.4 },
  snow: { glow: '#bae6fd', accent: '#e0f2fe', glowA: 0.4 },
  fog: { glow: '#dbe4e8', accent: '#e2e8f0', glowA: 0.34 },
};

/* ───────────── skrócone nazwy stanu pogody (nagłówek 4×2) ───────────── */
const CONDITION_SHORT: Record<string, string> = {
  'Częściowe zachmurzenie': 'Częściowe chmury',
  'Głównie bezchmurnie': 'Głównie słonecznie',
  'Osadzająca się mgła': 'Gęsta mgła',
  'Umiarkowany deszcz': 'Umiarkowany deszcz',
  'Umiarkowana mżawka': 'Mżawka',
  'Lekkie opady śniegu': 'Lekki śnieg',
  'Umiarkowane opady śniegu': 'Śnieg',
  'Silne opady śniegu': 'Silny śnieg',
  'Umiarkowany przelotny deszcz': 'Przelotny deszcz',
};

const conditionShort = (label: string): string => CONDITION_SHORT[label] ?? label;

/* ───────────── przebieg krzywej ───────────── */
interface ChartPoint {
  x: number;
  y: number;
  val: number;
}

function splinePath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  const f = (n: number) => n.toFixed(2);
  if (pts.length === 1) return `M ${f(pts[0].x)} ${f(pts[0].y)}`;
  let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${f(c1x)} ${f(c1y)}, ${f(c2x)} ${f(c2y)}, ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

function tempBounds(hours: WidgetHourPoint[]): { lo: number; hi: number; minT: number; maxT: number } {
  const all: number[] = [];
  for (const h of hours) {
    if (h.temp != null) all.push(h.temp);
    if (h.feelsLike != null) all.push(h.feelsLike);
  }
  const minT = all.length ? Math.min(...all) : 0;
  const maxT = all.length ? Math.max(...all) : 10;
  const span = Math.max(4, maxT - minT);
  const pad = Math.max(1, span * 0.12);
  return { lo: minT - pad, hi: maxT + pad, minT, maxT };
}

/**
 * Ikony 3D (PNG jako data URL, obsługiwane przez AndroidSVG 1.4) —
 * każdy typ trafia do SVG tylko raz, jako <symbol> w <defs>, a wystąpienia
 * godzina po godzinie korzystają z <use>, co mocno zmniejsza rozmiar SVG.
 */
class IconSet3D {
  private readonly ids = new Map<WeatherIconType, string>();
  private readonly symbols: string[] = [];
  private readonly prefix: string;

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  private idFor(type: WeatherIconType): string {
    const existing = this.ids.get(type);
    if (existing) return existing;
    const id = `${this.prefix}ic${this.ids.size}`;
    this.ids.set(type, id);
    this.symbols.push(
      `<symbol id="${id}" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">` +
        `<image href="${WIDGET_ICONS_3D[type]}" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid meet"/>` +
        `</symbol>`,
    );
    return id;
  }

  use(type: WeatherIconType, x: number, y: number, w: number, h: number = w): string {
    return `<use href="#${this.idFor(type)}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"/>`;
  }

  defs(): string {
    return this.symbols.length ? `<defs>${this.symbols.join('')}</defs>` : '';
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   Mały widżet 1×1 — Grafit 3D
   ═══════════════════════════════════════════════════════════════════════ */
function buildGrafit1x1(s: WidgetSnapshot, boxH: number): string {
  const st = GRAFIT_AURA[s.weatherKind] ?? GRAFIT_AURA.partly;
  const id = nextUid();
  const icons = new IconSet3D(id);
  const icon = getWeatherInfo(s.weatherCode, s.isDay).iconType;
  const h = boxH;
  const H = h.toFixed(2);
  // Wyższy slot: treść (96 jednostek) wyśrodkowana w pionie. Szerszy niż wysoki
  // (h < 96): cała kompozycja proporcjonalnie zmniejszona, żeby nic nie ucięło.
  const scale = Math.min(1, h / 96);
  const contentTransform =
    scale < 1
      ? `translate(${((96 * (1 - scale)) / 2).toFixed(2)} 0) scale(${scale.toFixed(4)})`
      : `translate(0 ${((h - 96) / 2).toFixed(2)})`;

  const updatedInfo = formatWidgetUpdatedLabel(s.fetchedAt, s.updatedLabel);
  const hi = s.maxTemp != null ? `↑${fmtDay(s.maxTemp)}` : '';
  const lo = s.minTemp != null ? `↓${fmtDay(s.minTemp)}` : '';
  const longRange = hi.length + lo.length > 7;
  const cityFont = longRange ? 8.5 : 8.9;
  const hiLoFont = longRange ? 6.4 : 7.3;
  const hiLoGap = longRange ? 2 : 3;
  const hiLoW = (hi.length + lo.length) * hiLoFont * 0.55 + hiLoGap;
  const staleOffset = updatedInfo.isStale ? 6.5 : 0;
  const cityMax = 85 - 11 - hiLoW - 4 - staleOffset;
  const city = fitText(s.cityName, cityMax, cityFont, 0.58);

  const tv = fmtTemp(s.currentTemp);
  let bigFont: number;
  let bigY: number;
  let icoX: number;
  let icoY: number;
  let icoS: number;
  if (tv.length >= 4) {
    bigFont = 21.5;
    bigY = 62.5;
    icoX = 50;
    icoY = 22;
    icoS = 38;
  } else if (tv.startsWith('-')) {
    bigFont = 27.5;
    bigY = 62.5;
    icoX = 46.5;
    icoY = 19.5;
    icoS = 43;
  } else if (tv.length === 3) {
    bigFont = 25.5;
    bigY = 62.5;
    icoX = 48;
    icoY = 20;
    icoS = 42;
  } else {
    bigFont = 33;
    bigY = 62.5;
    icoX = 46;
    icoY = 19;
    icoS = 45;
  }
  const icoCx = icoX + icoS / 2;
  const icoCy = icoY + icoS / 2;

  // pasek zakresu dnia z punktem „teraz”
  const minT = s.minTemp;
  const maxT = s.maxTemp;
  const curT = s.currentTemp;
  let rangeGradient = '';
  let range = '';
  if (minT != null && maxT != null && curT != null) {
    const span = Math.max(1, maxT - minT);
    const k = clamp((curT - minT) / span, 0, 1);
    const bx = 11 + k * 74;
    const cLo = getSmoothTempColor(minT);
    const cHi = getSmoothTempColor(maxT);
    const cMid = getSmoothTempColor((minT + maxT) / 2);
    rangeGradient = `<linearGradient id="${id}r" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${cLo}"/><stop offset="50%" stop-color="${cMid}"/><stop offset="100%" stop-color="${cHi}"/>
    </linearGradient>`;
    range = `
    <rect x="11" y="84" width="74" height="4.6" rx="2.3" fill="rgba(255,255,255,0.11)"/>
    <rect x="11" y="84" width="74" height="4.6" rx="2.3" fill="url(#${id}r)"/>
    <circle cx="${bx.toFixed(2)}" cy="86.3" r="7.2" fill="${rgba(st.glow, 0.24)}"/>
    <circle cx="${bx.toFixed(2)}" cy="86.3" r="4.2" fill="#ffffff" stroke="rgba(6,14,20,0.62)" stroke-width="1.4"/>`;
  }

  const body = `<defs>
    <linearGradient id="${id}b" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#24323b"/><stop offset="48%" stop-color="#162026"/><stop offset="100%" stop-color="#0b1216"/>
    </linearGradient>
    <radialGradient id="${id}g" cx="84%" cy="16%" r="74%">
      <stop offset="0%" stop-color="${st.glow}" stop-opacity="${(st.glowA + 0.06).toFixed(2)}"/>
      <stop offset="50%" stop-color="${st.glow}" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="${st.glow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}u" cx="4%" cy="102%" r="70%">
      <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}s" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.12"/>
      <stop offset="32%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    ${rangeGradient}
    <clipPath id="${id}c"><rect x="0" y="0" width="96" height="${H}" rx="23"/></clipPath>
  </defs>
  <rect x="0" y="0" width="96" height="${H}" rx="23" fill="url(#${id}b)"/>
  <g clip-path="url(#${id}c)">
    <rect x="0" y="0" width="96" height="${H}" fill="url(#${id}g)"/>
    <rect x="0" y="0" width="96" height="${H}" fill="url(#${id}u)"/>
    <rect x="0" y="0" width="96" height="${H}" fill="url(#${id}s)"/>
  </g>
  <g transform="${contentTransform}">
    ${updatedInfo.isStale ? `<circle cx="13.5" cy="13.2" r="2.3" fill="#fbbf24"/>` : ''}
    <text x="${updatedInfo.isStale ? '18.5' : '11'}" y="16.5" fill="${updatedInfo.isStale ? '#fde68a' : '#ffffff'}" font-family="sans-serif" font-size="${cityFont}" font-weight="700">${esc(city)}</text>
    <text x="85" y="16.5" text-anchor="end" font-family="sans-serif" font-size="${hiLoFont}" font-weight="700"><tspan fill="${st.accent}">${esc(hi)}</tspan><tspan dx="${hiLoGap}" fill="rgba(255,255,255,0.56)">${esc(lo)}</tspan></text>
    <ellipse cx="${icoCx.toFixed(1)}" cy="${icoCy.toFixed(1)}" rx="${(icoS * 0.5).toFixed(1)}" ry="${(icoS * 0.46).toFixed(1)}" fill="${rgba(st.glow, 0.18)}"/>
    ${icons.use(icon, icoX, icoY, icoS)}
    <text x="10" y="${bigY}" fill="#ffffff" font-family="sans-serif" font-size="${bigFont}" font-weight="800">${esc(tv)}</text>
    <text x="11.5" y="74.8" fill="rgba(255,255,255,0.62)" font-family="sans-serif" font-size="8.2" font-weight="600">Odcz. ${esc(fmtTemp(s.feelsLike))}</text>
    ${range}
  </g>
  <rect x="0.65" y="0.65" width="94.7" height="${(h - 1.3).toFixed(2)}" rx="22.35" fill="none" stroke="rgba(255,255,255,0.13)" stroke-width="1.3"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="${H}" viewBox="0 0 96 ${H}">
  ${icons.defs()}
  ${body}
</svg>`;
}

/* ═══════════════════════════════════════════════════════════════════════
   Duży widżet 4×2 — Grafit 3D (pełnokrwista karta 0..360 + pas wykresu)
   ═══════════════════════════════════════════════════════════════════════ */
function buildGrafit4x2(s: WidgetSnapshot, VH: number): string {
  const st = GRAFIT_AURA[s.weatherKind] ?? GRAFIT_AURA.partly;
  const id = nextUid();
  const icons = new IconSet3D(id);
  const VW = 360;
  const VHs = VH.toFixed(2);
  const hours = s.hours.slice(0, 10);
  const count = hours.length;

  const hs = clamp(VH / 204, 0.84, 1.06);
  const headerH = 64 * hs;
  const deckTop = headerH + 4;
  const deckH = VH - deckTop;
  const kd = deckH / 132;
  const fs = clamp(kd, 0.82, 1.22);
  const row = (r: number) => deckTop + r * kd;
  const hy = (v: number) => v * hs;

  const heroIcon = getWeatherInfo(s.weatherCode, s.isDay).iconType;
  const tempNow = fmtTemp(s.currentTemp);
  const iconSize = 62 * clamp(hs, 0.82, 1);
  const iconX = 6;
  const iconY = Math.max(1, (headerH - iconSize) / 2);
  const tempFont = 40 * clamp(hs, 0.9, 1.02) * (tempNow.length >= 4 ? 0.86 : 1);
  const tempX = iconX + iconSize + 2.5;
  const tempBase = Math.min(headerH - 3, hy(46.5));

  const textW = (str: unknown, font: number): number => {
    let w = 0;
    for (const ch of String(str ?? '')) {
      if (ch === '°') w += 0.4 * font;
      else if (ch === '-' || ch === '−') w += 0.36 * font;
      else if (ch === ' ') w += 0.28 * font;
      else if (ch === '.' || ch === ',' || ch === ':') w += 0.27 * font;
      else if (ch === '·' || ch === '/') w += 0.34 * font;
      else w += 0.58 * font;
    }
    return w;
  };
  const truncToWidth = (str: unknown, maxW: number, font: number): string => {
    const chars = [...String(str ?? '').trim()];
    let out = '';
    for (const ch of chars) {
      if (textW(out + ch + '…', font) > maxW) break;
      out += ch;
    }
    return `${out.trimEnd()}…`;
  };
  const fitLine = (str: unknown, maxW: number, font: number, minFont: number): { text: string; font: number } => {
    const text = String(str ?? '').trim();
    const w = textW(text, font);
    if (w <= maxW) return { text, font };
    const scaled = font * (maxW / w);
    if (scaled >= minFont) return { text, font: scaled };
    if (textW(text, minFont) <= maxW) return { text, font: minFont };
    return { text: truncToWidth(text, maxW, minFont), font: minFont };
  };
  const textX = tempX + Math.max(56, textW(tempNow, tempFont) + 10);

  const updatedInfo = formatWidgetUpdatedLabel(s.fetchedAt, s.updatedLabel);
  const cityFont = 14.2 * clamp(hs, 0.9, 1.02);
  const timeFont = (updatedInfo.isStale ? 9.2 : 10) * clamp(hs, 0.9, 1);
  const cityTimeMax = 282 - textX;
  const timeW = textW(updatedInfo.text, timeFont) + 6;
  const city = fitText(s.cityName, Math.max(30, cityTimeMax - timeW), cityFont, 0.56);

  const condBase = 10.6 * clamp(hs, 0.9, 1.02);
  const subBase = 9 * clamp(hs, 0.9, 1);
  const noteFont = 8.8 * clamp(hs, 0.9, 1);
  const note = fitText(s.secondaryNote, 104, noteFont, 0.56);
  const noteW = textW(note, noteFont);
  const leftMax = Math.max(70, 348 - noteW - 10 - textX);
  const condLine = fitLine(conditionShort(s.conditionLabel), leftMax, condBase, 8.4);
  const condFont = condLine.font;
  const cond = condLine.text;

  const feels = fmtTemp(s.feelsLike);
  const mmText =
    s.minTemp != null && s.maxTemp != null ? `${fmtDay(s.minTemp)} / ${fmtDay(s.maxTemp)}` : '';
  const subLine = fitLine(`Odcz. ${feels}${mmText ? ` · ${mmText}` : ''}`, leftMax, subBase, 7.6);
  const subFont = subLine.font;
  const subline = subLine.text;

  // prawy górny róg: chip AQI
  const chipH = 19 * clamp(hs, 0.86, 1);
  const chipW = 60;
  const chipX = 348 - chipW;
  const chipY = hy(8);
  const aqiText = s.aqi != null ? `AQI ${Math.round(s.aqi)}` : '';
  const aqiColor = s.aqiColor ?? '#fbbf24';
  const chip = aqiText
    ? `<rect x="${chipX.toFixed(1)}" y="${chipY.toFixed(1)}" width="${chipW}" height="${chipH.toFixed(1)}" rx="${(chipH / 2).toFixed(1)}" fill="rgba(0,0,0,0.34)" stroke="rgba(255,255,255,0.20)" stroke-width="0.9"/>
       <circle cx="${(chipX + 11.5).toFixed(1)}" cy="${(chipY + chipH / 2).toFixed(1)}" r="2.7" fill="${aqiColor}"/>
       <text x="${(chipX + 18).toFixed(1)}" y="${(chipY + chipH / 2 + 3.2).toFixed(1)}" fill="${aqiColor}" font-family="sans-serif" font-size="${(9.4 * clamp(hs, 0.9, 1)).toFixed(2)}" font-weight="800">${esc(aqiText)}</text>`
    : '';

  const header = `
    <ellipse cx="${(iconX + iconSize / 2).toFixed(1)}" cy="${hy(34).toFixed(1)}" rx="${(30 * hs).toFixed(1)}" ry="${(27 * hs).toFixed(1)}" fill="${rgba(st.glow, 0.17)}"/>
    ${icons.use(heroIcon, iconX, iconY, iconSize)}
    <text x="${tempX.toFixed(1)}" y="${tempBase.toFixed(1)}" fill="#ffffff" font-family="sans-serif" font-size="${tempFont.toFixed(2)}" font-weight="800">${esc(tempNow)}</text>
    <text x="${textX.toFixed(1)}" y="${hy(23).toFixed(1)}" fill="#ffffff" font-family="sans-serif" font-size="${cityFont.toFixed(2)}" font-weight="700">${esc(city)}<tspan dx="6" fill="${updatedInfo.isStale ? '#fbbf24' : 'rgba(255,255,255,0.62)'}" font-size="${timeFont.toFixed(2)}" font-weight="${updatedInfo.isStale ? '700' : '600'}">${esc(updatedInfo.text)}</tspan></text>
    <text x="${textX.toFixed(1)}" y="${hy(39.2).toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${condFont.toFixed(2)}" font-weight="600">${esc(cond)}</text>
    <text x="${textX.toFixed(1)}" y="${hy(53).toFixed(1)}" fill="rgba(255,255,255,0.66)" font-family="sans-serif" font-size="${subFont.toFixed(2)}" font-weight="600">${esc(subline)}</text>
    ${chip}
    ${note ? `<text x="348" y="${hy(53).toFixed(1)}" text-anchor="end" fill="rgba(255,255,255,0.74)" font-family="sans-serif" font-size="${noteFont.toFixed(2)}" font-weight="600">${esc(note)}</text>` : ''}
  `;

  /* ── wykres ── */
  let chart = '';
  if (count >= 2) {
    const xStart = 26;
    const { lo, hi } = tempBounds(hours);
    const hasZero = lo < 0 && hi > 0;
    const xEnd = hasZero ? 320 : 334;
    const step = (xEnd - xStart) / (count - 1);
    const xs = hours.map((_, i) => xStart + i * step);
    const yTop = row(58);
    const yBot = row(76);
    const mapY = (t: number) => yBot - ((t - lo) / (hi - lo)) * (yBot - yTop);

    const tempPts: ChartPoint[] = [];
    const feelsPts: ChartPoint[] = [];
    hours.forEach((h, i) => {
      if (h.temp != null) tempPts.push({ x: xs[i], y: mapY(h.temp), val: h.temp });
      if (h.feelsLike != null) feelsPts.push({ x: xs[i], y: mapY(h.feelsLike), val: h.feelsLike });
    });

    const areaBase = row(80);
    const tempPath = splinePath(tempPts);
    const feelsPath = splinePath(feelsPts);
    const areaPath =
      tempPts.length >= 2
        ? `${tempPath} L ${tempPts[tempPts.length - 1].x.toFixed(2)} ${areaBase.toFixed(2)} L ${tempPts[0].x.toFixed(2)} ${areaBase.toFixed(2)} Z`
        : '';
    const c0 = getSmoothTempColor(tempPts[0]?.val ?? 0);
    const c1 = getSmoothTempColor(tempPts[Math.floor(tempPts.length / 2)]?.val ?? 0);
    const c2 = getSmoothTempColor(tempPts[tempPts.length - 1]?.val ?? 0);

    const nowCol = `<rect x="${(xs[0] - 15).toFixed(1)}" y="${row(1).toFixed(1)}" width="30" height="${(row(104) - row(1)).toFixed(1)}" rx="12" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.09)" stroke-width="0.8"/>`;

    const grid = xs
      .map((x, i) =>
        i % 2 === 0
          ? `<line x1="${x.toFixed(1)}" y1="${row(16).toFixed(1)}" x2="${x.toFixed(1)}" y2="${row(103).toFixed(1)}" stroke="rgba(255,255,255,${i === 0 ? '0.20' : '0.06'})" stroke-width="1" ${i === 0 ? 'stroke-dasharray="2.5 2.5"' : ''}/>`
          : '',
      )
      .join('');

    let zero = '';
    if (hasZero) {
      const y0 = mapY(0);
      zero = `<line x1="13" y1="${y0.toFixed(1)}" x2="323" y2="${y0.toFixed(1)}" stroke="rgba(199,210,254,0.38)" stroke-width="1" stroke-dasharray="3 3"/>
        <text x="346" y="${(y0 + 2.8 * fs).toFixed(1)}" text-anchor="end" fill="rgba(199,210,254,0.86)" font-family="sans-serif" font-size="${(8.2 * fs).toFixed(2)}" font-weight="700">0°C</text>`;
    }

    const pillH = 18 * clamp(fs, 0.9, 1.08);
    const hourRow = hours
      .map((h, i) => {
        if (i === 0) {
          return `<rect x="${(xs[i] - 17.5).toFixed(1)}" y="${(row(10) - pillH / 2).toFixed(1)}" width="35" height="${pillH.toFixed(1)}" rx="${(pillH / 2).toFixed(1)}" fill="${st.accent}"/>
          <text x="${xs[i].toFixed(1)}" y="${(row(10) + 3.1 * fs).toFixed(1)}" text-anchor="middle" fill="#0a1622" font-family="sans-serif" font-size="${(8.8 * fs).toFixed(2)}" font-weight="800">Teraz</text>`;
        }
        return `<text x="${xs[i].toFixed(1)}" y="${(row(10) + 3.3 * fs).toFixed(1)}" text-anchor="middle" fill="rgba(255,255,255,0.60)" font-family="sans-serif" font-size="${(9.4 * fs).toFixed(2)}" font-weight="700">${esc(SHORT_HOUR(h))}</text>`;
      })
      .join('');

    const iconSz = clamp(27 * kd, 21, 32);
    const hourIcons = hours
      .map((h, i) =>
        icons.use(getWeatherInfo(h.weatherCode, h.isDay).iconType, xs[i] - iconSz / 2, row(32) - iconSz / 2, iconSz),
      )
      .join('');

    const rainBottom = row(103);
    const maxMm = Math.max(1.5, ...hours.map((h) => h.precipMm ?? 0));
    let hasRain = false;
    const rain = hours
      .map((h, i) => {
        const mm = h.precipMm ?? 0;
        if (mm < 0.1) return '';
        hasRain = true;
        const bh = Math.max(3.5, (mm / maxMm) * 15 * kd);
        const by = rainBottom - bh;
        return `<rect x="${(xs[i] - 8).toFixed(1)}" y="${by.toFixed(1)}" width="16" height="${bh.toFixed(1)}" rx="3.2" fill="url(#${id}rain)"/>
          <text x="${xs[i].toFixed(1)}" y="${(by - 2.6 * fs).toFixed(1)}" text-anchor="middle" fill="#bae6fd" font-family="sans-serif" font-size="${(8.2 * fs).toFixed(2)}" font-weight="700">${esc(fmtMm(mm))}</text>`;
      })
      .join('');

    const tempLabels = tempPts
      .map(
        (p) =>
          `<text x="${p.x.toFixed(1)}" y="${(p.y - 5.6 * fs).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="${(10.2 * fs).toFixed(2)}" font-weight="800">${esc(fmtTemp(p.val))}</text>`,
      )
      .join('');

    const firstDot = tempPts[0]
      ? `<circle cx="${tempPts[0].x.toFixed(1)}" cy="${tempPts[0].y.toFixed(1)}" r="${(4.2 * fs).toFixed(2)}" fill="#ffffff" stroke="${rgba(st.glow, 0.92)}" stroke-width="1.6"/>`
      : '';

    const legY = row(124.5);
    const legFont = 8.9 * fs;
    const legColor = 'rgba(255,255,255,0.82)';
    const legend = `
      <line x1="16" y1="${row(107.5).toFixed(1)}" x2="344" y2="${row(107.5).toFixed(1)}" stroke="rgba(255,255,255,0.10)" stroke-width="0.8"/>
      <line x1="22" y1="${(legY - 2.8).toFixed(1)}" x2="33" y2="${(legY - 2.8).toFixed(1)}" stroke="${st.accent}" stroke-width="2.4" stroke-linecap="round"/>
      <text x="37" y="${legY.toFixed(1)}" fill="${legColor}" font-family="sans-serif" font-size="${legFont.toFixed(2)}" font-weight="600">Temp</text>
      <line x1="82" y1="${(legY - 2.8).toFixed(1)}" x2="96" y2="${(legY - 2.8).toFixed(1)}" stroke="rgba(224,242,254,0.86)" stroke-width="1.8" stroke-dasharray="3.2 2.6" stroke-linecap="round"/>
      <text x="100" y="${legY.toFixed(1)}" fill="${legColor}" font-family="sans-serif" font-size="${legFont.toFixed(2)}" font-weight="600">Odcz. ${esc(feels)}</text>
      ${
        hasRain
          ? `<rect x="172" y="${(legY - 7.2).toFixed(1)}" width="7.6" height="6.4" rx="1.8" fill="#38bdf8"/>
             <text x="183" y="${legY.toFixed(1)}" fill="${legColor}" font-family="sans-serif" font-size="${legFont.toFixed(2)}" font-weight="600">Opad (mm)</text>`
          : ''
      }
      ${s.sunEventLabel ? `<text x="344" y="${legY.toFixed(1)}" text-anchor="end" fill="rgba(255,255,255,0.78)" font-family="sans-serif" font-size="${legFont.toFixed(2)}" font-weight="600">${esc(fitText(s.sunEventLabel, 94, legFont, 0.56))}</text>` : ''}
    `;

    chart = `
      <defs>
        <linearGradient id="${id}line" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${c0}"/><stop offset="50%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
        <linearGradient id="${id}area" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${c0}" stop-opacity="0.28"/><stop offset="100%" stop-color="${c2}" stop-opacity="0.02"/>
        </linearGradient>
        <linearGradient id="${id}rain" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.95"/><stop offset="100%" stop-color="#0284c7" stop-opacity="0.35"/>
        </linearGradient>
      </defs>
      ${nowCol}
      ${grid}
      ${zero}
      ${areaPath ? `<path d="${areaPath}" fill="url(#${id}area)"/>` : ''}
      ${feelsPath ? `<path d="${feelsPath}" fill="none" stroke="rgba(224,242,254,0.78)" stroke-width="1.6" stroke-dasharray="4 3.2" stroke-linecap="round"/>` : ''}
      ${tempPath ? `<path d="${tempPath}" fill="none" stroke="url(#${id}line)" stroke-width="2.8" stroke-linecap="round"/>` : ''}
      ${firstDot}
      ${tempLabels}
      ${rain}
      ${hourRow}
      ${hourIcons}
      ${legend}
    `;
  } else {
    chart = `<text x="180" y="${row(66).toFixed(1)}" text-anchor="middle" fill="rgba(255,255,255,0.8)" font-family="sans-serif" font-size="${(12 * fs).toFixed(2)}" font-weight="600">Dotknij widżet, aby pobrać prognozę</text>`;
  }

  const body = `<defs>
    <linearGradient id="${id}bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#232f37"/><stop offset="50%" stop-color="#161f25"/><stop offset="100%" stop-color="#0c1317"/>
    </linearGradient>
    <radialGradient id="${id}gl" cx="86%" cy="4%" r="64%">
      <stop offset="0%" stop-color="${st.glow}" stop-opacity="${(st.glowA + 0.08).toFixed(2)}"/>
      <stop offset="50%" stop-color="${st.glow}" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="${st.glow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}acc" cx="3%" cy="102%" r="58%">
      <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}sheen" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.075"/><stop offset="24%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="${id}clip"><rect x="0" y="0" width="${VW}" height="${VHs}" rx="26"/></clipPath>
  </defs>
  <rect x="0" y="0" width="${VW}" height="${VHs}" rx="26" fill="#121a1f"/>
  <g clip-path="url(#${id}clip)">
    <rect x="0" y="0" width="${VW}" height="${VHs}" fill="url(#${id}bg)"/>
    <rect x="0" y="0" width="${VW}" height="${VHs}" fill="url(#${id}gl)"/>
    <rect x="0" y="0" width="${VW}" height="${VHs}" fill="url(#${id}acc)"/>
    <rect x="0" y="0" width="${VW}" height="${VHs}" fill="url(#${id}sheen)"/>
    <rect x="0" y="${deckTop.toFixed(2)}" width="${VW}" height="${Math.max(0, VH - deckTop).toFixed(2)}" fill="rgba(0,0,0,0.20)"/>
    <line x1="0" y1="${deckTop.toFixed(2)}" x2="${VW}" y2="${deckTop.toFixed(2)}" stroke="rgba(255,255,255,0.11)" stroke-width="1"/>
    ${header}
    ${chart}
  </g>
  <rect x="0.7" y="0.7" width="${(VW - 1.4).toFixed(2)}" height="${(VH - 1.4).toFixed(2)}" rx="25.3" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.4"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${VW}" height="${VHs}" viewBox="0 0 ${VW} ${VHs}">
  ${icons.defs()}
  ${body}
</svg>`;
}

/**
 * Widget 1×1 „Grafit 3D” (dawniej Żywa ikona):
 * ciemne szkło wypełniające cały slot, miasto z zakresem ↑max/↓min, ikona 3D,
 * duża temperatura, odczuwalna i pasek zakresu dnia z punktem „teraz”.
 * Wysokość viewBox wynika z rzeczywistego stosunku boków slotu (WidgetInfo),
 * dzięki czemu zawartość nie jest listwkowana.
 */
export function buildWidget1x1Svg(
  snapshot: WidgetSnapshot,
  widgetWidth?: number,
  widgetHeight?: number,
): string {
  const boxH =
    widgetWidth && widgetHeight && widgetWidth > 0 && widgetHeight > 0
      ? Math.min(220, Math.max(64, (96 * widgetHeight) / widgetWidth))
      : 96;
  return buildGrafit1x1(snapshot, boxH);
}

/**
 * Widget 4×2 „Grafit 3D” (Wykres godzinowy):
 * ciemna karta grafitowa od krawędzi do krawędzi — nagłówek (ikona 3D, temperatura,
 * miasto z czasem aktualizacji, stan, odczuwalna z zakresem dobowym, AQI, porywy),
 * 10 godzin z ikonami 3D, wykres temperatury z przebiegiem odczuwalnej, opady mm,
 * linia 0°C i legenda na pełnej szerokości. Wysokość viewBox (360 × VH) wynika
 * z rzeczywistego stosunku boków slotu (WidgetInfo).
 */
export function buildWidget4x2Svg(
  snapshot: WidgetSnapshot,
  widgetWidth?: number,
  widgetHeight?: number,
): string {
  const VW = 360;
  const VH =
    widgetWidth && widgetHeight && widgetWidth > 0 && widgetHeight > 0
      ? Math.min(640, Math.max(120, (VW * widgetHeight) / widgetWidth))
      : 204;
  return buildGrafit4x2(snapshot, VH);
}
