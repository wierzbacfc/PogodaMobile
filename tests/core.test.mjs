import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { fetchAirQuality, fetchWithTimeout, prepareWeatherData } = require('../.test-dist/lib/api.js');
const {
  compareVersions,
  extractUpdateFromRelease,
  parseSha256Checksum,
} = require('../.test-dist/lib/app-update-utils.js');
const { getCommuteAnalysis } = require('../.test-dist/lib/cycling.js');
const { calculateSolarPosition, getTwoHourSunshineNowcast } = require('../.test-dist/lib/solar-ray.js');
const {
  computeHourlySunPercent,
  getCurrentHourIndex,
  getLastWeatherHourIndex,
} = require('../.test-dist/lib/utils.js');
const {
  buildWidgetSnapshot,
  formatWidgetUpdatedLabel,
  WIDGET_STALE_AFTER_MS,
} = require('../.test-dist/lib/widget-snapshot.js');

function makeHourly(count, startDate = '2026-06-15', overrides = {}) {
  const time = [];
  const baseMs = Date.parse(`${startDate}T00:00:00Z`);
  for (let i = 0; i < count; i++) {
    const iso = new Date(baseMs + i * 3600_000).toISOString().slice(0, 16);
    time.push(iso);
  }
  const fill = v => Array.from({ length: count }, () => v);
  return {
    time,
    temperature_2m: fill(18),
    apparent_temperature: fill(17),
    precipitation_probability: fill(10),
    precipitation: fill(0),
    weathercode: fill(1),
    windspeed_10m: fill(10),
    winddirection_10m: fill(220),
    relativehumidity_2m: fill(55),
    uv_index: fill(3),
    visibility: fill(15000),
    surface_pressure: fill(1015),
    windgusts_10m: fill(16),
    cloudcover: fill(20),
    cloud_cover_low: fill(10),
    cloud_cover_mid: fill(10),
    cloud_cover_high: fill(10),
    is_day: time.map(t => {
      const h = Number(t.slice(11, 13));
      return h >= 5 && h <= 20 ? 1 : 0;
    }),
    ...overrides,
  };
}

function makeOpenMeteo(hours = 48) {
  const hourly = makeHourly(hours);
  const days = Math.ceil(hours / 24);
  const dates = Array.from({ length: days }, (_, i) => {
    const base = Date.parse('2026-06-15T00:00:00Z');
    return new Date(base + i * 86400_000).toISOString().slice(0, 10);
  });
  return {
    timezone: 'Europe/Warsaw',
    utc_offset_seconds: 7200,
    hourly,
    daily: {
      time: dates,
      weathercode: dates.map(() => 1),
      temperature_2m_max: dates.map(() => 22),
      temperature_2m_min: dates.map(() => 12),
      apparent_temperature_max: dates.map(() => 21),
      apparent_temperature_min: dates.map(() => 11),
      precipitation_sum: dates.map(() => 0),
      precipitation_probability_max: dates.map(() => 15),
      windspeed_10m_max: dates.map(() => 14),
      winddirection_10m_dominant: dates.map(() => 220),
      sunrise: dates.map(d => `${d}T04:30`),
      sunset: dates.map(d => `${d}T21:15`),
      uv_index_max: dates.map(() => 6),
    },
  };
}

test('prepareWeatherData trims trailing null forecast days and hours', () => {
  const raw = makeOpenMeteo(48);
  raw.daily.time.push('2026-06-17');
  raw.daily.temperature_2m_min.push(null);
  raw.daily.temperature_2m_max.push(null);
  raw.daily.precipitation_sum.push(null);
  raw.daily.weathercode.push(0);

  const prepared = prepareWeatherData(raw);
  assert.ok(prepared);
  assert.equal(prepared.daily.time.length, 2);
  assert.equal(prepared.hourly.time.length, 48);
  assert.equal(prepareWeatherData(null), null);
});

test('fetchWithTimeout aborts slow requests and fetchAirQuality returns null on timeout', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
    });

  try {
    await assert.rejects(() => fetchWithTimeout('https://example.invalid', 25), /Aborted/);

    globalThis.fetch = () => Promise.reject(new Error('Aborted'));
    const aqi = await fetchAirQuality(52.4, 16.9);
    assert.equal(aqi, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('computeHourlySunPercent respects night, overcast, and cloud-layer weights', () => {
  assert.equal(computeHourlySunPercent(false, 0, 0, 0, 0), 0);
  assert.equal(computeHourlySunPercent(true, 96, 10, 10, 10), 0);
  assert.equal(computeHourlySunPercent(true, 0, 0, 0, 0), 100);
  const highOnly = computeHourlySunPercent(true, 20, 0, 0, 60);
  const lowOnly = computeHourlySunPercent(true, 20, 60, 0, 0);
  assert.ok(highOnly > lowOnly);
  assert.equal(lowOnly, 40);
});

test('getCurrentHourIndex returns matching hour and -1 when forecast expired', () => {
  const times = ['2026-06-15T10:00', '2026-06-15T11:00', '2026-06-15T12:00'];
  const at11 = new Date('2026-06-15T09:15:00Z'); // 11:15 Europe/Warsaw (UTC+2)
  assert.equal(getCurrentHourIndex(times, 'Europe/Warsaw', at11), 1);

  const expired = new Date('2026-06-16T10:00:00Z');
  assert.equal(getCurrentHourIndex(times, 'Europe/Warsaw', expired), -1);
  assert.equal(getLastWeatherHourIndex(times, 'Europe/Warsaw', expired), 2);
});

test('getCommuteAnalysis distinguishes dry ride, rain block, and elevated AQI warning', () => {
  const dry = makeHourly(48);
  const dryResult = getCommuteAnalysis(
    dry,
    5,
    {
      european_aqi: 20,
      hourly: {
        time: dry.time,
        european_aqi: dry.time.map(() => 20),
        pm10: dry.time.map(() => 10),
        pm2_5: dry.time.map(() => 5),
      },
    },
    { departure: '06:00', return: '14:00' },
  );
  assert.equal(dryResult.canRideOverall, 'yes');

  const wet = makeHourly(48, '2026-06-15', {
    precipitation: Array.from({ length: 48 }, (_, i) => (i === 7 ? 2.4 : 0)),
    weathercode: Array.from({ length: 48 }, (_, i) => (i === 7 ? 65 : 1)),
  });
  const wetResult = getCommuteAnalysis(wet, 5, undefined, { departure: '06:00', return: '14:00' });
  assert.equal(wetResult.canRideOverall, 'no');

  const smogResult = getCommuteAnalysis(
    dry,
    5,
    {
      european_aqi: 55,
      hourly: {
        time: dry.time,
        european_aqi: dry.time.map(() => 55),
        pm10: dry.time.map(() => 30),
        pm2_5: dry.time.map(() => 20),
      },
    },
    { departure: '06:00', return: '14:00' },
  );
  assert.equal(smogResult.canRideOverall, 'warning');
  assert.match(smogResult.compactReason, /AQI/);
});

test('calculateSolarPosition and getTwoHourSunshineNowcast compute best window', async () => {
  const noonPos = calculateSolarPosition(52.4064, 16.9252, new Date('2026-06-21T10:30:00Z'));
  assert.equal(noonPos.isDay, true);
  assert.ok(noonPos.elevation > 50);

  const originalFetch = globalThis.fetch;
  const startDate = new Date('2026-06-15T10:00:00Z');
  const startSec = Math.floor(startDate.getTime() / 1000 / 900) * 900;
  const sampleTimes = Array.from({ length: 9 }, (_, i) => startSec + i * 900);
  const durations = [0, 300, 900, 900, 0, 0, 450, 0, 0];

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      timezone: 'Europe/Warsaw',
      minutely_15: {
        time: sampleTimes,
        sunshine_duration: durations,
        cloud_cover: sampleTimes.map(() => 30),
        weather_code: sampleTimes.map(() => 1),
      },
      daily: {
        sunrise: [startSec - 6 * 3600],
        sunset: [startSec + 9 * 3600],
      },
    }),
  });

  try {
    const nowcast = await getTwoHourSunshineNowcast(52.4064, 16.9252, startDate);
    assert.equal(nowcast.isNight, false);
    assert.equal(nowcast.intervals.length, 8);
    assert.equal(nowcast.totalSunshineMinutes, 42.5);
    assert.ok(nowcast.bestWindow);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('buildWidgetSnapshot and formatWidgetUpdatedLabel handle fresh and stale data', () => {
  const base = makeOpenMeteo(48);
  const now = new Date('2026-06-15T10:00:00Z');
  const weather = {
    ...base,
    airQuality: { european_aqi: 25, pm10: 12, pm2_5: 8 },
    meta: { fetchedAt: now.getTime(), fromCache: false, lat: 52.4, lon: 16.9 },
  };
  const loc = {
    name: 'Poznań',
    latitude: 52.4,
    longitude: 16.9,
    source: 'gps',
    updatedAt: now.getTime(),
  };

  const snap = buildWidgetSnapshot(loc, weather, now);
  assert.equal(snap.cityName, 'Poznań');
  assert.equal(snap.hours.length, 10);
  assert.equal(snap.currentTemp, 18);

  const fresh = formatWidgetUpdatedLabel(now.getTime(), '12:00', now.getTime() + 60_000);
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.text, '12:00');

  const staleSameDay = formatWidgetUpdatedLabel(
    now.getTime(),
    '12:00',
    now.getTime() + WIDGET_STALE_AFTER_MS + 60_000,
  );
  assert.equal(staleSameDay.isStale, true);
  assert.equal(staleSameDay.text, 'stare · 12:00');

  const staleNextDay = formatWidgetUpdatedLabel(
    now.getTime(),
    '12:00',
    now.getTime() + 26 * 3600_000,
  );
  assert.equal(staleNextDay.isStale, true);
  assert.match(staleNextDay.text, /^stare · \d{2}\.\d{2}$/);
});

test('compareVersions, parseSha256Checksum and extractUpdateFromRelease work accurately', () => {
  assert.equal(compareVersions('0.3.8', '0.3.7'), 1);
  assert.equal(compareVersions('v0.3.7', '0.3.7'), 0);
  assert.equal(compareVersions('0.3.6', '0.3.7'), -1);
  assert.equal(compareVersions('1.0.0', '0.9.9'), 1);

  const digest = 'a'.repeat(64);
  assert.equal(parseSha256Checksum(`${digest}  Pogoda-Android.apk\n`), digest);
  assert.equal(parseSha256Checksum(`Zmiany:\nSHA-256: \`${digest.toUpperCase()}\``), digest);
  assert.equal(parseSha256Checksum('not-a-hash'), null);

  const update = extractUpdateFromRelease(
    {
      tag_name: 'v0.4.0',
      body: `Nowa wersja\nSHA-256: ${digest}`,
      html_url: 'https://github.com/wierzbacfc/PogodaMobile/releases/tag/v0.4.0',
      assets: [
        { name: 'Pogoda-Android.apk', browser_download_url: 'https://example.com/app.apk', size: 12345 },
        { name: 'Pogoda-Android.apk.sha256', browser_download_url: 'https://example.com/app.apk.sha256', size: 84 },
      ],
    },
    '0.3.7',
  );
  assert.ok(update);
  assert.equal(update.version, '0.4.0');
  assert.equal(update.sha256Url, 'https://example.com/app.apk.sha256');
  assert.equal(update.expectedSha256, digest);

  assert.equal(
    extractUpdateFromRelease({ tag_name: 'v0.4.0', draft: true, assets: [] }, '0.3.7'),
    null,
  );
});
