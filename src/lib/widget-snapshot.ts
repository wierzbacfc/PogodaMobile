import { getSummaryForecast, validMetric } from './summary-forecast';
import type { SavedLocation, WeatherResult, WidgetHourPoint, WidgetSnapshot } from './types';
import {
  formatHourShort,
  formatMm,
  formatTime,
  formatVisibilityKm,
  getAqiStatus,
  getCurrentHourIndex,
  getDailyIndexForDate,
  getDateKeyFromHour,
  getFogStrength,
  getLastWeatherHourIndex,
  getWindDirectionDetails,
} from './utils';
import { getWeatherInfo, getWeatherKind } from './weather-codes';

export const WIDGET_STALE_AFTER_MS = 3 * 3600 * 1000;
export const WIDGET_MIN_SYNC_INTERVAL_MS = 180_000;

export function buildWidgetSyncSignature(snapshot: WidgetSnapshot): string {
  const firstHour = snapshot.hours[0];
  return [
    snapshot.cityName,
    snapshot.currentTemp ?? '',
    snapshot.weatherCode,
    firstHour?.hourLabel ?? '',
    firstHour?.precipMm ?? '',
  ].join('|');
}

export function shouldSkipWidgetSync(
  prev: { signature: string; syncedAt: number } | null,
  snapshot: WidgetSnapshot,
  nowMs = Date.now(),
  minIntervalMs = WIDGET_MIN_SYNC_INTERVAL_MS,
): { skip: boolean; signature: string } {
  const signature = buildWidgetSyncSignature(snapshot);
  if (prev && prev.signature === signature && nowMs - prev.syncedAt < minIntervalMs) {
    return { skip: true, signature };
  }
  return { skip: false, signature };
}

export function formatWidgetUpdatedLabel(
  fetchedAt: number,
  updatedLabel: string,
  nowMs = Date.now(),
): { text: string; isStale: boolean } {
  const base = String(updatedLabel ?? '').trim();
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || !base || base === '--:--') {
    return { text: base, isStale: false };
  }
  const ageMs = nowMs - fetchedAt;
  if (ageMs <= WIDGET_STALE_AFTER_MS) {
    return { text: base, isStale: false };
  }
  const fetchedDate = new Date(fetchedAt);
  const nowDate = new Date(nowMs);
  const sameDay =
    fetchedDate.getFullYear() === nowDate.getFullYear() &&
    fetchedDate.getMonth() === nowDate.getMonth() &&
    fetchedDate.getDate() === nowDate.getDate();
  if (sameDay) {
    return { text: `stare · ${base}`, isStale: true };
  }
  const dd = String(fetchedDate.getDate()).padStart(2, '0');
  const mm = String(fetchedDate.getMonth() + 1).padStart(2, '0');
  return { text: `stare · ${dd}.${mm}`, isStale: true };
}

export function buildWidgetSnapshot(
  location: SavedLocation,
  weather: WeatherResult,
  now: Date = new Date(),
): WidgetSnapshot {
  const rawIdx = getCurrentHourIndex(weather.hourly.time, weather.timezone, now);
  const currentIdx =
    rawIdx >= 0
      ? rawIdx
      : Math.max(0, getLastWeatherHourIndex(weather.hourly.time, weather.timezone, now));
  const dateKey = getDateKeyFromHour(weather.hourly.time[currentIdx]);
  const dailyIdx = getDailyIndexForDate(weather.daily, dateKey);

  const weatherCode = weather.hourly.weathercode[currentIdx] ?? 0;
  const isDay = weather.hourly.is_day[currentIdx] === 1;
  const weatherKind = getWeatherKind(weatherCode, isDay);
  const { label: conditionLabel } = getWeatherInfo(weatherCode, isDay);

  const currentTemp = weather.hourly.temperature_2m[currentIdx] ?? null;
  const feelsLike = weather.hourly.apparent_temperature[currentIdx] ?? null;
  const minTemp = weather.daily.temperature_2m_min[dailyIdx] ?? null;
  const maxTemp = weather.daily.temperature_2m_max[dailyIdx] ?? null;
  const precipSumToday = weather.daily.precipitation_sum[dailyIdx] ?? 0;
  const precipProbNow = weather.hourly.precipitation_probability[currentIdx] ?? null;

  const summary = getSummaryForecast(weather.hourly, currentIdx, weather.airQuality);
  const windKmh = summary.hours[0]?.speed ?? null;
  const windDir = validMetric(weather.hourly.winddirection_10m[currentIdx]);
  const windDirCode = windDir !== null ? getWindDirectionDetails(windDir).code : '';

  const aqi = summary.currentAir.value;
  const aqiInfo = getAqiStatus(aqi);

  const visibilityM = validMetric(weather.hourly.visibility?.[currentIdx]);
  const isFogNow = weatherCode === 45 || weatherCode === 48;

  // Build 10 consecutive hourly points for the 4x2 widget chart
  const hours: WidgetHourPoint[] = [];
  const endIdx = Math.min(currentIdx + 10, weather.hourly.time.length);
  let gustsMaxKmh: number | null = null;

  for (let i = currentIdx; i < endIdx; i++) {
    const code = weather.hourly.weathercode[i] ?? 0;
    const vis = validMetric(weather.hourly.visibility?.[i]);
    const isFog = code === 45 || code === 48;
    const gust = validMetric(weather.hourly.windgusts_10m?.[i]);
    if (gust !== null && (gustsMaxKmh === null || gust > gustsMaxKmh)) {
      gustsMaxKmh = gust;
    }
    hours.push({
      timeIso: weather.hourly.time[i],
      hourLabel: formatHourShort(weather.hourly.time[i]),
      temp: weather.hourly.temperature_2m[i] ?? null,
      feelsLike: weather.hourly.apparent_temperature[i] ?? null,
      precipMm: weather.hourly.precipitation[i] ?? 0,
      precipProb: weather.hourly.precipitation_probability[i] ?? null,
      windKmh: weather.hourly.windspeed_10m[i] ?? 0,
      gustsKmh: gust,
      weatherCode: code,
      isDay: weather.hourly.is_day[i] === 1,
      visibilityM: vis,
      isFog,
      fogStrength: isFog ? getFogStrength(vis) : 0,
    });
  }

  // Smart headline badge & note
  const rainHours = hours.filter(h => h.precipMm >= 0.2 || (h.precipProb ?? 0) >= 50);
  const fogHours = hours.filter(h => h.isFog);
  const frostHour = hours.find(h => h.temp !== null && h.temp <= 0);

  let headlineBadge = conditionLabel;
  let secondaryNote = gustsMaxKmh
    ? `Porywy ${Math.round(gustsMaxKmh)} km/h${windDirCode ? ` · ${windDirCode}` : ''}`
    : windKmh !== null
      ? `Wiatr ${Math.round(windKmh)} km/h`
      : '';

  if (isFogNow) {
    headlineBadge = `Mgła ${formatVisibilityKm(visibilityM)}`;
    const firstClear = hours.find((h, idx) => idx > 0 && !h.isFog);
    secondaryNote = firstClear ? `Ustąpi ok. ${firstClear.hourLabel}:00` : 'Utrzymująca się mgła';
  } else if (rainHours.length > 0) {
    const first = rainHours[0];
    const last = rainHours[rainHours.length - 1];
    headlineBadge =
      precipSumToday >= 1.5 && first === hours[0]
        ? `${formatMm(precipSumToday)} mm dziś`
        : first === last
          ? `Deszcz ${first.hourLabel}:00`
          : `Deszcz ${first.hourLabel}–${last.hourLabel}`;
  } else if (fogHours.length > 0) {
    headlineBadge = `Mgła od ${fogHours[0].hourLabel}:00`;
  } else if (frostHour && (currentTemp ?? 1) > 0) {
    headlineBadge = `Przymrozek ${frostHour.hourLabel}:00`;
  }

  const sunrise = weather.daily.sunrise?.[dailyIdx];
  const sunset = weather.daily.sunset?.[dailyIdx];
  const sunEventLabel = isDay
    ? sunset
      ? `Zachód ${formatTime(sunset)}`
      : ''
    : sunrise
      ? `Wschód ${formatTime(sunrise)}`
      : '';

  const nowHh = String(now.getHours()).padStart(2, '0');
  const nowMm = String(now.getMinutes()).padStart(2, '0');

  return {
    cityName: location.name,
    updatedLabel: `${nowHh}:${nowMm}`,
    fetchedAt: weather.meta.fetchedAt,
    weatherCode,
    isDay,
    weatherKind,
    conditionLabel,
    currentTemp,
    feelsLike,
    minTemp,
    maxTemp,
    precipProbNow,
    precipSumToday,
    windKmh,
    gustsMaxKmh,
    windDirCode,
    aqi,
    aqiLabel: aqiInfo.label,
    aqiColor: aqiInfo.color,
    visibilityM,
    isFogNow,
    headlineBadge,
    secondaryNote,
    sunEventLabel,
    hours,
  };
}

export function createFallbackWidgetSnapshot(cityName = 'Poznań'): WidgetSnapshot {
  return {
    cityName,
    updatedLabel: '--:--',
    fetchedAt: Date.now(),
    weatherCode: 2,
    isDay: true,
    weatherKind: 'partly',
    conditionLabel: 'Częściowe zachmurzenie',
    currentTemp: null,
    feelsLike: null,
    minTemp: null,
    maxTemp: null,
    precipProbNow: null,
    precipSumToday: 0,
    windKmh: null,
    gustsMaxKmh: null,
    windDirCode: '',
    aqi: null,
    aqiLabel: 'Brak',
    aqiColor: '#a1a1aa',
    visibilityM: null,
    isFogNow: false,
    headlineBadge: 'Brak połączenia',
    secondaryNote: 'Dotknij, aby odświeżyć',
    sunEventLabel: '',
    hours: [],
  };
}
