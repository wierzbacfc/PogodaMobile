import type { DailyData, HourlyData, WeatherKind } from './types';

export const WEATHER_CODES: Record<number, { label: string }> = {
  0: { label: 'Czyste niebo' },
  1: { label: 'Głównie bezchmurnie' },
  2: { label: 'Częściowe zachmurzenie' },
  3: { label: 'Pochmurno' },
  45: { label: 'Mgła' },
  48: { label: 'Osadzająca się mgła' },
  51: { label: 'Lekka mżawka' },
  53: { label: 'Umiarkowana mżawka' },
  55: { label: 'Gęsta mżawka' },
  56: { label: 'Lekka marznąca mżawka' },
  57: { label: 'Gęsta marznąca mżawka' },
  61: { label: 'Lekki deszcz' },
  63: { label: 'Umiarkowany deszcz' },
  65: { label: 'Silny deszcz' },
  66: { label: 'Lekki marznący deszcz' },
  67: { label: 'Silny marznący deszcz' },
  71: { label: 'Lekkie opady śniegu' },
  73: { label: 'Umiarkowane opady śniegu' },
  75: { label: 'Silne opady śniegu' },
  77: { label: 'Ziarna śniegu' },
  80: { label: 'Przelotny deszcz' },
  81: { label: 'Umiarkowany przelotny deszcz' },
  82: { label: 'Gwałtowny deszcz' },
  85: { label: 'Przelotny śnieg' },
  86: { label: 'Silny śnieg' },
  95: { label: 'Burza' },
  96: { label: 'Burza z lekkim gradem' },
  99: { label: 'Burza z silnym gradem' },
};

export type WeatherIconType =
  | 'Sun'
  | 'Moon'
  | 'CloudSun'
  | 'CloudMoon'
  | 'Cloud'
  | 'CloudDrizzle'
  | 'CloudRain'
  | 'CloudLightning'
  | 'Snowflake'
  | 'CloudFog';

export interface WeatherPalette {
  appGradient: [string, string, string];
  widgetGradient: [string, string, string];
  widgetGlow: string;
  borderColor: string;
  accentColor: string;
}

export const WEATHER_PALETTES: Record<WeatherKind, WeatherPalette> = {
  sunny: {
    appGradient: ['#1e88e5', '#1565c0', '#0a2e66'],
    widgetGradient: ['#1e88e5', '#1565c0', '#0d47a1'],
    widgetGlow: '#ffd54f',
    borderColor: 'rgba(255,255,255,0.34)',
    accentColor: '#fde047',
  },
  'clear-night': {
    appGradient: ['#1a237e', '#0d133a', '#050819'],
    widgetGradient: ['#283593', '#151c52', '#06091c'],
    widgetGlow: '#6366f1',
    borderColor: 'rgba(165,180,252,0.34)',
    accentColor: '#c7d2fe',
  },
  partly: {
    appGradient: ['#0288d1', '#01579b', '#082c54'],
    widgetGradient: ['#0288d1', '#01579b', '#0a3663'],
    widgetGlow: '#fbbf24',
    borderColor: 'rgba(255,255,255,0.3)',
    accentColor: '#fde047',
  },
  'partly-night': {
    appGradient: ['#283593', '#121840', '#070919'],
    widgetGradient: ['#303f9f', '#151c47', '#080b20'],
    widgetGlow: '#818cf8',
    borderColor: 'rgba(165,180,252,0.3)',
    accentColor: '#a5b4fc',
  },
  cloudy: {
    appGradient: ['#455a64', '#314048', '#1c262b'],
    widgetGradient: ['#546e7a', '#37474f', '#222d33'],
    widgetGlow: '#90a4ae',
    borderColor: 'rgba(226,232,240,0.28)',
    accentColor: '#cbd5e1',
  },
  'cloudy-night': {
    appGradient: ['#263238', '#172025', '#0b1014'],
    widgetGradient: ['#324148', '#1d262b', '#10161a'],
    widgetGlow: '#607d8b',
    borderColor: 'rgba(203,213,225,0.22)',
    accentColor: '#94a3b8',
  },
  drizzle: {
    appGradient: ['#266b82', '#174859', '#0c2630'],
    widgetGradient: ['#2f7d96', '#1c5366', '#0e2f3b'],
    widgetGlow: '#38bdf8',
    borderColor: 'rgba(125,211,252,0.34)',
    accentColor: '#7dd3fc',
  },
  rain: {
    appGradient: ['#1a527a', '#103152', '#071526'],
    widgetGradient: ['#1e6091', '#133a5e', '#071628'],
    widgetGlow: '#38bdf8',
    borderColor: 'rgba(95,168,211,0.42)',
    accentColor: '#38bdf8',
  },
  storm: {
    appGradient: ['#4a2594', '#271452', '#0e0721'],
    widgetGradient: ['#5e35b1', '#311b63', '#110826'],
    widgetGlow: '#c084fc',
    borderColor: 'rgba(192,132,252,0.4)',
    accentColor: '#d8b4fe',
  },
  snow: {
    appGradient: ['#388ee0', '#1c63b3', '#0d366e'],
    widgetGradient: ['#42a5f5', '#1976d2', '#0d47a1'],
    widgetGlow: '#bae6fd',
    borderColor: 'rgba(224,242,254,0.4)',
    accentColor: '#e0f2fe',
  },
  fog: {
    appGradient: ['#607d8b', '#41555e', '#1f292e'],
    widgetGradient: ['#78909c', '#4f6570', '#232e34'],
    widgetGlow: '#cfd8dc',
    borderColor: 'rgba(226,232,240,0.38)',
    accentColor: '#e2e8f0',
  },
};

export function getWeatherInfo(code: number, isDay: number | boolean): { label: string; iconType: WeatherIconType } {
  const day = Boolean(isDay);
  const info = WEATHER_CODES[code] || { label: 'Zmienna pogoda' };

  let iconType: WeatherIconType = 'Cloud';
  if (code === 0 || code === 1) iconType = day ? 'Sun' : 'Moon';
  else if (code === 2) iconType = day ? 'CloudSun' : 'CloudMoon';
  else if (code === 3) iconType = 'Cloud';
  else if (code === 45 || code === 48) iconType = 'CloudFog';
  else if ([51, 53, 55, 56, 57].includes(code)) iconType = 'CloudDrizzle';
  else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) iconType = 'CloudRain';
  else if ([71, 73, 75, 77, 85, 86].includes(code)) iconType = 'Snowflake';
  else if ([95, 96, 99].includes(code)) iconType = 'CloudLightning';

  return { label: info.label, iconType };
}

export function getWeatherKind(code: number, isDay: number | boolean): WeatherKind {
  const day = Boolean(isDay);
  if (code === 0 || code === 1) return day ? 'sunny' : 'clear-night';
  if (code === 2) return day ? 'partly' : 'partly-night';
  if (code === 3) return day ? 'cloudy' : 'cloudy-night';
  if (code === 45 || code === 48) return 'fog';
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'storm';
  return day ? 'cloudy' : 'cloudy-night';
}

export function getWeatherPalette(code: number, isDay: number | boolean): WeatherPalette {
  return WEATHER_PALETTES[getWeatherKind(code, isDay)];
}

export function getRepresentativeDailyWeatherCode(
  dayDate: string,
  dayIdx: number,
  dailyData: DailyData,
  hourlyData?: HourlyData,
): number {
  const rawDailyCode = dailyData.weathercode?.[dayIdx] ?? 0;
  if (!hourlyData?.time?.length) return rawDailyCode;

  const precipSum = dailyData.precipitation_sum?.[dayIdx] ?? 0;
  const precipProbMax = dailyData.precipitation_probability_max?.[dayIdx];

  const dayHours: { time: string; code: number; isDay: boolean; cloud: number; precip: number }[] = [];
  for (let h = 0; h < hourlyData.time.length; h++) {
    const t = hourlyData.time[h];
    if (t && t.startsWith(dayDate)) {
      const code = hourlyData.weathercode[h] ?? 0;
      dayHours.push({
        time: t,
        code,
        isDay: hourlyData.is_day[h] === 1,
        cloud: hourlyData.cloudcover?.[h] ?? (code === 3 ? 100 : code === 2 ? 50 : code === 1 ? 25 : 0),
        precip: hourlyData.precipitation?.[h] ?? 0,
      });
    }
  }
  if (!dayHours.length) return rawDailyCode;

  let dayOnly = dayHours.filter(h => h.isDay);
  if (dayOnly.length < 4) {
    dayOnly = dayHours.filter(h => {
      const hourNum = parseInt(h.time.split('T')[1]?.slice(0, 2) || '0', 10);
      return hourNum >= 8 && hourNum <= 18;
    });
  }
  if (!dayOnly.length) dayOnly = dayHours;

  const hasDayStorm = dayOnly.some(h => h.code >= 95);
  const hasAnyStorm = dayHours.some(h => h.code >= 95);
  if (hasDayStorm || (hasAnyStorm && precipProbMax != null && precipProbMax >= 50 && precipSum >= 1.0)) {
    return dayHours.find(h => h.code >= 95)?.code ?? 95;
  }

  const snowCodes = [56, 57, 66, 67, 71, 73, 75, 77, 85, 86];
  const daySnowHours = dayOnly.filter(h => snowCodes.includes(h.code));
  if (daySnowHours.length >= 2 || (daySnowHours.length >= 1 && precipSum >= 0.2)) {
    const snowCounts: Record<number, number> = {};
    daySnowHours.forEach(h => {
      snowCounts[h.code] = (snowCounts[h.code] || 0) + 1;
    });
    const dominantSnow = Object.keys(snowCounts).sort((a, b) => snowCounts[Number(b)] - snowCounts[Number(a)])[0];
    return dominantSnow ? Number(dominantSnow) : 71;
  }

  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const dayRainHours = dayOnly.filter(h => rainCodes.includes(h.code));
  const daytimePrecipSum = dayOnly.reduce((acc, h) => acc + h.precip, 0);
  const hasAnyRainCode = dayRainHours.length > 0 || (rawDailyCode && rainCodes.includes(rawDailyCode));

  if (hasAnyRainCode && (precipSum >= 0.2 || daytimePrecipSum >= 0.15)) {
    if (dayRainHours.length >= 2 || daytimePrecipSum >= 0.5) {
      const rainCounts: Record<number, number> = {};
      dayRainHours.forEach(h => {
        if (rainCodes.includes(h.code)) {
          rainCounts[h.code] = (rainCounts[h.code] || 0) + 1;
        }
      });
      const dominant = Object.keys(rainCounts).sort((a, b) => rainCounts[Number(b)] - rainCounts[Number(a)])[0];
      if (dominant) return Number(dominant);
      if (rawDailyCode && rainCodes.includes(rawDailyCode)) return rawDailyCode;
      return 61;
    } else if (dayRainHours.length === 1 || daytimePrecipSum > 0) {
      const singleCode = dayRainHours[0]?.code;
      if (singleCode && [80, 81, 82].includes(singleCode)) return singleCode;
      if (singleCode && [51, 53, 55].includes(singleCode)) return singleCode;
      return 80;
    }
  }

  const fogHours = dayOnly.filter(h => h.code === 45 || h.code === 48);
  if (fogHours.length >= dayOnly.length * 0.5) return 45;

  const total = dayOnly.length;
  const avgCloud = dayOnly.reduce((acc, h) => acc + h.cloud, 0) / total;
  const clearHours = dayOnly.filter(h => h.cloud <= 20 || h.code === 0).length;
  const mainlyClearHours = dayOnly.filter(h => h.cloud <= 40 || h.code <= 1).length;
  const overcastHours = dayOnly.filter(h => h.cloud >= 80 || h.code === 3).length;

  if (avgCloud < 22 && clearHours >= total * 0.55) return 0;
  if (avgCloud < 40 && mainlyClearHours >= total * 0.5) return 1;
  if (avgCloud >= 75 && overcastHours >= total * 0.6) return 3;
  return 2;
}

export function refineDailyWeatherCodes(hourly: HourlyData, daily: DailyData): number[] {
  if (!daily?.time) return [];
  return daily.time.map((dateStr, idx) => getRepresentativeDailyWeatherCode(dateStr, idx, daily, hourly));
}

export function refineHourlyWeatherData(hourly: HourlyData): void {
  if (!hourly?.time) return;
  for (let i = 0; i < hourly.time.length; i++) {
    const low = hourly.cloud_cover_low?.[i] ?? 0;
    const mid = hourly.cloud_cover_mid?.[i] ?? 0;
    const high = hourly.cloud_cover_high?.[i] ?? 0;
    const precip = hourly.precipitation?.[i] ?? 0;
    const rawCode = hourly.weathercode[i];
    const rawCloud = hourly.cloudcover?.[i] ?? 0;

    const effectiveCloud = Math.round(
      100 * (1 - (1 - low / 100) * (1 - (mid / 100) * 0.7) * (1 - (high / 100) * 0.3)),
    );

    if (precip < 0.1 && rawCode === 3) {
      if (effectiveCloud < 35) hourly.weathercode[i] = 1;
      else if (effectiveCloud < 75) hourly.weathercode[i] = 2;
    }

    if (hourly.cloudcover && rawCloud >= 50 && effectiveCloud < rawCloud - 15 && precip < 0.1 && low + mid < 70) {
      hourly.cloudcover[i] = Math.max(0, Math.min(100, effectiveCloud));
    }
  }
}
