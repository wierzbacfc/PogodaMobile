import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  fetchAirQuality,
  fetchJsonWithTimeout,
  fetchTextWithTimeout,
  fetchWithTimeout,
  prepareWeatherData,
} = require('../.test-dist/lib/api.js');
const {
  compareVersions,
  extractUpdateFromRelease,
  parseSha256Checksum,
} = require('../.test-dist/lib/app-update-utils.js');
const { getCommuteAnalysis } = require('../.test-dist/lib/cycling.js');
const { fetchCloudTimeline, fetchRadarTimeline } = require('../.test-dist/lib/radar.js');
const {
  calculateSolarPosition,
  detectSatelliteCloudHoles,
  getSunshineNowcast,
  getTwoHourSunshineNowcast,
  parseUncompressedRgbTiff,
} = require('../.test-dist/lib/solar-ray.js');
const {
  computeHourlySunPercent,
  formatCitySubtitle,
  getCurrentHourIndex,
  getLastWeatherHourIndex,
  getPressureTrend,
  selectPrecipLabelIndices,
} = require('../.test-dist/lib/utils.js');
const {
  buildWidgetSnapshot,
  formatWidgetUpdatedLabel,
  shouldSkipWidgetSync,
  WIDGET_MIN_SYNC_INTERVAL_MS,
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

    // Simulate response headers arriving immediately while res.json() / res.text() hangs forever
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: () => new Promise(() => undefined),
      text: () => new Promise(() => undefined),
    });
    await assert.rejects(() => fetchJsonWithTimeout('https://example.invalid', 30), /timed out/i);
    await assert.rejects(() => fetchTextWithTimeout('https://example.invalid', 30), /timed out/i);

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

function buildTestRgbTiff(width, height, pixelsRgb) {
  // Minimal big-endian uncompressed 8-bit RGB TIFF matching EUMETSAT GeoServer format
  const headerSize = 8;
  const entryCount = 6;
  const ifdSize = 2 + entryCount * 12 + 4;
  const stripOffset = headerSize + ifdSize;
  const pixelBytes = width * height * 3;
  const buf = new ArrayBuffer(stripOffset + pixelBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  view.setUint8(0, 0x4d); // 'M'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint16(2, 42, false);
  view.setUint32(4, headerSize, false);
  view.setUint16(headerSize, entryCount, false);
  const writeEntry = (idx, tag, type, count, val) => {
    const o = headerSize + 2 + idx * 12;
    view.setUint16(o, tag, false);
    view.setUint16(o + 2, type, false);
    view.setUint32(o + 4, count, false);
    if (type === 3 && count === 1) view.setUint16(o + 8, val, false);
    else view.setUint32(o + 8, val, false);
  };
  writeEntry(0, 256, 4, 1, width);
  writeEntry(1, 257, 4, 1, height);
  writeEntry(2, 259, 3, 1, 1); // Compression = 1 (none)
  writeEntry(3, 273, 4, 1, stripOffset);
  writeEntry(4, 277, 3, 1, 3); // SamplesPerPixel = 3
  writeEntry(5, 278, 4, 1, height); // RowsPerStrip
  view.setUint32(headerSize + 2 + entryCount * 12, 0, false);
  bytes.set(pixelsRgb, stripOffset);
  return buf;
}

test('parseUncompressedRgbTiff decodes EUMETSAT cloud mask classes accurately', () => {
  // 2x2: cloud (255,255,255), clear land (0,192,0), 50% edge over sea (128,128,255), nodata (0,0,0)
  const tiff = buildTestRgbTiff(2, 2, [
    255, 255, 255,
    0, 192, 0,
    128, 128, 255,
    0, 0, 0,
  ]);
  const parsed = parseUncompressedRgbTiff(tiff);
  assert.ok(parsed);
  assert.equal(parsed.width, 2);
  assert.equal(parsed.height, 2);
  assert.deepEqual(parsed.cells, [100, 0, 50, -1]);
  assert.equal(parsed.validCoverageRatio, 0.75);
});

test('detectSatelliteCloudHoles finds an approaching cloud gap upwind', () => {
  const size = 48;
  const cells = new Array(size * size).fill(95);
  // Create a clear hole band west of center (columns 10..17 -> ~45..95 km west of center)
  for (let y = 0; y < size; y++) {
    for (let x = 10; x <= 17; x++) {
      cells[y * size + x] = 5;
    }
  }
  const lat = 52.4064;
  const lon = 16.9252;
  const dLat = 160 / 111.32;
  const dLon = 160 / (111.32 * Math.cos((lat * Math.PI) / 180));
  const field = {
    width: size,
    height: size,
    minLat: lat - dLat,
    maxLat: lat + dLat,
    minLon: lon - dLon,
    maxLon: lon + dLon,
    radiusKm: 160,
    cells,
    scanTimeIso: '2026-06-15T09:45:00Z',
    validCoverageRatio: 1,
  };
  const wind = { speedKmh: 50, fromDeg: 270, directionCode: 'Zach', directionPl: 'Zachodni', levelLabel: '850 hPa (~1,5 km)' };
  const holes = detectSatelliteCloudHoles(field, lat, lon, wind, 15);
  assert.ok(holes.length >= 1);
  assert.equal(holes[0].source, 'satellite');
  assert.equal(holes[0].directionCode, 'Zach');
  assert.ok(holes[0].clarityPct >= 80);
  assert.ok(holes[0].etaMinutes > 0 && holes[0].etaMinutes < 120);
});

test('calculateSolarPosition and getSunshineNowcast fuse satellite cloud holes with 15-min model', async () => {
  const noonPos = calculateSolarPosition(52.4064, 16.9252, new Date('2026-06-21T10:30:00Z'));
  assert.equal(noonPos.isDay, true);
  assert.ok(noonPos.elevation > 50);

  const originalFetch = globalThis.fetch;
  const startDate = new Date('2026-06-15T10:00:00Z');
  const startSec = Math.floor(startDate.getTime() / 1000 / 900) * 900;
  const sampleTimes = Array.from({ length: 13 }, (_, i) => startSec + i * 900);
  const durations = [0, 0, 300, 900, 900, 900, 300, 0, 0, 0, 0, 0, 0];
  const clouds = [95, 95, 60, 15, 10, 20, 60, 95, 95, 95, 95, 95, 95];

  // Build 48x48 satellite TIFF: mostly cloudy, with a clear hole band upwind (west)
  const size = 48;
  const rgb = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      const isHole = x >= 11 && x <= 19;
      rgb[i] = isHole ? 0 : 255;
      rgb[i + 1] = isHole ? 192 : 255;
      rgb[i + 2] = isHole ? 0 : 255;
    }
  }
  const satTiff = buildTestRgbTiff(size, size, rgb);

  globalThis.fetch = async url => {
    const u = String(url);
    if (u.includes('view.eumetsat.int') && u.includes('GetCapabilities')) {
      return {
        ok: true,
        status: 200,
        text: async () => '<Layer><Name>clm</Name><Dimension name="time">2020-09-01T00:00:00.000Z/2026-06-15T09:45:00.000Z/PT15M</Dimension></Layer>',
      };
    }
    if (u.includes('view.eumetsat.int') && u.includes('GetMap')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({ warning: '99 Default value used: time=2026-06-15T09:45:00.000Z (msg_fes:clm)' }),
        arrayBuffer: async () => satTiff.slice(0),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        timezone: 'Europe/Warsaw',
        minutely_15: {
          time: sampleTimes,
          sunshine_duration: durations,
          cloud_cover: clouds,
          cloud_cover_low: clouds,
          cloud_cover_mid: sampleTimes.map(() => 10),
          cloud_cover_high: sampleTimes.map(() => 10),
          direct_normal_irradiance: clouds.map(c => (c < 40 ? 750 : 20)),
          precipitation: sampleTimes.map(() => 0),
          weather_code: clouds.map(c => (c < 40 ? 1 : 3)),
        },
        hourly: {
          time: [startSec, startSec + 3600],
          wind_speed_850hPa: [48, 48],
          wind_direction_850hPa: [270, 270],
          wind_speed_700hPa: [55, 55],
          wind_direction_700hPa: [270, 270],
          wind_speed_10m: [20, 20],
          wind_direction_10m: [270, 270],
          cloud_cover_low: [80, 80],
          cloud_cover_mid: [20, 20],
        },
        daily: {
          sunrise: [startSec - 6 * 3600],
          sunset: [startSec + 9 * 3600],
        },
      }),
    };
  };

  try {
    const nowcast = await getSunshineNowcast(52.4064, 16.9252, startDate);
    assert.equal(nowcast.isNight, false);
    assert.equal(nowcast.intervals.length, 12);
    assert.equal(nowcast.sourceMode, 'satellite+model');
    assert.ok(nowcast.satellite?.available);
    assert.equal(nowcast.cloudWind?.directionCode, 'Zach');
    assert.ok(nowcast.holes.length >= 1);
    assert.ok(nowcast.bestWindow);
    assert.ok((nowcast.peakProbability ?? 0) >= 60);
    assert.equal(getTwoHourSunshineNowcast, getSunshineNowcast);

    // Outside Meteosat disk (New York) -> clean model-only fallback without satellite call
    const nyNowcast = await getSunshineNowcast(40.7128, -74.006, startDate);
    assert.equal(nyNowcast.sourceMode, 'model-only');
    assert.equal(nyNowcast.satellite, null);

    // Slow body hangs -> timeout error
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: () => new Promise(() => undefined),
      text: () => new Promise(() => undefined),
      arrayBuffer: () => new Promise(() => undefined),
    });
    await assert.rejects(() => getSunshineNowcast(52.4064, 16.9252, startDate, undefined, 30), /timed out/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchRadarTimeline and fetchCloudTimeline parse valid data and enforce body timeouts', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        host: 'https://tilecache.rainviewer.com',
        radar: {
          past: [
            { time: 1700000600, path: '/v2/radar/1700000600' },
            { time: 1700000000, path: '/v2/radar/1700000000' },
            { time: 1700000600, path: '/v2/radar/1700000600' },
          ],
        },
      }),
    });
    const radar = await fetchRadarTimeline(undefined, 200);
    assert.equal(radar.frames.length, 2);
    assert.equal(radar.frames[0].time, 1700000000);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      text: async () =>
        '<Layer><Name>GDPS_15km_TotalCloudCover</Name>' +
        '<Dimension name="time">2026-06-15T12:00:00Z,2026-06-15T13:00:00Z</Dimension>' +
        '<Dimension name="reference_time" default="2026-06-15T06:00:00Z">2026-06-15T06:00:00Z</Dimension>' +
        '</Layer>',
    });
    const clouds = await fetchCloudTimeline(undefined, 200);
    assert.equal(clouds.times.length, 2);
    assert.equal(clouds.referenceTime, '2026-06-15T06:00:00Z');

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: () => new Promise(() => undefined),
      text: () => new Promise(() => undefined),
    });
    await assert.rejects(() => fetchRadarTimeline(undefined, 30), /timed out/i);
    await assert.rejects(() => fetchCloudTimeline(undefined, 30), /timed out/i);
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

test('shouldSkipWidgetSync deduplicates unchanged snapshots within throttle window', () => {
  const base = makeOpenMeteo(24);
  const now = new Date('2026-06-15T10:00:00Z');
  const weather = {
    ...base,
    airQuality: null,
    meta: { fetchedAt: now.getTime(), fromCache: false, lat: 52.4, lon: 16.9 },
  };
  const loc = {
    name: 'Poznań',
    latitude: 52.4,
    longitude: 16.9,
    source: 'gps',
    updatedAt: now.getTime(),
  };
  const snapA = buildWidgetSnapshot(loc, weather, now);
  const first = shouldSkipWidgetSync(null, snapA, now.getTime());
  assert.equal(first.skip, false);

  const prev = { signature: first.signature, syncedAt: now.getTime() };
  const snapSameDifferentFetch = { ...snapA, fetchedAt: now.getTime() + 60_000 };
  assert.equal(shouldSkipWidgetSync(prev, snapSameDifferentFetch, now.getTime() + 60_000).skip, true);

  const snapAfterInterval = shouldSkipWidgetSync(
    prev,
    snapSameDifferentFetch,
    now.getTime() + WIDGET_MIN_SYNC_INTERVAL_MS + 1_000,
  );
  assert.equal(snapAfterInterval.skip, false);

  const snapTempChanged = { ...snapA, currentTemp: 21 };
  assert.equal(shouldSkipWidgetSync(prev, snapTempChanged, now.getTime() + 5_000).skip, false);

  const snapCodeChanged = { ...snapA, weatherCode: 61 };
  assert.equal(shouldSkipWidgetSync(prev, snapCodeChanged, now.getTime() + 5_000).skip, false);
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

test('selectPrecipLabelIndices spaces labels cleanly and preserves peak probability', () => {
  const continuous = [61, 75, 90, 100, 100, 99, 94, 87, 78, 71, 66, 63];
  const picked = [...selectPrecipLabelIndices(continuous, 35)].sort((a, b) => a - b);
  assert.ok(picked.includes(3), 'should include global peak at index 3');
  for (let i = 1; i < picked.length; i++) {
    assert.ok(picked[i] - picked[i - 1] >= 2, `labels ${picked[i - 1]} and ${picked[i]} must be at least 2 apart`);
  }

  const shortShower = [0, 10, 45, 80, 40, 5, 0];
  assert.deepEqual([...selectPrecipLabelIndices(shortShower, 35)], [3]);

  const dry = [0, 5, 10, 20, null, 34];
  assert.equal(selectPrecipLabelIndices(dry, 35).size, 0);
});

test('getPressureTrend detects rising, falling, steady, forward fallback, and missing values', () => {
  assert.deepEqual(getPressureTrend([1010, 1011, 1012, 1013], 3), { direction: 'up', label: 'Rośnie', delta: 3 });
  assert.deepEqual(getPressureTrend([1020, 1018, 1017, 1016], 3), { direction: 'down', label: 'Spada', delta: -4 });
  assert.deepEqual(getPressureTrend([1015, 1015.5, 1015.2, 1016], 3), { direction: 'steady', label: 'Stabilne', delta: 1 });
  assert.deepEqual(getPressureTrend([1010, 1011, 1012, 1014], 0), { direction: 'up', label: 'Rośnie', delta: 4 });
  assert.equal(getPressureTrend([1015], 0), null);
  assert.equal(getPressureTrend([null, undefined], 0), null);
  assert.equal(getPressureTrend(undefined, 0), null);
});

test('formatCitySubtitle avoids repeating city name and handles GPS and Polish regions', () => {
  assert.equal(
    formatCitySubtitle({ name: 'Zurych', source: 'manual', admin1: 'Zurych', country: 'Szwajcaria', countryCode: 'CH' }),
    'Szwajcaria',
  );
  assert.equal(
    formatCitySubtitle({ name: 'Zurych', source: 'manual', admin1: 'zurych' }),
    '',
  );
  assert.equal(
    formatCitySubtitle({ name: 'Kraków', source: 'manual', admin1: 'województwo małopolskie', country: 'Polska' }),
    'Małopolskie',
  );
  assert.equal(
    formatCitySubtitle({ name: 'Poznań', source: 'gps', admin1: 'Wielkopolskie' }),
    'Pozycja GPS',
  );
  assert.equal(
    formatCitySubtitle({ name: 'Poznań', source: 'default', admin1: 'Wielkopolskie' }),
    'Lokalizacja domyślna',
  );
});
