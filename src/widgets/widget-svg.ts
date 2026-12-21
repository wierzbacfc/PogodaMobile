import { buildGlassIconSvgInner } from '../icons/GlassWeatherIcons';
import type { WidgetHourPoint, WidgetSnapshot } from '../lib/types';
import {
  escapeXml,
  formatMm,
  formatTemp,
  formatVisibilityKm,
  getSmoothTempColor,
  getSmoothWindColor,
  getSvgSpline,
} from '../lib/utils';
import { getWeatherInfo, WEATHER_PALETTES, type WeatherIconType } from '../lib/weather-codes';

function buildMiniHourSymbol(iconType: WeatherIconType, cx: number, cy: number): string {
  switch (iconType) {
    case 'Sun':
      return `<circle cx="${cx}" cy="${cy}" r="4" fill="#fde047" />`;
    case 'Moon':
      return `<path d="M${cx + 3} ${cy + 2.8} a3.8 3.8 0 0 1 -4.6 -4.6 a3.8 3.8 0 1 0 4.6 4.6 z" fill="#e0e7ff" />`;
    case 'CloudSun':
      return `<circle cx="${cx + 2.5}" cy="${cy - 2}" r="2.8" fill="#fde047" />
        <rect x="${cx - 5.5}" y="${cy - 1}" width="10" height="4.8" rx="2.4" fill="rgba(255,255,255,0.9)" />`;
    case 'CloudMoon':
      return `<circle cx="${cx + 2.5}" cy="${cy - 2}" r="2.6" fill="#c7d2fe" />
        <rect x="${cx - 5.5}" y="${cy - 1}" width="10" height="4.8" rx="2.4" fill="rgba(226,232,240,0.85)" />`;
    case 'CloudDrizzle':
      return `<rect x="${cx - 5.5}" y="${cy - 3}" width="11" height="4.8" rx="2.4" fill="rgba(226,232,240,0.9)" />
        <circle cx="${cx}" cy="${cy + 4.2}" r="1.3" fill="#38bdf8" />`;
    case 'CloudRain':
      return `<rect x="${cx - 5.5}" y="${cy - 3}" width="11" height="4.8" rx="2.4" fill="#dbeafe" />
        <line x1="${cx - 2}" y1="${cy + 2.8}" x2="${cx - 3}" y2="${cy + 5.8}" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round" />
        <line x1="${cx + 2.2}" y1="${cy + 2.8}" x2="${cx + 1.2}" y2="${cy + 5.8}" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round" />`;
    case 'CloudLightning':
      return `<rect x="${cx - 5.5}" y="${cy - 3}" width="11" height="4.8" rx="2.4" fill="#cbd5e1" />
        <polygon points="${cx + 1},${cy + 1.5} ${cx - 2},${cy + 4.8} ${cx + 0.5},${cy + 4.8} ${cx - 1},${cy + 7.5} ${cx + 3},${cy + 3.6} ${cx + 0.8},${cy + 3.6}" fill="#fde047" />`;
    case 'Snowflake':
      return `<rect x="${cx - 5.5}" y="${cy - 3}" width="11" height="4.8" rx="2.4" fill="#e0f2fe" />
        <circle cx="${cx - 2}" cy="${cy + 4.2}" r="1.2" fill="#ffffff" />
        <circle cx="${cx + 2}" cy="${cy + 4.2}" r="1.2" fill="#ffffff" />`;
    case 'CloudFog':
      return `<line x1="${cx - 5}" y1="${cy - 2}" x2="${cx + 4}" y2="${cy - 2}" stroke="#f1f5f9" stroke-width="1.6" stroke-linecap="round" />
        <line x1="${cx - 3.5}" y1="${cy + 1}" x2="${cx + 5.5}" y2="${cy + 1}" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round" />
        <line x1="${cx - 4.5}" y1="${cy + 4}" x2="${cx + 3.5}" y2="${cy + 4}" stroke="#94a3b8" stroke-width="1.6" stroke-linecap="round" />`;
    case 'Cloud':
    default:
      return `<rect x="${cx - 5.5}" y="${cy - 2}" width="11" height="5" rx="2.5" fill="rgba(226,232,240,0.85)" />`;
  }
}

/**
 * Widget 1x1 "Żywa ikona" SVG:
 * - Dynamic background color matching current weather
 * - Modern frosted-glass weather icon
 * - Crisp bold temperature (NO city name)
 * - Optional short alert tag only when raining or foggy
 *
 * The viewBox adapts to the real launcher slot (widgetWidth × widgetHeight in dp),
 * so the SVG fills the whole widget cell without letterboxing.
 */
export function buildWidget1x1Svg(
  snapshot: WidgetSnapshot,
  widgetWidth?: number,
  widgetHeight?: number,
): string {
  const palette = WEATHER_PALETTES[snapshot.weatherKind] ?? WEATHER_PALETTES.partly;
  const { iconType } = getWeatherInfo(snapshot.weatherCode, snapshot.isDay);
  const iconInner = buildGlassIconSvgInner(iconType, `w1_${snapshot.weatherKind}`);

  const boxH =
    widgetWidth && widgetHeight && widgetWidth > 0 && widgetHeight > 0
      ? Math.min(220, Math.max(64, (96 * widgetHeight) / widgetWidth))
      : 96;
  const boxHStr = boxH.toFixed(2);
  const yOff = (boxH - 96) / 2;

  const tempStr = formatTemp(snapshot.currentTemp);
  let extraBadge = '';
  if (snapshot.isFogNow && snapshot.visibilityM !== null) {
    extraBadge = formatVisibilityKm(snapshot.visibilityM).replace(' km', ' km');
  } else if ((snapshot.precipProbNow ?? 0) >= 40) {
    extraBadge = `${Math.round(snapshot.precipProbNow!)}%`;
  }

  const iconY = extraBadge ? 8 : 11;
  const iconSize = extraBadge ? 44 : 48;
  const iconX = (96 - iconSize) / 2;
  const tempY = extraBadge ? 74 : 81;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="${boxHStr}" viewBox="0 0 96 ${boxHStr}">
  <defs>
    <linearGradient id="bg1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.widgetGradient[0]}" />
      <stop offset="55%" stop-color="${palette.widgetGradient[1]}" />
      <stop offset="100%" stop-color="${palette.widgetGradient[2]}" />
    </linearGradient>
    <radialGradient id="glow1" cx="82%" cy="14%" r="65%">
      <stop offset="0%" stop-color="${palette.widgetGlow}" stop-opacity="0.52" />
      <stop offset="55%" stop-color="${palette.widgetGlow}" stop-opacity="0.12" />
      <stop offset="100%" stop-color="${palette.widgetGlow}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="glassSheen1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28" />
      <stop offset="38%" stop-color="#ffffff" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>
  </defs>

  <rect x="0" y="0" width="96" height="${boxHStr}" rx="24" fill="url(#bg1)" />
  <rect x="0" y="0" width="96" height="${boxHStr}" rx="24" fill="url(#glow1)" />
  <rect x="0" y="0" width="96" height="${boxHStr}" rx="24" fill="url(#glassSheen1)" />
  <rect x="0.75" y="0.75" width="94.5" height="${(boxH - 1.5).toFixed(2)}" rx="23.25" fill="none" stroke="${palette.borderColor}" stroke-width="1.5" />

  <g transform="translate(0 ${yOff.toFixed(2)})">
    <svg x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" viewBox="0 0 64 64">
      ${iconInner}
    </svg>

    <text x="48" y="${tempY}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="${extraBadge ? 25 : 27}" font-weight="800">${escapeXml(tempStr)}</text>
    ${
      extraBadge
        ? `<text x="48" y="88" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="sans-serif" font-size="10.5" font-weight="700">${escapeXml(extraBadge)}</text>`
        : ''
    }
  </g>
</svg>`;
}

/**
 * Widget 4x2 "Wykres godzinowy" SVG:
 * - Dynamic weather background matching current weather, full-bleed in the real widget slot
 * - Compact header (icon, temp, city, update time, feels-like, min/max, status pill, AQI)
 * - Seamless 10-hour chart (no boxy tiles):
 *   - Hourly mini symbols
 *   - Smooth temperature curve + numbers
 *   - Dashed apparent temperature (feels-like) curve on the exact same temperature scale
 *   - Precipitation mm bars and/or fog visibility columns
 *   - Color-coded wind speed row (km/h)
 *   - Hour axis + compact legend
 *
 * The SVG viewBox matches the widget's actual width:height ratio (from Android's
 * WidgetInfo) so the card fills the field edge to edge. The header and legend keep
 * a fixed height and the chart stretches vertically with the slot.
 */
export function buildWidget4x2Svg(
  snapshot: WidgetSnapshot,
  widgetWidth?: number,
  widgetHeight?: number,
): string {
  const palette = WEATHER_PALETTES[snapshot.weatherKind] ?? WEATHER_PALETTES.partly;
  const { iconType } = getWeatherInfo(snapshot.weatherCode, snapshot.isDay);
  const heroIcon = buildGlassIconSvgInner(iconType, `w4_${snapshot.weatherKind}`);

  // Virtual viewBox width stays 360 like the reference design; height follows the real slot ratio.
  const VW = 360;
  const VH =
    widgetWidth && widgetHeight && widgetWidth > 0 && widgetHeight > 0
      ? Math.min(640, Math.max(120, (VW * widgetHeight) / widgetWidth))
      : 204;
  const VHStr = VH.toFixed(2);

  // Reference design was 360x204 with the chart surface at y=51..197 (height 146).
  const CHART_TOP = 51;
  const REF_CHART_H = 146;
  const chartBottom = VH - 7;
  const chartH = chartBottom - CHART_TOP;
  const k = chartH / REF_CHART_H;
  // Keep labels readable on normal slots; shrink them only when the slot is shorter than ~4x2.
  const fs = k < 0.78 ? Math.max(0.5, k / 0.78) : 1;
  const chartY = (refY: number) => CHART_TOP + (refY - CHART_TOP) * k;

  const hours: WidgetHourPoint[] = snapshot.hours.slice(0, 10);
  const count = hours.length;

  const tempNow = formatTemp(snapshot.currentTemp);
  const feelsNow = formatTemp(snapshot.feelsLike);
  const minMax =
    snapshot.minTemp !== null && snapshot.maxTemp !== null
      ? `${formatTemp(snapshot.minTemp)}/${formatTemp(snapshot.maxTemp)}`
      : '';
  const subline = `Odcz. ${feelsNow}${minMax ? ` · ${minMax}` : ''}`;

  // Compute chart coordinates if we have hourly points
  let chartContent = '';
  let hasRain = false;
  let hasFog = false;

  if (count >= 2) {
    const xStart = 22;
    const xEnd = 338;
    const stepX = (xEnd - xStart) / (count - 1);
    const xs = hours.map((_, idx) => xStart + idx * stepX);

    const allTemps: number[] = [];
    for (const h of hours) {
      if (h.temp !== null) allTemps.push(h.temp);
      if (h.feelsLike !== null) allTemps.push(h.feelsLike);
    }
    const minT = allTemps.length ? Math.min(...allTemps) : 0;
    const maxT = allTemps.length ? Math.max(...allTemps) : 10;
    const spanT = Math.max(4, maxT - minT);
    const padT = Math.max(1, spanT * 0.12);
    const loT = minT - padT;
    const hiT = maxT + padT;

    const yTop = chartY(88);
    const yBottom = chartY(128);
    const mapY = (t: number) => yBottom - ((t - loT) / (hiT - loT)) * (yBottom - yTop);

    const tempPts: { x: number; y: number; val: number }[] = [];
    const feelsPts: { x: number; y: number; val: number }[] = [];

    hours.forEach((h, i) => {
      if (h.temp !== null) tempPts.push({ x: xs[i], y: mapY(h.temp), val: h.temp });
      if (h.feelsLike !== null) feelsPts.push({ x: xs[i], y: mapY(h.feelsLike), val: h.feelsLike });
    });

    const tempPath = getSvgSpline(tempPts);
    const feelsPath = getSvgSpline(feelsPts);
    const areaBase = chartY(132);
    const areaPath =
      tempPts.length >= 2
        ? `${tempPath} L ${tempPts[tempPts.length - 1].x.toFixed(1)} ${areaBase.toFixed(1)} L ${tempPts[0].x.toFixed(1)} ${areaBase.toFixed(1)} Z`
        : '';

    const firstColor = tempPts.length ? getSmoothTempColor(tempPts[0].val) : '#fde047';
    const midColor = tempPts.length ? getSmoothTempColor(tempPts[Math.floor(tempPts.length / 2)].val) : '#38bdf8';
    const lastColor = tempPts.length ? getSmoothTempColor(tempPts[tempPts.length - 1].val) : '#818cf8';

    // Zero-degree dashed guide when temperatures straddle 0°C
    let zeroLine = '';
    if (loT < 0 && hiT > 0) {
      const y0 = mapY(0);
      zeroLine = `
        <line x1="12" y1="${y0.toFixed(1)}" x2="348" y2="${y0.toFixed(1)}" stroke="rgba(199,210,254,0.42)" stroke-width="1" stroke-dasharray="3 3" />
        <text x="346" y="${(y0 - 3).toFixed(1)}" text-anchor="end" fill="#c7d2fe" font-family="sans-serif" font-size="${(7.5 * fs).toFixed(2)}" font-weight="700">0°C</text>`;
    }

    // Vertical gridlines
    const gridLines = xs
      .filter((_, idx) => idx === 0 || idx % 2 === 0)
      .map(
        (x, idx) =>
          `<line x1="${x.toFixed(1)}" y1="${chartY(68).toFixed(1)}" x2="${x.toFixed(1)}" y2="${chartY(156).toFixed(1)}" stroke="${
            idx === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.08)'
          }" stroke-width="1" ${idx === 0 ? 'stroke-dasharray="2 2"' : ''} />`,
      )
      .join('');

    // Mini weather symbols row
    const symbolY = chartY(65);
    const symbols = hours
      .map((h, i) => buildMiniHourSymbol(getWeatherInfo(h.weatherCode, h.isDay).iconType, xs[i], symbolY))
      .join('');

    // Rain bars & fog columns in dedicated lower lane
    const precipBottom = chartY(156);
    const maxMm = Math.max(1.5, ...hours.map(h => h.precipMm));
    const precipAndFog = hours
      .map((h, i) => {
        const x = xs[i];
        let out = '';
        if (h.isFog) {
          hasFog = true;
          const barH = Math.max(4, Math.round(h.fogStrength * 22 * k));
          const barY = precipBottom - barH;
          out += `<rect x="${(x - 11).toFixed(1)}" y="${barY.toFixed(1)}" width="22" height="${barH}" rx="3" fill="url(#fogGrad4)" />
            <line x1="${(x - 11).toFixed(1)}" y1="${barY.toFixed(1)}" x2="${(x + 11).toFixed(1)}" y2="${barY.toFixed(1)}" stroke="#f1f5f9" stroke-width="1.2" />`;
          if (h.visibilityM !== null && h.visibilityM < 10000) {
            out += `<text x="${x.toFixed(1)}" y="${(precipBottom - 3).toFixed(1)}" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="${(7 * fs).toFixed(2)}" font-weight="700">${escapeXml(
              (h.visibilityM / 1000).toFixed(1).replace('.', ','),
            )}</text>`;
          }
        }
        if (h.precipMm >= 0.1) {
          hasRain = true;
          const barH = Math.max(4, Math.round((h.precipMm / maxMm) * 20 * k));
          const barY = precipBottom - barH;
          out += `<rect x="${(x - 9).toFixed(1)}" y="${barY.toFixed(1)}" width="18" height="${barH}" rx="2.5" fill="url(#rainGrad4)" />
            <text x="${x.toFixed(1)}" y="${(barY - 2.5).toFixed(1)}" text-anchor="middle" fill="#bae6fd" font-family="sans-serif" font-size="${(7.5 * fs).toFixed(2)}" font-weight="700">${escapeXml(
              formatMm(h.precipMm),
            )}</text>`;
        }
        return out;
      })
      .join('');

    // Temperature text labels above curve
    const tempLabels = tempPts
      .map(
        pt =>
          `<text x="${pt.x.toFixed(1)}" y="${(pt.y - 6).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="${(9.5 * fs).toFixed(2)}" font-weight="800">${escapeXml(
            formatTemp(pt.val),
          )}</text>`,
      )
      .join('');

    // Wind numbers (color-coded) + hour ticks
    const windLabels = hours
      .map((h, i) => {
        const wColor = getSmoothWindColor(h.windKmh);
        return `<text x="${xs[i].toFixed(1)}" y="${chartY(168).toFixed(1)}" text-anchor="middle" fill="${wColor}" font-family="sans-serif" font-size="${(8.5 * fs).toFixed(2)}" font-weight="700">${Math.round(
          h.windKmh,
        )}</text>`;
      })
      .join('');

    const hourLabels = hours
      .map(
        (h, i) =>
          `<text x="${xs[i].toFixed(1)}" y="${chartY(180).toFixed(1)}" text-anchor="middle" fill="${
            i === 0 ? '#ffffff' : 'rgba(255,255,255,0.8)'
          }" font-family="sans-serif" font-size="${(9 * fs).toFixed(2)}" font-weight="${i === 0 ? '800' : '600'}">${escapeXml(
            h.hourLabel,
          )}</text>`,
      )
      .join('');

    chartContent = `
      <defs>
        <linearGradient id="tempStroke4" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${firstColor}" />
          <stop offset="50%" stop-color="${midColor}" />
          <stop offset="100%" stop-color="${lastColor}" />
        </linearGradient>
        <linearGradient id="tempArea4" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${firstColor}" stop-opacity="0.24" />
          <stop offset="100%" stop-color="${lastColor}" stop-opacity="0.02" />
        </linearGradient>
        <linearGradient id="rainGrad4" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.9" />
          <stop offset="100%" stop-color="#0284c7" stop-opacity="0.28" />
        </linearGradient>
        <linearGradient id="fogGrad4" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.48" />
          <stop offset="100%" stop-color="#e2e8f0" stop-opacity="0.08" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${zeroLine}
      ${symbols}
      ${areaPath ? `<path d="${areaPath}" fill="url(#tempArea4)" />` : ''}
      ${
        feelsPath
          ? `<path d="${feelsPath}" fill="none" stroke="rgba(224,242,254,0.82)" stroke-width="1.6" stroke-dasharray="4 3" stroke-linecap="round" />`
          : ''
      }
      ${tempPath ? `<path d="${tempPath}" fill="none" stroke="url(#tempStroke4)" stroke-width="2.5" stroke-linecap="round" />` : ''}
      ${
        tempPts[0]
          ? `<circle cx="${tempPts[0].x.toFixed(1)}" cy="${tempPts[0].y.toFixed(1)}" r="3.2" fill="#ffffff" stroke="${firstColor}" stroke-width="1.6" />`
          : ''
      }
      ${tempLabels}
      ${precipAndFog}
      ${windLabels}
      ${hourLabels}
    `;
  } else {
    chartContent = `<text x="180" y="${chartY(124).toFixed(1)}" text-anchor="middle" fill="rgba(255,255,255,0.78)" font-family="sans-serif" font-size="${(11 * fs).toFixed(2)}" font-weight="600">Dotknij widżet, aby pobrać prognozę</text>`;
  }

  function shortWidgetBadge(label: string): string {
    const map: Record<string, string> = {
      'Częściowe zachmurzenie': 'Część. chmury',
      'Głównie bezchmurnie': 'Bezchmurnie',
      'Osadzająca się mgła': 'Gęsta mgła',
      'Umiarkowany deszcz': 'Deszcz',
      'Umiarkowana mżawka': 'Mżawka',
      'Lekkie opady śniegu': 'Lekki śnieg',
      'Umiarkowane opady śniegu': 'Śnieg',
      'Silne opady śniegu': 'Silny śnieg',
      'Umiarkowany przelotny deszcz': 'Przel. deszcz',
    };
    const clean = map[label] ?? label;
    return clean.length > 16 ? `${clean.slice(0, 15).trim()}…` : clean;
  }

  const aqiText = snapshot.aqi !== null ? `AQI ${Math.round(snapshot.aqi)}` : '';
  const badgeText = shortWidgetBadge(snapshot.headlineBadge);
  const badgeW = Math.max(58, Math.min(118, badgeText.length * 5.6 + 16));
  const aqiW = aqiText ? 46 : 0;
  const aqiX = 346 - aqiW;
  const badgeX = aqiText ? aqiX - 5 - badgeW : 346 - badgeW;

  const dividerY = chartY(184);
  const legendBaseline = chartY(195);
  const legendRectY = legendBaseline - 6;
  const legendLineY = legendBaseline - 3;
  const legendFont = (8.5 * fs).toFixed(2);

  const precipLegend = hasFog
    ? `<rect x="120" y="${legendRectY.toFixed(1)}" width="7" height="6" rx="1.5" fill="#e2e8f0" />
       <text x="131" y="${legendBaseline.toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${legendFont}">Mgła (km)</text>`
    : hasRain
      ? `<rect x="120" y="${legendRectY.toFixed(1)}" width="7" height="6" rx="1.5" fill="#38bdf8" />
         <text x="131" y="${legendBaseline.toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${legendFont}">Opad (mm)</text>`
      : '';

  const windLegendX = hasFog || hasRain ? 186 : 122;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${VW}" height="${VHStr}" viewBox="0 0 ${VW} ${VHStr}">
  <defs>
    <linearGradient id="bg4" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.widgetGradient[0]}" />
      <stop offset="55%" stop-color="${palette.widgetGradient[1]}" />
      <stop offset="100%" stop-color="${palette.widgetGradient[2]}" />
    </linearGradient>
    <radialGradient id="glow4" cx="88%" cy="10%" r="60%">
      <stop offset="0%" stop-color="${palette.widgetGlow}" stop-opacity="0.46" />
      <stop offset="55%" stop-color="${palette.widgetGlow}" stop-opacity="0.1" />
      <stop offset="100%" stop-color="${palette.widgetGlow}" stop-opacity="0" />
    </radialGradient>
  </defs>

  <!-- Full-bleed dynamic-aura card: fills the whole launcher slot -->
  <rect x="0" y="0" width="${VW}" height="${VHStr}" rx="24" fill="url(#bg4)" />
  <rect x="0" y="0" width="${VW}" height="${VHStr}" rx="24" fill="url(#glow4)" />
  <rect x="0.7" y="0.7" width="${(VW - 1.4).toFixed(2)}" height="${(VH - 1.4).toFixed(2)}" rx="23.3" fill="none" stroke="${palette.borderColor}" stroke-width="1.4" />

  <!-- Header -->
  <svg x="10" y="9" width="36" height="36" viewBox="0 0 64 64">
    ${heroIcon}
  </svg>
  <text x="50" y="38" fill="#ffffff" font-family="sans-serif" font-size="31" font-weight="800">${escapeXml(tempNow)}</text>

  <!-- Location + updated + feels/minmax -->
  <polygon points="103,18 111,14 107,22 106,19" fill="#ffffff" />
  <text x="115" y="22" fill="#ffffff" font-family="sans-serif" font-size="11.5" font-weight="700">${escapeXml(
    snapshot.cityName.slice(0, 14),
  )} <tspan fill="rgba(255,255,255,0.78)" font-size="9.5" font-weight="500">${escapeXml(snapshot.updatedLabel)}</tspan></text>
  <text x="103" y="36" fill="rgba(255,255,255,0.9)" font-family="sans-serif" font-size="9.5" font-weight="600">${escapeXml(subline)}</text>

  <!-- Right-side dark-glass status pills -->
  <rect x="${badgeX.toFixed(1)}" y="11" width="${badgeW.toFixed(1)}" height="16" rx="8" fill="rgba(5,12,24,0.56)" stroke="rgba(255,255,255,0.24)" stroke-width="0.9" />
  <text x="${(badgeX + badgeW / 2).toFixed(1)}" y="22" text-anchor="middle" fill="#e0f2fe" font-family="sans-serif" font-size="8.5" font-weight="700">${escapeXml(
    badgeText,
  )}</text>

  ${
    aqiText
      ? `<rect x="${aqiX}" y="11" width="${aqiW}" height="16" rx="8" fill="rgba(5,12,24,0.56)" stroke="rgba(255,255,255,0.22)" stroke-width="0.9" />
         <text x="${aqiX + aqiW / 2}" y="22" text-anchor="middle" fill="${snapshot.aqiColor}" font-family="sans-serif" font-size="8.5" font-weight="800">${escapeXml(
           aqiText,
         )}</text>`
      : ''
  }

  <text x="346" y="37" text-anchor="end" fill="rgba(255,255,255,0.88)" font-family="sans-serif" font-size="9" font-weight="600">${escapeXml(
    snapshot.secondaryNote.slice(0, 26),
  )}</text>

  <!-- Seamless glass chart surface -->
  <rect x="9" y="${CHART_TOP}" width="342" height="${chartH.toFixed(2)}" rx="14" fill="rgba(4,10,22,0.34)" stroke="rgba(255,255,255,0.14)" stroke-width="1" />
  ${chartContent}

  <!-- Legend divider & items -->
  <line x1="16" y1="${dividerY.toFixed(1)}" x2="344" y2="${dividerY.toFixed(1)}" stroke="rgba(255,255,255,0.12)" stroke-width="0.8" />
  <line x1="18" y1="${legendLineY.toFixed(1)}" x2="29" y2="${legendLineY.toFixed(1)}" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" />
  <text x="33" y="${legendBaseline.toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${legendFont}">Temp</text>

  <line x1="64" y1="${legendLineY.toFixed(1)}" x2="77" y2="${legendLineY.toFixed(1)}" stroke="rgba(224,242,254,0.9)" stroke-width="1.7" stroke-dasharray="3 2.5" stroke-linecap="round" />
  <text x="81" y="${legendBaseline.toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${legendFont}">Odcz.</text>

  ${precipLegend}

  <rect x="${windLegendX}" y="${legendRectY.toFixed(1)}" width="7" height="6" rx="1.5" fill="#fb923c" />
  <text x="${windLegendX + 11}" y="${legendBaseline.toFixed(1)}" fill="rgba(255,255,255,0.86)" font-family="sans-serif" font-size="${legendFont}">km/h</text>

  <text x="342" y="${legendBaseline.toFixed(1)}" text-anchor="end" fill="rgba(255,255,255,0.84)" font-family="sans-serif" font-size="${legendFont}" font-weight="600">${escapeXml(
    snapshot.sunEventLabel,
  )}</text>
</svg>`;
}
