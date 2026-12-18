import type { AirQualityData, HourlyData } from './types';

export function validMetric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function getSummaryForecast(hourly: HourlyData, currentIdx: number, air?: AirQualityData | null) {
  const airIndices = new Map(air?.hourly?.time?.map((time, index) => [time, index]));
  const hours = (currentIdx < 0 ? [] : hourly.time.slice(currentIdx, currentIdx + 12)).map((time, index) => {
    const weatherIndex = currentIdx + index;
    const airIndex = airIndices.get(time);
    return {
      time,
      speed: validMetric(hourly.windspeed_10m[weatherIndex]),
      gusts: validMetric(hourly.windgusts_10m?.[weatherIndex]),
      aqi: airIndex === undefined ? null : validMetric(air?.hourly?.european_aqi[airIndex]),
    };
  });
  const time = hourly.time[currentIdx];
  const airIndex = airIndices.get(time);
  const currentMatches = !air?.time || air.time.slice(0, 13) === time?.slice(0, 13);
  const currentAir =
    airIndex !== undefined
      ? {
          value: validMetric(air?.hourly?.european_aqi[airIndex]),
          pm25: validMetric(air?.hourly?.pm2_5[airIndex]),
          pm10: validMetric(air?.hourly?.pm10[airIndex]),
          time,
        }
      : {
          value: currentMatches ? validMetric(air?.european_aqi) : null,
          pm25: currentMatches ? validMetric(air?.pm2_5) : null,
          pm10: currentMatches ? validMetric(air?.pm10) : null,
          time: currentMatches ? air?.time : undefined,
        };
  return { hours, currentAir };
}

export type SummaryHour = ReturnType<typeof getSummaryForecast>['hours'][number];

export function forecastExtremum(
  hours: SummaryHour[],
  field: 'speed' | 'gusts' | 'aqi',
  kind: 'min' | 'max',
): SummaryHour | null {
  return hours.reduce<SummaryHour | null>((best, hour) => {
    const value = hour[field];
    if (value === null) return best;
    if (!best || (kind === 'min' ? value < best[field]! : value > best[field]!)) return hour;
    return best;
  }, null);
}
