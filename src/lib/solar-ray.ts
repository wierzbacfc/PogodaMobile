/**
 * Obliczenia pozycji słońca oraz prognoza minuty słońca w kolejnych kwadransach.
 * Port z Pogoda/src/lib/solar-ray.ts (PWA).
 */

export interface SolarPosition {
  elevation: number; // Wysokość nad horyzontem w stopniach (-90 do +90)
  azimuth: number; // Azymut w stopniach (0 = N, 90 = E, 180 = S, 270 = W)
  isDay: boolean;
  isGoldenHour: boolean; // 0° < elevation <= 6°
  isBlueHour: boolean; // -4° < elevation <= 0°
}

/**
 * Precyzyjny algorytm astronomiczny obliczający położenie słońca (PSA / NOAA)
 */
export function calculateSolarPosition(lat: number, lon: number, date: Date = new Date()): SolarPosition {
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const time = date.getTime();
  const jd = time / 86400000 + 2440587.5;
  const d = jd - 2451545.0; // Dni od epoki J2000.0

  // Anomalia średnia słońca
  const g = (357.529 + 0.98560028 * d) % 360;
  // Średnia długość słońca
  const q = (280.459 + 0.98564736 * d) % 360;
  // Długość ekliptyczna słońca
  const L = (q + 1.915 * Math.sin(g * rad) + 0.02 * Math.sin(2 * g * rad)) % 360;

  // Nachylenie ekliptyki
  const e = 23.439 - 0.00000036 * d;

  const sinL = Math.sin(L * rad);
  const cosL = Math.cos(L * rad);
  const sinE = Math.sin(e * rad);
  const cosE = Math.cos(e * rad);

  const ra = Math.atan2(cosE * sinL, cosL) * deg;
  const dec = Math.asin(sinE * sinL) * deg;

  // Czas gwiazdowy w Greenwich (GMST)
  const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  // Lokalny kąt godzinny
  const lmst = (gmst + lon) % 360;
  const H = (lmst - ra) % 360;

  // Kąt elewacji (wysokość nad horyzontem)
  const sinAlt =
    Math.sin(lat * rad) * Math.sin(dec * rad) +
    Math.cos(lat * rad) * Math.cos(dec * rad) * Math.cos(H * rad);
  const alt = Math.asin(sinAlt) * deg;

  // Azymut
  const cosAz =
    (Math.sin(dec * rad) - Math.sin(lat * rad) * sinAlt) /
    (Math.cos(lat * rad) * Math.cos(alt * rad));
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) * deg;
  if (Math.sin(H * rad) > 0) az = 360 - az;

  return {
    elevation: Math.round(alt * 100) / 100,
    azimuth: Math.round(az * 10) / 10,
    isDay: alt > 0,
    isGoldenHour: alt > 0 && alt <= 6,
    isBlueHour: alt <= 0 && alt >= -4,
  };
}

export interface SunshineInterval {
  start: number;
  end: number;
  label: string;
  sunshineMinutes: number | null;
  uncertainDueToClouds: boolean;
}

interface SunshineWindow {
  start: number;
  end: number;
  label: string;
}

interface SolarEvent {
  time: number;
  label: string;
}

export interface TwoHourSunshineNowcast {
  intervals: SunshineInterval[];
  totalSunshineMinutes: number | null;
  bestWindow: SunshineWindow | null;
  sunrise: SolarEvent | null;
  sunset: SolarEvent | null;
  isNight: boolean;
  rangeLabel: string;
}

function validSolarTimes(times: (number | null)[] = []): number[] {
  return times.filter((time): time is number => time !== null && Number.isFinite(time));
}

/** Open-Meteo reports the sunshine duration in seconds for the preceding 15 minutes. */
export async function getTwoHourSunshineNowcast(
  lat: number,
  lon: number,
  startDate = new Date(),
  signal?: AbortSignal,
): Promise<TwoHourSunshineNowcast> {
  const query = [
    `latitude=${lat}`,
    `longitude=${lon}`,
    'minutely_15=sunshine_duration,cloud_cover,weather_code',
    'daily=sunrise,sunset',
    'forecast_days=2',
    'timezone=auto',
    'timeformat=unixtime',
  ].join('&');
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data: {
    timezone?: string;
    minutely_15?: {
      time?: number[];
      sunshine_duration?: (number | null)[];
      cloud_cover?: (number | null)[];
      weather_code?: (number | null)[];
    };
    daily?: { sunrise?: (number | null)[]; sunset?: (number | null)[] };
  } = await response.json();
  const quarterSeconds = 15 * 60;
  const intervalCount = 8;
  const start = Math.floor(startDate.getTime() / 1000 / quarterSeconds) * quarterSeconds;
  const end = start + intervalCount * quarterSeconds;
  const formatHour = new Intl.DateTimeFormat('pl-PL', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: data.timezone ?? 'UTC',
  });
  const formatTime = (seconds: number) => formatHour.format(seconds * 1000);

  const series = data.minutely_15;
  const samples = new Map(series?.time?.map((time, index) => [time, {
    duration: series.sunshine_duration?.[index],
    overcast: series.weather_code?.[index] === 3 || series.cloud_cover?.[index] === 100,
  }]));
  const intervals = Array.from({ length: intervalCount }, (_, index) => {
    const from = start + index * quarterSeconds;
    const to = from + quarterSeconds;
    const sample = samples.get(to);
    const duration = sample?.duration;
    const sunshineMinutes = duration != null && Number.isFinite(duration) && duration >= 0 && duration <= quarterSeconds
      ? duration / 60 : null;
    // Cloud cover is instantaneous. A cloudy boundary alone can still allow a clearing within the quarter.
    const uncertainDueToClouds = sunshineMinutes !== null && sunshineMinutes > 0
      && samples.get(from)?.overcast === true && sample?.overcast === true;
    return {
      start: from,
      end: to,
      label: `${formatTime(from)}–${formatTime(to)}`,
      sunshineMinutes: uncertainDueToClouds ? null : sunshineMinutes,
      uncertainDueToClouds,
    };
  });

  const sunrises = validSolarTimes(data.daily?.sunrise);
  const sunsets = validSolarTimes(data.daily?.sunset);
  const sunrise = sunrises.find(time => time >= start);
  const sunset = sunsets.find(time => time >= start && time <= end) ?? sunsets[0];
  const lastSunrise = sunrises.findLast(time => time <= start);
  const lastSunset = sunsets.findLast(time => time <= start);
  // When today's first event has not happened yet, the response may contain no past event.
  const isBelowHorizon = (time: number) =>
    calculateSolarPosition(lat, lon, new Date(time * 1000)).elevation < -0.833;
  const startsAtNight = lastSunrise === undefined && lastSunset === undefined
    ? isBelowHorizon(start)
    : (lastSunset ?? -Infinity) > (lastSunrise ?? -Infinity);
  const isNight = startsAtNight && (sunrise !== undefined
    ? sunrise >= end
    : isBelowHorizon((start + end) / 2) && isBelowHorizon(end)
      && intervals.every(interval => !interval.sunshineMinutes));

  const hasForecast = intervals.some(interval => interval.sunshineMinutes !== null || interval.uncertainDueToClouds);
  if ((!isNight || sunrise === undefined) && !hasForecast) {
    throw new Error('Brak danych o nasłonecznieniu');
  }

  const totalSunshineMinutes = intervals.some(interval => interval.sunshineMinutes === null)
    ? null : intervals.reduce((sum, interval) => sum + (interval.sunshineMinutes ?? 0), 0);

  let bestWindow: Omit<SunshineWindow, 'label'> | null = null;
  let bestMinutes = 0;
  let windowStart = start;
  let windowMinutes = 0;
  for (const interval of intervals) {
    if (!interval.sunshineMinutes) {
      windowMinutes = 0;
      continue;
    }

    if (windowMinutes === 0) windowStart = interval.start;
    windowMinutes += interval.sunshineMinutes;
    // Keep the earlier window when totals differ only by floating-point rounding.
    if (!bestWindow || windowMinutes > bestMinutes + 1e-9) {
      bestMinutes = windowMinutes;
      bestWindow = { start: windowStart, end: interval.end };
    }
  }

  return {
    intervals,
    totalSunshineMinutes,
    bestWindow: bestWindow && {
      ...bestWindow,
      label: `${formatTime(bestWindow.start)}–${formatTime(bestWindow.end)}`,
    },
    sunrise: sunrise === undefined ? null : { time: sunrise, label: formatTime(sunrise) },
    sunset: sunset === undefined ? null : { time: sunset, label: formatTime(sunset) },
    isNight,
    rangeLabel: `${formatTime(start)}–${formatTime(end)}`,
  };
}
