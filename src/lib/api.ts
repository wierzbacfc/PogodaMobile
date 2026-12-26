import type { AirQualityData, GeocodingResult, OpenMeteoResponse, WeatherResult } from './types';
import { refineDailyWeatherCodes, refineHourlyWeatherData } from './weather-codes';

const GEO_BASE = 'https://geocoding-api.open-meteo.com/v1';
const WEATHER_BASE = 'https://api.open-meteo.com/v1';
const AIR_QUALITY_BASE = 'https://air-quality-api.open-meteo.com/v1';

export const WEATHER_TIMEOUT_MS = 12_000;
export const AUXILIARY_TIMEOUT_MS = 6_000;
export const GEO_SEARCH_TIMEOUT_MS = 10_000;

export async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  init?: RequestInit,
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller?.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller?.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...init, signal: controller?.signal ?? externalSignal });
  } finally {
    if (timeout) clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

function limitForecast<T extends { time: string[] }>(series: T, length: number): T {
  if (length < 0 || length >= series.time.length) return series;
  return Object.fromEntries(
    Object.entries(series).map(([key, values]) => [key, Array.isArray(values) ? values.slice(0, length) : values]),
  ) as T;
}

function findLastAvailableIndex(length: number, measurements: (number | null)[][]): number {
  for (let i = length - 1; i >= 0; i--) {
    if (measurements.some(values => typeof values?.[i] === 'number' && Number.isFinite(values[i]))) {
      return i;
    }
  }
  return -1;
}

function trimForecastTail<T extends { time: string[] }>(series: T, ...measurements: (number | null)[][]): T {
  const lastAvailable = findLastAvailableIndex(series.time.length, measurements);
  return limitForecast(series, lastAvailable + 1);
}

function alignMeasurements(times: string[], measurements?: (number | null)[]) {
  return times.map((_, index) => {
    const value = measurements?.[index];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  });
}

export function prepareWeatherData(data: OpenMeteoResponse | null | undefined): OpenMeteoResponse | null {
  if (!data?.hourly?.time?.length || !data.daily?.time?.length) return null;

  const lastDayWithData = trimForecastTail(
    data.daily,
    data.daily.temperature_2m_min,
    data.daily.temperature_2m_max,
    data.daily.precipitation_sum,
  );
  const lastDailyDate = lastDayWithData.time[lastDayWithData.time.length - 1];
  if (!lastDailyDate) return null;

  const hourlyCutoff = data.hourly.time.findIndex(time => time.slice(0, 10) > lastDailyDate);
  const hourlyWithinDailyRange = limitForecast(data.hourly, hourlyCutoff);
  const availableHours = trimForecastTail(
    hourlyWithinDailyRange,
    data.hourly.temperature_2m,
    data.hourly.precipitation,
  );
  const hourly = {
    ...availableHours,
    temperature_2m: alignMeasurements(availableHours.time, availableHours.temperature_2m),
    apparent_temperature: alignMeasurements(availableHours.time, availableHours.apparent_temperature),
    precipitation: alignMeasurements(availableHours.time, availableHours.precipitation),
  };
  const lastHourlyDate = hourly.time[hourly.time.length - 1]?.slice(0, 10);
  if (!lastHourlyDate) return null;

  const dailyCutoff = lastDayWithData.time.findIndex(date => date > lastHourlyDate);
  const availableDays = limitForecast(lastDayWithData, dailyCutoff);
  const daily = {
    ...availableDays,
    temperature_2m_min: alignMeasurements(availableDays.time, availableDays.temperature_2m_min),
    temperature_2m_max: alignMeasurements(availableDays.time, availableDays.temperature_2m_max),
    precipitation_sum: alignMeasurements(availableDays.time, availableDays.precipitation_sum),
  };
  if (!hourly.time.length || !daily.time.length) return null;

  refineHourlyWeatherData(hourly);
  daily.weathercode = refineDailyWeatherCodes(hourly, daily);
  return { ...data, hourly, daily };
}

export async function searchCity(query: string): Promise<GeocodingResult[]> {
  if (!query || query.trim().length < 2) return [];
  const params = new URLSearchParams({
    name: query.trim(),
    count: '8',
    language: 'pl',
    format: 'json',
  });
  const res = await fetchWithTimeout(`${GEO_BASE}/search?${params.toString()}`, GEO_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error('Nie udało się wyszukać miasta');
  const data = await res.json();
  return data.results || [];
}

export async function fetchWeatherData(lat: number, lon: number): Promise<OpenMeteoResponse> {
  const params = new URLSearchParams({
    latitude: lat.toString(),
    longitude: lon.toString(),
    hourly:
      'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weathercode,windspeed_10m,winddirection_10m,relativehumidity_2m,uv_index,visibility,surface_pressure,windgusts_10m,cloudcover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,is_day',
    daily:
      'weathercode,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,precipitation_probability_max,windspeed_10m_max,winddirection_10m_dominant,sunrise,sunset,uv_index_max',
    timezone: 'auto',
    forecast_days: '15',
    wind_speed_unit: 'kmh',
  });

  const res = await fetchWithTimeout(`${WEATHER_BASE}/forecast?${params.toString()}`, WEATHER_TIMEOUT_MS);
  if (!res.ok) throw new Error('Nie udało się pobrać prognozy');
  const data = prepareWeatherData(await res.json());
  if (!data) throw new Error('Brak danych pogodowych');
  return data;
}

export async function fetchAirQuality(lat: number, lon: number): Promise<AirQualityData | null> {
  try {
    const params = new URLSearchParams({
      latitude: lat.toString(),
      longitude: lon.toString(),
      current: 'european_aqi,pm10,pm2_5',
      hourly: 'european_aqi,pm10,pm2_5',
      forecast_days: '2',
      timezone: 'auto',
    });
    const res = await fetchWithTimeout(`${AIR_QUALITY_BASE}/air-quality?${params.toString()}`, AUXILIARY_TIMEOUT_MS);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.current) return null;
    return {
      time: data.current.time,
      european_aqi: data.current.european_aqi,
      pm10: data.current.pm10,
      pm2_5: data.current.pm2_5,
      hourly: data.hourly
        ? {
            time: data.hourly.time || [],
            european_aqi: data.hourly.european_aqi || [],
            pm10: data.hourly.pm10 || [],
            pm2_5: data.hourly.pm2_5 || [],
          }
        : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchFullWeather(lat: number, lon: number): Promise<WeatherResult> {
  const [forecast, airQuality] = await Promise.all([fetchWeatherData(lat, lon), fetchAirQuality(lat, lon)]);
  return {
    ...forecast,
    airQuality,
    meta: {
      fetchedAt: Date.now(),
      fromCache: false,
      lat,
      lon,
    },
  };
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      latitude: lat.toString(),
      longitude: lon.toString(),
      localityLanguage: 'pl',
    });
    const res = await fetchWithTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?${params.toString()}`,
      AUXILIARY_TIMEOUT_MS,
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.city || data.locality || data.principalSubdivision || null;
  } catch {
    return null;
  }
}
