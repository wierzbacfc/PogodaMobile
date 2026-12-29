/**
 * Silnik prognozy nasłonecznienia z detekcją chmur i dziur w chmurach:
 * 1. Obliczenia astronomiczne pozycji słońca (PSA / NOAA).
 * 2. Prawdziwa satelitarna maska chmur EUMETSAT Meteosat (msg_fes:clm, skan co 15 min)
 *    pobierana jako lekka, nieskompresowana siatka 48×48 TIFF (promień 160 km wokół lokalizacji).
 * 3. Wektor ruchu chmur na wysokości 850 hPa (~1,5 km) / 700 hPa (~3 km) + przesunięcie promienia
 *    słońca ku horyzontowi + model 15-minutowy Open-Meteo (w Polsce ICON-D2 2,2 km).
 * 4. Fuzja adwekcji satelitarnej dziur w chmurach i modelu numerycznego -> prawdopodobieństwo
 *    promieni słonecznych (0–100%) na najbliższe 3 godziny (12 kwadransów).
 */
import { fetchBinaryWithTimeout, fetchJsonWithTimeout, fetchTextWithTimeout } from './api';
import { degreesToCardinal, getWindDirectionDetails } from './utils';

export const SOLAR_NOWCAST_TIMEOUT_MS = 10_000;
export const SATELLITE_RADIUS_KM = 160;
export const SATELLITE_GRID_SIZE = 48;
export const RADAR_PREVIEW_SIZE = 24;
export const NOWCAST_INTERVAL_COUNT = 12; // 3 godziny co 15 minut

const EUMETSAT_WMS_BASE = 'https://view.eumetsat.int/geoserver/msg_fes/wms';
const EUMETSAT_CLM_LAYER = 'clm';
const CAPABILITIES_CACHE_MS = 5 * 60_000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;
const QUARTER_SECONDS = 15 * 60;

export interface SolarPosition {
  elevation: number; // Wysokość nad horyzontem w stopniach (-90 do +90)
  azimuth: number; // Azymut w stopniach (0 = N, 90 = E, 180 = S, 270 = W)
  isDay: boolean;
  isGoldenHour: boolean; // 0° < elevation <= 6°
  isBlueHour: boolean; // -4° < elevation <= 0°
}

export interface CloudWindVector {
  speedKmh: number;
  fromDeg: number; // Kierunek meteorologiczny SKĄD nadciągają chmury (0 = N, 90 = E, 180 = S, 270 = W)
  directionCode: string; // np. 'Pn-Zach'
  directionPl: string; // np. 'Płn.-Zach.'
  levelLabel: string; // np. '850 hPa (~1,5 km)'
}

export interface CloudHole {
  distanceKm: number; // Odległość najbliższej krawędzi dziury pod wiatr (0 = już nad lokalizacją)
  centerDistanceKm: number; // Środek dziury pod wiatr (do zaznaczenia na radarze)
  etaMinutes: number; // Za ile minut dotrze nad lokalizację
  durationMinutes: number; // Szacowany czas trwania przejaśnienia
  widthKm: number; // Rozmiar dziury wzdłuż toru wiatru
  clarityPct: number; // Prześwit w środku dziury (0–100%, gdzie 100 = pełna dziura)
  directionCode: string; // Kierunek skąd nadciąga
  source: 'satellite' | 'model';
}

export interface SatelliteCloudField {
  width: number;
  height: number;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  radiusKm: number;
  cells: number[]; // length = width * height, wartości 0..100 (% chmur) lub -1 (brak danych)
  scanTimeIso: string | null;
  validCoverageRatio: number;
}

export interface SatelliteRadarSummary {
  available: boolean;
  scanTimeIso: string | null;
  scanLabel: string | null;
  localCloudCover: number | null; // % chmur bezpośrednio nad lokalizacją (wg satelity)
  horizonCloudCover: number | null; // % chmur na linii promienia słońca (15–35 km ku słońcu)
  gridSize: number; // np. 24 (24×24 do lekkiego podglądu SVG)
  radiusKm: number;
  cells: number[]; // 0..100 lub -1
}

export interface SunshineInterval {
  start: number;
  end: number;
  label: string;
  probability: number | null; // 0–100% prawdopodobieństwa bezpośrednich promieni słonecznych
  sunshineMinutes: number | null; // Szacowane minuty słońca w kwadransie (0–15)
  satelliteCloudCover: number | null; // % chmur z satelity po adwekcji wiatrem
  modelCloudCover: number | null; // % zachmurzenia całkowitego z modelu
  cloudLow: number | null;
  cloudMid: number | null;
  cloudHigh: number | null;
  dni: number | null; // Direct Normal Irradiance (W/m²)
  solarElevation: number;
  solarAzimuth: number;
  isHole: boolean; // Czy ten kwadrans trafia w wykrytą dziurę w chmurach
  isNightInterval: boolean;
  uncertainDueToClouds: boolean;
}

export interface SunshineWindow {
  start: number;
  end: number;
  label: string;
  avgProbability: number;
  sunshineMinutes: number;
}

export interface SolarEvent {
  time: number;
  label: string;
}

export interface SunshineVerdict {
  tone: 'sunny' | 'partly' | 'cloudy' | 'night';
  title: string;
  detail: string;
}

export interface SunshineNowcast {
  intervals: SunshineInterval[];
  averageProbability: number | null;
  peakProbability: number | null;
  currentProbability: number | null;
  totalSunshineMinutes: number | null;
  bestWindow: SunshineWindow | null;
  sunrise: SolarEvent | null;
  sunset: SolarEvent | null;
  isNight: boolean;
  rangeLabel: string;
  horizonHours: number;
  solarPos: SolarPosition;
  cloudWind: CloudWindVector | null;
  satellite: SatelliteRadarSummary | null;
  holes: CloudHole[];
  verdict: SunshineVerdict;
  sourceMode: 'satellite+model' | 'model-only';
}

export type TwoHourSunshineNowcast = SunshineNowcast;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Precyzyjny algorytm astronomiczny obliczający położenie słońca (PSA / NOAA).
 */
export function calculateSolarPosition(lat: number, lon: number, date: Date = new Date()): SolarPosition {
  const time = date.getTime();
  const jd = time / 86400000 + 2440587.5;
  const d = jd - 2451545.0;

  const g = (357.529 + 0.98560028 * d) % 360;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g * DEG_TO_RAD) + 0.02 * Math.sin(2 * g * DEG_TO_RAD)) % 360;
  const e = 23.439 - 0.00000036 * d;

  const sinL = Math.sin(L * DEG_TO_RAD);
  const cosL = Math.cos(L * DEG_TO_RAD);
  const sinE = Math.sin(e * DEG_TO_RAD);
  const cosE = Math.cos(e * DEG_TO_RAD);

  const ra = Math.atan2(cosE * sinL, cosL) * RAD_TO_DEG;
  const dec = Math.asin(sinE * sinL) * RAD_TO_DEG;

  const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  const lmst = (gmst + lon) % 360;
  const H = (lmst - ra) % 360;

  const sinAlt =
    Math.sin(lat * DEG_TO_RAD) * Math.sin(dec * DEG_TO_RAD) +
    Math.cos(lat * DEG_TO_RAD) * Math.cos(dec * DEG_TO_RAD) * Math.cos(H * DEG_TO_RAD);
  const alt = Math.asin(clamp(sinAlt, -1, 1)) * RAD_TO_DEG;

  const cosDenom = Math.cos(lat * DEG_TO_RAD) * Math.cos(alt * DEG_TO_RAD);
  const cosAz = Math.abs(cosDenom) < 1e-9
    ? 0
    : (Math.sin(dec * DEG_TO_RAD) - Math.sin(lat * DEG_TO_RAD) * sinAlt) / cosDenom;
  let az = Math.acos(clamp(cosAz, -1, 1)) * RAD_TO_DEG;
  if (Math.sin(H * DEG_TO_RAD) > 0) az = 360 - az;

  return {
    elevation: Math.round(alt * 100) / 100,
    azimuth: Math.round(az * 10) / 10,
    isDay: alt > 0,
    isGoldenHour: alt > 0 && alt <= 6,
    isBlueHour: alt <= 0 && alt >= -4,
  };
}

/**
 * Przesunięcie geodezyjne po sferze z punktu (lat, lon) o distanceKm w azymucie bearingDeg.
 */
export function movePointKm(
  lat: number,
  lon: number,
  distanceKm: number,
  bearingDeg: number,
): { lat: number; lon: number } {
  if (!Number.isFinite(distanceKm) || Math.abs(distanceKm) < 1e-6) return { lat, lon };
  const angular = distanceKm / EARTH_RADIUS_KM;
  const theta = bearingDeg * DEG_TO_RAD;
  const phi1 = lat * DEG_TO_RAD;
  const lam1 = lon * DEG_TO_RAD;

  const sinPhi2 = Math.sin(phi1) * Math.cos(angular) + Math.cos(phi1) * Math.sin(angular) * Math.cos(theta);
  const phi2 = Math.asin(clamp(sinPhi2, -1, 1));
  const y = Math.sin(theta) * Math.sin(angular) * Math.cos(phi1);
  const x = Math.cos(angular) - Math.sin(phi1) * sinPhi2;
  const lam2 = lam1 + Math.atan2(y, x);

  return {
    lat: phi2 * RAD_TO_DEG,
    lon: ((((lam2 * RAD_TO_DEG) + 540) % 360) - 180),
  };
}

/**
 * Dekoder nieskompresowanego RGB TIFF (8-bit, 3 lub 4 kanały) dla EUMETSAT msg_fes:clm.
 * W EUMETSAT Cloud Mask:
 * - chmura = (255, 255, 255) -> R = 255
 * - bezchmurny ląd = (0, 192, 0) -> R = 0
 * - bezchmurne morze = (0, 0, 255) -> R = 0
 * - poza dyskiem satelity / brak danych = (0, 0, 0) -> -1
 * Interpolacja dwuliniowa zachowuje liniowość kanału R względem udziału chmur (0..100%).
 */
export function parseUncompressedRgbTiff(
  buffer: ArrayBuffer,
): { width: number; height: number; cells: number[]; validCoverageRatio: number } | null {
  if (!buffer || buffer.byteLength < 16) return null;
  const view = new DataView(buffer);
  const b0 = view.getUint8(0);
  const b1 = view.getUint8(1);
  const littleEndian = b0 === 0x49 && b1 === 0x49; // 'II'
  const bigEndian = b0 === 0x4d && b1 === 0x4d; // 'MM'
  if (!littleEndian && !bigEndian) return null;
  if (view.getUint16(2, littleEndian) !== 42) return null;

  const ifdOffset = view.getUint32(4, littleEndian);
  if (ifdOffset < 8 || ifdOffset + 2 > buffer.byteLength) return null;
  const entryCount = view.getUint16(ifdOffset, littleEndian);
  if (ifdOffset + 2 + entryCount * 12 > buffer.byteLength) return null;

  let width = 0;
  let height = 0;
  let compression = 1;
  let samplesPerPixel = 3;
  let rowsPerStrip = 0;
  let stripOffsets: number[] = [];

  const readInlineOrArray = (type: number, count: number, valueOffset: number): number[] => {
    const typeSize = type === 3 ? 2 : type === 4 ? 4 : 1;
    const totalBytes = count * typeSize;
    const start = totalBytes <= 4 ? valueOffset : view.getUint32(valueOffset, littleEndian);
    if (start < 0 || start + totalBytes > buffer.byteLength) return [];
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const pos = start + i * typeSize;
      if (type === 3) out.push(view.getUint16(pos, littleEndian));
      else if (type === 4) out.push(view.getUint32(pos, littleEndian));
      else out.push(view.getUint8(pos));
    }
    return out;
  };

  for (let i = 0; i < entryCount; i++) {
    const base = ifdOffset + 2 + i * 12;
    const tag = view.getUint16(base, littleEndian);
    const type = view.getUint16(base + 2, littleEndian);
    const count = view.getUint32(base + 4, littleEndian);
    const vals = readInlineOrArray(type, count, base + 8);
    if (!vals.length) continue;
    if (tag === 256) width = vals[0];
    else if (tag === 257) height = vals[0];
    else if (tag === 259) compression = vals[0];
    else if (tag === 273) stripOffsets = vals;
    else if (tag === 277) samplesPerPixel = vals[0];
    else if (tag === 278) rowsPerStrip = vals[0];
  }

  if (width <= 0 || height <= 0 || width > 512 || height > 512) return null;
  if (compression !== 1 || samplesPerPixel < 3 || stripOffsets.length === 0) return null;
  const rps = rowsPerStrip > 0 ? rowsPerStrip : height;
  const bytes = new Uint8Array(buffer);
  const cells = new Array<number>(width * height).fill(-1);
  let validCount = 0;

  for (let y = 0; y < height; y++) {
    const stripIndex = Math.floor(y / rps);
    const stripOffset = stripOffsets[stripIndex];
    if (stripOffset === undefined) continue;
    const rowInStrip = y - stripIndex * rps;
    const rowStart = stripOffset + rowInStrip * width * samplesPerPixel;
    if (rowStart + width * samplesPerPixel > bytes.length) continue;

    for (let x = 0; x < width; x++) {
      const idx = rowStart + x * samplesPerPixel;
      const r = bytes[idx];
      const g = bytes[idx + 1];
      const b = bytes[idx + 2];
      // Czarne piksele (0,0,0) oznaczają brak zasięgu satelity Meteosat
      if (r < 8 && g < 8 && b < 8) {
        cells[y * width + x] = -1;
      } else {
        cells[y * width + x] = Math.round((r / 255) * 100);
        validCount++;
      }
    }
  }

  return {
    width,
    height,
    cells,
    validCoverageRatio: validCount / (width * height),
  };
}

let cachedScanMeta: { iso: string; fetchedAt: number } | null = null;

async function fetchLatestEumetsatScanTime(signal?: AbortSignal): Promise<string | null> {
  if (cachedScanMeta && Date.now() - cachedScanMeta.fetchedAt < CAPABILITIES_CACHE_MS) {
    return cachedScanMeta.iso;
  }
  try {
    const url = `${EUMETSAT_WMS_BASE}?service=WMS&version=1.3.0&request=GetCapabilities`;
    const res = await fetchTextWithTimeout(url, 4500, { signal });
    if (!res.ok || !res.data) return cachedScanMeta?.iso ?? null;
    const clmIdx = res.data.indexOf(`<Name>${EUMETSAT_CLM_LAYER}</Name>`);
    if (clmIdx < 0) return cachedScanMeta?.iso ?? null;
    const endIdx = res.data.indexOf('</Layer>', clmIdx);
    const block = res.data.slice(clmIdx, endIdx < 0 ? undefined : endIdx);
    const match = block.match(/\/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\/PT15M/);
    if (match?.[1] && Number.isFinite(Date.parse(match[1]))) {
      cachedScanMeta = { iso: match[1], fetchedAt: Date.now() };
      return match[1];
    }
    return cachedScanMeta?.iso ?? null;
  } catch {
    return cachedScanMeta?.iso ?? null;
  }
}

function parseWarningScanTime(headers: Headers | null): string | null {
  const warning = headers?.get('warning');
  if (!warning) return null;
  const m = warning.match(/time=(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/);
  return m?.[1] && Number.isFinite(Date.parse(m[1])) ? m[1] : null;
}

export function isWithinMeteosatCoverage(lat: number, lon: number): boolean {
  return Math.abs(lat) <= 64 && lon >= -62 && lon <= 62;
}

/**
 * Pobiera aktualne pole chmur z satelity EUMETSAT Meteosat (msg_fes:clm)
 * w kwadracie o promieniu ~160 km wokół lokalizacji użytkownika.
 */
export async function fetchSatelliteCloudField(
  lat: number,
  lon: number,
  signal?: AbortSignal,
  timeoutMs = 7000,
): Promise<SatelliteCloudField | null> {
  if (!isWithinMeteosatCoverage(lat, lon)) return null;

  const dLat = SATELLITE_RADIUS_KM / 111.32;
  const cosLat = Math.max(0.25, Math.cos(lat * DEG_TO_RAD));
  const dLon = SATELLITE_RADIUS_KM / (111.32 * cosLat);
  const minLat = clamp(lat - dLat, -85, 85);
  const maxLat = clamp(lat + dLat, -85, 85);
  const minLon = clamp(lon - dLon, -180, 180);
  const maxLon = clamp(lon + dLon, -180, 180);
  const bbox = `${minLat.toFixed(4)},${minLon.toFixed(4)},${maxLat.toFixed(4)},${maxLon.toFixed(4)}`;

  // Równolegle pytamy o najnowszy czas skanu i pobieramy siatkę TIFF (omijając 7-dniowy cache nagłówkiem i kubełkiem 15-min)
  const quarterBucket = Math.floor(Date.now() / (15 * 60_000));
  const knownTime = cachedScanMeta && Date.now() - cachedScanMeta.fetchedAt < CAPABILITIES_CACHE_MS
    ? cachedScanMeta.iso
    : null;
  const timeParam = knownTime ? `&TIME=${encodeURIComponent(knownTime)}` : `&_q=${quarterBucket}`;
  const mapUrl = `${EUMETSAT_WMS_BASE}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${EUMETSAT_CLM_LAYER}&CRS=EPSG:4326&BBOX=${bbox}&WIDTH=${SATELLITE_GRID_SIZE}&HEIGHT=${SATELLITE_GRID_SIZE}&FORMAT=image/tiff${timeParam}`;

  try {
    const [mapRes, capScanIso] = await Promise.all([
      fetchBinaryWithTimeout(mapUrl, timeoutMs, { signal, cache: 'no-store' }),
      fetchLatestEumetsatScanTime(signal),
    ]);
    if (!mapRes.ok || !mapRes.data) return null;
    const parsed = parseUncompressedRgbTiff(mapRes.data);
    if (!parsed || parsed.validCoverageRatio < 0.35) return null;

    const scanTimeIso = parseWarningScanTime(mapRes.headers) ?? capScanIso ?? knownTime;
    return {
      width: parsed.width,
      height: parsed.height,
      minLat,
      maxLat,
      minLon,
      maxLon,
      radiusKm: SATELLITE_RADIUS_KM,
      cells: parsed.cells,
      scanTimeIso,
      validCoverageRatio: parsed.validCoverageRatio,
    };
  } catch {
    return null;
  }
}

/**
 * Próbkuje pole satelitarne w punkcie (lat, lon) z uśrednianiem w promieniu `halfWindowCells`
 * (domyślnie 1 = okno 3×3 piksele ≈ 18×18 km, eliminujące szum pojedynczego piksela).
 */
export function sampleSatelliteCloud(
  field: SatelliteCloudField,
  lat: number,
  lon: number,
  halfWindowCells = 1,
): number | null {
  if (lat < field.minLat || lat > field.maxLat || lon < field.minLon || lon > field.maxLon) {
    return null;
  }
  const fx = ((lon - field.minLon) / (field.maxLon - field.minLon)) * field.width - 0.5;
  const fy = ((field.maxLat - lat) / (field.maxLat - field.minLat)) * field.height - 0.5;
  const cx = Math.round(fx);
  const cy = Math.round(fy);

  let weightedSum = 0;
  let totalWeight = 0;
  for (let dy = -halfWindowCells; dy <= halfWindowCells; dy++) {
    const py = cy + dy;
    if (py < 0 || py >= field.height) continue;
    for (let dx = -halfWindowCells; dx <= halfWindowCells; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= field.width) continue;
      const val = field.cells[py * field.width + px];
      if (val < 0) continue;
      // Środek ma większą wagę niż sąsiedzi
      const w = dx === 0 && dy === 0 ? 2 : 1;
      weightedSum += val * w;
      totalWeight += w;
    }
  }
  if (totalWeight <= 0) return null;
  return Math.round(weightedSum / totalWeight);
}

function downsampleSatelliteGrid(field: SatelliteCloudField, targetSize: number): number[] {
  const out = new Array<number>(targetSize * targetSize).fill(-1);
  const scaleX = field.width / targetSize;
  const scaleY = field.height / targetSize;
  for (let ty = 0; ty < targetSize; ty++) {
    const y0 = Math.floor(ty * scaleY);
    const y1 = Math.max(y0 + 1, Math.floor((ty + 1) * scaleY));
    for (let tx = 0; tx < targetSize; tx++) {
      const x0 = Math.floor(tx * scaleX);
      const x1 = Math.max(x0 + 1, Math.floor((tx + 1) * scaleX));
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const v = field.cells[y * field.width + x];
          if (v >= 0) {
            sum += v;
            count++;
          }
        }
      }
      out[ty * targetSize + tx] = count > 0 ? Math.round(sum / count) : -1;
    }
  }
  return out;
}

function averageCircularAngles(angles: { deg: number; weight: number }[]): number {
  let sinSum = 0;
  let cosSum = 0;
  for (const a of angles) {
    sinSum += Math.sin(a.deg * DEG_TO_RAD) * a.weight;
    cosSum += Math.cos(a.deg * DEG_TO_RAD) * a.weight;
  }
  return ((Math.atan2(sinSum, cosSum) * RAD_TO_DEG) + 360) % 360;
}

interface HourlyWindInput {
  time?: number[];
  wind_speed_850hPa?: (number | null)[];
  wind_direction_850hPa?: (number | null)[];
  wind_speed_700hPa?: (number | null)[];
  wind_direction_700hPa?: (number | null)[];
  wind_speed_10m?: (number | null)[];
  wind_direction_10m?: (number | null)[];
  cloud_cover_low?: (number | null)[];
  cloud_cover_mid?: (number | null)[];
}

function resolveCloudWindVector(hourly: HourlyWindInput | undefined, nowSec: number): CloudWindVector | null {
  if (!hourly?.time?.length) return null;
  const times = hourly.time;
  let idx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i++) {
    const diff = Math.abs(times[i] - nowSec);
    if (diff < bestDiff) {
      bestDiff = diff;
      idx = i;
    }
  }

  const spd850 = hourly.wind_speed_850hPa?.[idx];
  const dir850 = hourly.wind_direction_850hPa?.[idx];
  const spd700 = hourly.wind_speed_700hPa?.[idx];
  const dir700 = hourly.wind_direction_700hPa?.[idx];
  const spd10 = hourly.wind_speed_10m?.[idx];
  const dir10 = hourly.wind_direction_10m?.[idx];
  const cLow = hourly.cloud_cover_low?.[idx] ?? 0;
  const cMid = hourly.cloud_cover_mid?.[idx] ?? 0;

  const has850 = typeof spd850 === 'number' && Number.isFinite(spd850) && typeof dir850 === 'number' && Number.isFinite(dir850);
  const has700 = typeof spd700 === 'number' && Number.isFinite(spd700) && typeof dir700 === 'number' && Number.isFinite(dir700);
  const has10 = typeof spd10 === 'number' && Number.isFinite(spd10) && typeof dir10 === 'number' && Number.isFinite(dir10);

  let speedKmh: number;
  let fromDeg: number;
  let levelLabel: string;

  if (has850 && has700 && cMid > cLow + 20 && cLow < 35) {
    // Głównie średnie chmury -> mieszanka 700 hPa (70%) + 850 hPa (30%)
    speedKmh = spd700 * 0.7 + spd850 * 0.3;
    fromDeg = averageCircularAngles([{ deg: dir700, weight: 0.7 }, { deg: dir850, weight: 0.3 }]);
    levelLabel = '700 hPa (~3 km)';
  } else if (has850) {
    speedKmh = spd850;
    fromDeg = dir850;
    levelLabel = '850 hPa (~1,5 km)';
  } else if (has700) {
    speedKmh = spd700;
    fromDeg = dir700;
    levelLabel = '700 hPa (~3 km)';
  } else if (has10) {
    speedKmh = spd10 * 1.4;
    fromDeg = dir10;
    levelLabel = '10 m (szac.)';
  } else {
    return null;
  }

  const normalizedDeg = ((fromDeg % 360) + 360) % 360;
  const dirInfo = getWindDirectionDetails(normalizedDeg);
  return {
    speedKmh: Math.round(speedKmh),
    fromDeg: Math.round(normalizedDeg),
    directionCode: dirInfo.code,
    directionPl: dirInfo.pl,
    levelLabel,
  };
}

/**
 * Szacunkowe natężenie promieniowania bezpośredniego (DNI, W/m²) dla czystego nieba
 * na podstawie modelu Kasten/Meinel dla zadanej elewacji słońca.
 */
function clearSkyDni(elevationDeg: number): number {
  if (elevationDeg <= 0.5) return 0;
  const sinEl = Math.sin(elevationDeg * DEG_TO_RAD);
  const airMass = 1 / (sinEl + 0.15 * Math.pow(elevationDeg + 3.885, -1.253));
  return 1361 * Math.pow(0.7, Math.pow(Math.min(airMass, 20), 0.678));
}

function effectiveCloudOpacity(
  total: number | null,
  low: number | null,
  mid: number | null,
  high: number | null,
): number | null {
  const hasLayers = low !== null || mid !== null || high !== null;
  if (!hasLayers && total === null) return null;

  let layerOpacity: number | null = null;
  if (hasLayers) {
    const l = clamp((low ?? 0) / 100, 0, 1);
    const m = clamp((mid ?? 0) / 100, 0, 1);
    const h = clamp((high ?? 0) / 100, 0, 1);
    // Niezależne nakładanie warstw z fizycznymi wagami optycznymi (cirrus przepuszcza większość światła)
    layerOpacity = 1 - (1 - 0.94 * l) * (1 - 0.68 * m) * (1 - 0.25 * h);
  }

  if (total === null) return layerOpacity;
  const totalFrac = clamp(total / 100, 0, 1);
  if (layerOpacity === null) return totalFrac;

  // Gdy wszystkie warstwy są niskie lub gęste, zachowaj silniejsze tłumienie; przy samych cirrusach pozwól na światło
  const onlyHighClouds = (low ?? 0) < 15 && (mid ?? 0) < 20 && (high ?? 0) >= 40;
  if (onlyHighClouds) return layerOpacity;
  return Math.max(layerOpacity, totalFrac * 0.85);
}

function satelliteWeightForMinutes(minutesAhead: number): number {
  if (minutesAhead <= 30) return 0.65;
  if (minutesAhead <= 60) return 0.50;
  if (minutesAhead <= 90) return 0.35;
  if (minutesAhead <= 120) return 0.22;
  return 0.12;
}

/**
 * Skanuje korytarz pod wiatr w siatce satelitarnej (co 8 km od 0 do 150 km)
 * i wykrywa spójne dziury / prześwity w pokrywie chmur zmierzające w stronę lokalizacji.
 */
export function detectSatelliteCloudHoles(
  field: SatelliteCloudField,
  lat: number,
  lon: number,
  cloudWind: CloudWindVector | null,
  scanAgeMin: number,
): CloudHole[] {
  const speed = cloudWind?.speedKmh ?? 25;
  const fromDeg = cloudWind?.fromDeg ?? 270;
  const dirCode = cloudWind?.directionCode ?? degreesToCardinal(fromDeg);
  const maxTrackKm = Math.min(field.radiusKm - 10, Math.max(45, speed * 3.1));
  const stepKm = 8;
  const scanShiftKm = speed * (scanAgeMin / 60);

  const samples: { distKm: number; cloud: number }[] = [];
  for (let dist = 0; dist <= maxTrackKm; dist += stepKm) {
    const pt = movePointKm(lat, lon, dist + scanShiftKm, fromDeg);
    const val = sampleSatelliteCloud(field, pt.lat, pt.lon, 1);
    if (val === null) break;
    samples.push({ distKm: dist, cloud: val });
  }
  if (samples.length < 3) return [];

  const avgCloud = samples.reduce((s, p) => s + p.cloud, 0) / samples.length;
  const maxCloud = Math.max(...samples.map(p => p.cloud));
  // Całkowicie bezchmurne niebo w całym korytarzu -> nie raportujemy „dziury w chmurach”, bo chmur po prostu nie ma
  if (avgCloud < 22 && maxCloud < 45) return [];

  const holes: CloudHole[] = [];
  let inHole = false;
  let startDist = 0;
  let minCloud = 100;
  let holeSamples = 0;

  const closeHole = (endDist: number) => {
    const widthKm = Math.max(stepKm, endDist - startDist);
    const centerDist = startDist + widthKm / 2;
    const effectiveSpeed = Math.max(8, speed);
    const etaMinutes = Math.round((startDist / effectiveSpeed) * 60);
    const durationMinutes = Math.max(10, Math.round((widthKm / effectiveSpeed) * 60));
    if (etaMinutes <= 185 && holeSamples >= 1) {
      holes.push({
        distanceKm: Math.round(startDist),
        centerDistanceKm: Math.round(centerDist),
        etaMinutes,
        durationMinutes: Math.min(180, durationMinutes),
        widthKm: Math.round(widthKm),
        clarityPct: clamp(100 - minCloud, 0, 100),
        directionCode: dirCode,
        source: 'satellite',
      });
    }
  };

  for (const s of samples) {
    if (s.cloud <= 45) {
      if (!inHole) {
        inHole = true;
        startDist = s.distKm;
        minCloud = s.cloud;
        holeSamples = 1;
      } else {
        minCloud = Math.min(minCloud, s.cloud);
        holeSamples++;
      }
    } else if (inHole) {
      closeHole(s.distKm);
      inHole = false;
      holeSamples = 0;
    }
  }
  if (inHole) {
    closeHole(samples[samples.length - 1].distKm + stepKm);
  }

  return holes.slice(0, 3);
}

function detectModelCloudHoles(
  intervals: SunshineInterval[],
  cloudWind: CloudWindVector | null,
): CloudHole[] {
  const dayIntervals = intervals.filter(i => !i.isNightInterval && i.probability !== null);
  if (!dayIntervals.length) return [];
  const hasCloudyPeriod = dayIntervals.some(i => (i.probability ?? 0) < 40);
  if (!hasCloudyPeriod) return [];

  const speed = cloudWind?.speedKmh ?? 25;
  const dirCode = cloudWind?.directionCode ?? 'Zach';
  const holes: CloudHole[] = [];
  let startIdx = -1;
  let maxProb = 0;

  const closeHole = (endIdx: number) => {
    const startMin = startIdx * 15;
    const durationMin = (endIdx - startIdx) * 15;
    const distKm = Math.round((speed * startMin) / 60);
    const widthKm = Math.max(8, Math.round((speed * durationMin) / 60));
    holes.push({
      distanceKm: distKm,
      centerDistanceKm: Math.round(distKm + widthKm / 2),
      etaMinutes: startMin,
      durationMinutes: durationMin,
      widthKm,
      clarityPct: maxProb,
      directionCode: dirCode,
      source: 'model',
    });
  };

  for (let i = 0; i < intervals.length; i++) {
    const it = intervals[i];
    const isClearWindow = !it.isNightInterval && (it.probability ?? 0) >= 45;
    if (isClearWindow) {
      if (startIdx < 0) {
        startIdx = i;
        maxProb = it.probability ?? 0;
      } else {
        maxProb = Math.max(maxProb, it.probability ?? 0);
      }
    } else if (startIdx >= 0) {
      closeHole(i);
      startIdx = -1;
      maxProb = 0;
    }
  }
  if (startIdx >= 0) closeHole(intervals.length);
  return holes.slice(0, 3);
}

function validSolarTimes(times: (number | null)[] = []): number[] {
  return times.filter((time): time is number => time !== null && Number.isFinite(time));
}

function formatDurationMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function buildVerdict(params: {
  isNight: boolean;
  sunrise: SolarEvent | null;
  sunriseInWindow: boolean;
  averageProbability: number | null;
  peakProbability: number | null;
  totalSunshineMinutes: number | null;
  bestWindow: SunshineWindow | null;
  holes: CloudHole[];
  cloudWind: CloudWindVector | null;
  satellite: SatelliteRadarSummary | null;
}): SunshineVerdict {
  const {
    isNight,
    sunrise,
    sunriseInWindow,
    averageProbability,
    peakProbability,
    totalSunshineMinutes,
    bestWindow,
    holes,
    cloudWind,
    satellite,
  } = params;

  if (isNight) {
    const satNote = satellite?.available && satellite.localCloudCover !== null
      ? ` Aktualnie nad lokalizacją ${satellite.localCloudCover}% chmur wg satelity.`
      : '';
    return {
      tone: 'night',
      title: 'Słońce poniżej horyzontu',
      detail: sunrise
        ? `Najbliższy wschód słońca o ${sunrise.label}.${satNote}`
        : `Najbliższe 3 godziny przypadają po zmroku.${satNote}`,
    };
  }

  const windNote = cloudWind && cloudWind.speedKmh >= 6
    ? `Chmury płyną z ${cloudWind.directionCode} (${cloudWind.speedKmh} km/h).`
    : '';
  const sunrisePrefix = sunriseInWindow && sunrise ? `Wschód słońca o ${sunrise.label}. ` : '';
  const avg = averageProbability ?? 0;
  const peak = peakProbability ?? 0;
  const mins = totalSunshineMinutes !== null ? Math.round(totalSunshineMinutes) : null;
  const nextHole = holes[0] ?? null;

  if (avg >= 70) {
    const clearWind = cloudWind && cloudWind.speedKmh >= 6
      ? `Korytarz pod wiatr (${cloudWind.directionCode}, ${cloudWind.speedKmh} km/h) pozostaje czysty.`
      : 'Brak napływających chmur w najbliższej okolicy.';
    return {
      tone: 'sunny',
      title: mins !== null ? `Dużo słońca · szansa ~${avg}%` : `Dużo słońca · ok. ${avg}%`,
      detail: satellite?.available
        ? `${sunrisePrefix}Satelita potwierdza czyste niebo w korytarzu napływu. ${clearWind}`.trim()
        : `${sunrisePrefix}Niewielkie zachmurzenie w najbliższych 3 godzinach. ${clearWind}`.trim(),
    };
  }

  if (nextHole && peak >= 35) {
    const where = nextHole.distanceKm <= 6
      ? 'Nad Twoją lokalizacją otwiera się prześwit w chmurach'
      : `Wykryto dziurę w chmurach ${nextHole.distanceKm} km na ${nextHole.directionCode}`;
    const timing = nextHole.etaMinutes <= 10
      ? `przejaśnienie już teraz (ok. ${formatDurationMinutes(nextHole.durationMinutes)})`
      : `dotrze za ok. ${formatDurationMinutes(nextHole.etaMinutes)}`;
    const windowPart = bestWindow ? ` Najlepsze okno: ${bestWindow.label} (${bestWindow.avgProbability}%).` : '';
    return {
      tone: 'partly',
      title: `Wykryto przejaśnienia · do ${peak}%`,
      detail: `${sunrisePrefix}${where} — ${timing}.${windowPart}`,
    };
  }

  if (peak >= 35 || (mins !== null && mins >= 20)) {
    return {
      tone: 'partly',
      title: `Możliwe przejaśnienia · do ${peak}%`,
      detail: bestWindow
        ? `${sunrisePrefix}Największa szansa na promienie słoneczne między ${bestWindow.label} (śr. ${bestWindow.avgProbability}%). ${windNote}`.trim()
        : `${sunrisePrefix}Częściowe rozpogodzenia między chmurami w ciągu najbliższych 3 godzin. ${windNote}`.trim(),
    };
  }

  if (satellite?.available && satellite.horizonCloudCover !== null && satellite.horizonCloudCover < 40 && (satellite.localCloudCover ?? 100) >= 75) {
    return {
      tone: 'partly',
      title: `Prześwit na horyzoncie · do ${Math.max(peak, 25)}%`,
      detail: `${sunrisePrefix}Nad głową utrzymują się chmury (${satellite.localCloudCover}%), ale w kierunku słońca widać jaśniejszy pas (${satellite.horizonCloudCover}% chmur). ${windNote}`.trim(),
    };
  }

  return {
    tone: 'cloudy',
    title: peak <= 10 ? `Zwarta pokrywa chmur · ${peak}%` : `Słaba szansa na słońce · do ${peak}%`,
    detail: satellite?.available
      ? `${sunrisePrefix}Satelita nie wykrywa większych dziur w chmurach w pasie ${SATELLITE_RADIUS_KM} km pod wiatr. ${windNote}`.trim()
      : `${sunrisePrefix}Gęste zachmurzenie blokuje bezpośrednie promienie w najbliższych 3 godzinach. ${windNote}`.trim(),
  };
}

interface OpenMeteoSolarResponse {
  timezone?: string;
  minutely_15?: {
    time?: number[];
    sunshine_duration?: (number | null)[];
    cloud_cover?: (number | null)[];
    cloud_cover_low?: (number | null)[];
    cloud_cover_mid?: (number | null)[];
    cloud_cover_high?: (number | null)[];
    direct_normal_irradiance?: (number | null)[];
    precipitation?: (number | null)[];
    weather_code?: (number | null)[];
  };
  hourly?: HourlyWindInput;
  daily?: { sunrise?: (number | null)[]; sunset?: (number | null)[] };
}

/**
 * Główna funkcja nowcastingu nasłonecznienia na najbliższe 3 godziny (12 kwadransów):
 * łączy obserwacje chmur z satelity EUMETSAT przesuwane wektorem wiatru chmur (850/700 hPa)
 * oraz dane 15-minutowe Open-Meteo (ICON-D2 w Europie).
 */
export async function getSunshineNowcast(
  lat: number,
  lon: number,
  startDate = new Date(),
  signal?: AbortSignal,
  timeoutMs = SOLAR_NOWCAST_TIMEOUT_MS,
): Promise<SunshineNowcast> {
  const query = [
    `latitude=${lat}`,
    `longitude=${lon}`,
    'minutely_15=sunshine_duration,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,direct_normal_irradiance,precipitation,weather_code',
    'hourly=wind_speed_850hPa,wind_direction_850hPa,wind_speed_700hPa,wind_direction_700hPa,wind_speed_10m,wind_direction_10m,cloud_cover_low,cloud_cover_mid',
    'daily=sunrise,sunset',
    'forecast_days=2',
    'timezone=auto',
    'timeformat=unixtime',
  ].join('&');

  const [omResponse, satField] = await Promise.all([
    fetchJsonWithTimeout<OpenMeteoSolarResponse>(
      `https://api.open-meteo.com/v1/forecast?${query}`,
      timeoutMs,
      { signal },
    ),
    fetchSatelliteCloudField(lat, lon, signal, Math.min(timeoutMs, 7000)),
  ]);

  if (!omResponse.ok || !omResponse.data) throw new Error(`HTTP ${omResponse.status}`);
  const data = omResponse.data;
  const intervalCount = NOWCAST_INTERVAL_COUNT;
  const start = Math.floor(startDate.getTime() / 1000 / QUARTER_SECONDS) * QUARTER_SECONDS;
  const end = start + intervalCount * QUARTER_SECONDS;
  const nowSec = Math.floor(startDate.getTime() / 1000);

  let formatHour: Intl.DateTimeFormat;
  try {
    formatHour = new Intl.DateTimeFormat('pl-PL', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: data.timezone ?? 'UTC',
    });
  } catch {
    formatHour = new Intl.DateTimeFormat('pl-PL', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    });
  }
  const formatTime = (seconds: number) => formatHour.format(seconds * 1000);

  const cloudWind = resolveCloudWindVector(data.hourly, nowSec);
  const solarPosNow = calculateSolarPosition(lat, lon, startDate);

  // Wiek skanu satelity (do kompensacji przesunięcia chmur od chwili wykonania zdjęcia z orbity)
  let scanAgeMin = 15;
  if (satField?.scanTimeIso) {
    const scanMs = Date.parse(satField.scanTimeIso);
    if (Number.isFinite(scanMs)) {
      scanAgeMin = clamp((startDate.getTime() - scanMs) / 60_000, 0, 45);
    }
  }

  const series = data.minutely_15;
  const samples = new Map(
    series?.time?.map((time, index) => [
      time,
      {
        duration: series.sunshine_duration?.[index] ?? null,
        cloud: series.cloud_cover?.[index] ?? null,
        low: series.cloud_cover_low?.[index] ?? null,
        mid: series.cloud_cover_mid?.[index] ?? null,
        high: series.cloud_cover_high?.[index] ?? null,
        dni: series.direct_normal_irradiance?.[index] ?? null,
        precip: series.precipitation?.[index] ?? null,
        weatherCode: series.weather_code?.[index] ?? null,
      },
    ]),
  );

  const sunrises = validSolarTimes(data.daily?.sunrise);
  const sunsets = validSolarTimes(data.daily?.sunset);
  const sunrise = sunrises.find(time => time >= start);
  const sunset = sunsets.find(time => time >= start && time <= end) ?? sunsets[0];
  const lastSunrise = sunrises.findLast(time => time <= start);
  const lastSunset = sunsets.findLast(time => time <= start);
  const isBelowHorizon = (time: number) =>
    calculateSolarPosition(lat, lon, new Date(time * 1000)).elevation < -0.833;

  const intervals: SunshineInterval[] = Array.from({ length: intervalCount }, (_, index) => {
    const from = start + index * QUARTER_SECONDS;
    const to = from + QUARTER_SECONDS;
    const midTime = (from + to) / 2;
    const posStart = calculateSolarPosition(lat, lon, new Date(from * 1000));
    const posMid = calculateSolarPosition(lat, lon, new Date(midTime * 1000));
    const posEnd = calculateSolarPosition(lat, lon, new Date(to * 1000));

    // Ułamek kwadransa, w którym słońce jest ponad horyzontem (-0.833° uwzględnia refrakcję)
    const startUp = posStart.elevation >= -0.833;
    const midUp = posMid.elevation >= -0.833;
    const endUp = posEnd.elevation >= -0.833;
    let daylightFraction = 0;
    if (startUp && endUp) daylightFraction = 1;
    else if (!startUp && !endUp && !midUp) daylightFraction = 0;
    else {
      // Dokładne wyznaczenie momentu przecięcia horyzontu w tym kwadransie
      const crossing = [sunrise, sunset].find(t => t !== undefined && t >= from && t <= to);
      if (crossing !== undefined) {
        daylightFraction = startUp
          ? clamp((crossing - from) / QUARTER_SECONDS, 0, 1)
          : clamp((to - crossing) / QUARTER_SECONDS, 0, 1);
      } else {
        daylightFraction = midUp ? 0.5 : 0.2;
      }
    }

    const isNightInterval = daylightFraction <= 0.02;
    const sample = samples.get(to) ?? samples.get(from);
    const prevSample = samples.get(from);

    const modelCloud = sample?.cloud ?? null;
    const cloudLow = sample?.low ?? null;
    const cloudMid = sample?.mid ?? null;
    const cloudHigh = sample?.high ?? null;
    const dni = sample?.dni ?? null;
    const precip = sample?.precip ?? null;
    const weatherCode = sample?.weatherCode ?? null;

    // Adwekcja satelitarna: gdzie TERAZ na zdjęciu satelitarnym są chmury, które za `minutesAhead`
    // przetną promień słońca nad naszą lokalizacją?
    const minutesAhead = index * 15 + 7.5;
    let satelliteCloudCover: number | null = null;
    if (satField) {
      // 1. Przesunięcie promienia słońca do warstwy chmur niskich (~1,5 km) w kierunku azymutu słońca
      const rayShiftKm = posMid.elevation > 1.5
        ? Math.min(28, 1.5 / Math.tan(posMid.elevation * DEG_TO_RAD))
        : 0;
      const rayAnchor = rayShiftKm > 1
        ? movePointKm(lat, lon, rayShiftKm, posMid.azimuth)
        : { lat, lon };
      // 2. Cofnięcie pod wiatr o drogę pokonaną przez chmury w (minutesAhead + scanAgeMin)
      const advectKm = cloudWind
        ? cloudWind.speedKmh * ((minutesAhead + scanAgeMin) / 60)
        : 0;
      const samplePt = advectKm > 0.5 && cloudWind
        ? movePointKm(rayAnchor.lat, rayAnchor.lon, advectKm, cloudWind.fromDeg)
        : rayAnchor;
      satelliteCloudCover = sampleSatelliteCloud(satField, samplePt.lat, samplePt.lon, 1);
    }

    if (isNightInterval) {
      return {
        start: from,
        end: to,
        label: `${formatTime(from)}–${formatTime(to)}`,
        probability: 0,
        sunshineMinutes: 0,
        satelliteCloudCover,
        modelCloudCover: modelCloud,
        cloudLow,
        cloudMid,
        cloudHigh,
        dni,
        solarElevation: posMid.elevation,
        solarAzimuth: posMid.azimuth,
        isHole: false,
        isNightInterval: true,
        uncertainDueToClouds: false,
      };
    }

    // Składowa modelu numerycznego
    const duration = sample?.duration;
    const validDuration = duration != null && Number.isFinite(duration) && duration >= 0 && duration <= QUARTER_SECONDS
      ? duration
      : null;
    const durationProb = validDuration !== null ? (validDuration / QUARTER_SECONDS) * 100 : null;
    const opacity = effectiveCloudOpacity(modelCloud, cloudLow, cloudMid, cloudHigh);
    const layerClearProb = opacity !== null ? (1 - opacity) * 100 : null;
    const expectedDni = clearSkyDni(posMid.elevation);
    const dniProb = dni !== null && expectedDni >= 80 && posMid.elevation >= 3
      ? clamp((dni / expectedDni) * 100, 0, 100)
      : null;

    // Ochrona z audytu P03: gdy model raportuje słońce mimo 100% niskich chmur i braku DNI
    const overcastBothBounds = (prevSample?.weatherCode === 3 || prevSample?.cloud === 100)
      && (weatherCode === 3 || modelCloud === 100);
    const denseOvercastArtifact = durationProb !== null && durationProb > 25
      && overcastBothBounds && (cloudLow === null || cloudLow >= 90) && (dni === null || dni < 40);

    let modelProb: number | null = null;
    if (durationProb !== null || layerClearProb !== null || dniProb !== null) {
      let sum = 0;
      let wSum = 0;
      if (durationProb !== null && !denseOvercastArtifact) {
        sum += durationProb * 0.45;
        wSum += 0.45;
      }
      if (layerClearProb !== null) {
        sum += layerClearProb * 0.35;
        wSum += 0.35;
      }
      if (dniProb !== null) {
        sum += dniProb * 0.20;
        wSum += 0.20;
      }
      modelProb = wSum > 0 ? sum / wSum : null;
      if (denseOvercastArtifact && modelProb !== null) {
        modelProb = Math.min(modelProb, 15);
      }
    }

    // Kara za aktywny opad (deszcz / śnieg znacząco ogranicza bezpośrednie słońce)
    const isRaining = (precip !== null && precip >= 0.25)
      || (weatherCode !== null && ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 71 && weatherCode <= 77) || weatherCode >= 80));
    if (modelProb !== null && isRaining) {
      const cap = precip !== null && precip >= 0.8 ? 15 : 30;
      modelProb = Math.min(modelProb, cap);
    }

    // Fuzja satelity z modelem numerycznym
    let probability: number | null = null;
    if (satelliteCloudCover !== null && modelProb !== null) {
      let satClearProb = 100 - satelliteCloudCover;
      // Satelita IR widzi cienkie cirrusy jako białe — złagodź blokadę, gdy model widzi wyłącznie chmury wysokie
      const onlyHighCirrus = (cloudLow ?? 0) < 15 && (cloudMid ?? 0) < 20 && (cloudHigh ?? 0) >= 45;
      if (onlyHighCirrus) {
        satClearProb = Math.max(satClearProb, 55);
      }
      const wSat = satelliteWeightForMinutes(minutesAhead);
      probability = Math.round(clamp(wSat * satClearProb + (1 - wSat) * modelProb, 0, 100));
    } else if (modelProb !== null) {
      probability = Math.round(clamp(modelProb, 0, 100));
    } else if (satelliteCloudCover !== null) {
      probability = Math.round(clamp(100 - satelliteCloudCover, 0, 100));
    }

    const sunshineMinutes = probability === null
      ? null
      : Math.round(((probability / 100) * 15 * daylightFraction) * 10) / 10;

    return {
      start: from,
      end: to,
      label: `${formatTime(from)}–${formatTime(to)}`,
      probability,
      sunshineMinutes,
      satelliteCloudCover,
      modelCloudCover: modelCloud,
      cloudLow,
      cloudMid,
      cloudHigh,
      dni,
      solarElevation: posMid.elevation,
      solarAzimuth: posMid.azimuth,
      isHole: false,
      isNightInterval: false,
      uncertainDueToClouds: denseOvercastArtifact && satelliteCloudCover === null,
    };
  });

  const startsAtNight = lastSunrise === undefined && lastSunset === undefined
    ? isBelowHorizon(start)
    : (lastSunset ?? -Infinity) > (lastSunrise ?? -Infinity);
  const isNight = startsAtNight && (sunrise !== undefined
    ? sunrise >= end
    : isBelowHorizon((start + end) / 2) && isBelowHorizon(end)
      && intervals.every(interval => interval.isNightInterval || !interval.sunshineMinutes));

  const hasForecast = intervals.some(interval => interval.probability !== null);
  if ((!isNight || sunrise === undefined) && !hasForecast) {
    throw new Error('Brak danych o nasłonecznieniu');
  }

  // Wykrywanie dziur w chmurach: priorytetowo z satelity EUMETSAT, zapasowo z modelu
  const holes = satField
    ? detectSatelliteCloudHoles(satField, lat, lon, cloudWind, scanAgeMin)
    : detectModelCloudHoles(intervals, cloudWind);

  // Zaznacz kwadransy trafiające w wykryte dziury
  for (const hole of holes) {
    const holeStart = hole.etaMinutes;
    const holeEnd = hole.etaMinutes + hole.durationMinutes;
    intervals.forEach((interval, idx) => {
      if (interval.isNightInterval) return;
      const slotMid = idx * 15 + 7.5;
      if (slotMid >= holeStart - 5 && slotMid <= holeEnd + 5 && (interval.probability ?? 0) >= 30) {
        interval.isHole = true;
      }
    });
  }

  // Agregaty na najbliższe 3 godziny
  const dayIntervals = intervals.filter(i => !i.isNightInterval);
  const validDayProbs = dayIntervals.map(i => i.probability).filter((p): p is number => p !== null);
  const averageProbability = validDayProbs.length > 0
    ? Math.round(validDayProbs.reduce((s, p) => s + p, 0) / validDayProbs.length)
    : null;
  const peakProbability = validDayProbs.length > 0 ? Math.max(...validDayProbs) : null;
  const currentProbability = intervals[0]?.probability ?? null;
  const totalSunshineMinutes = intervals.some(i => i.sunshineMinutes === null)
    ? null
    : Math.round(intervals.reduce((sum, i) => sum + (i.sunshineMinutes ?? 0), 0) * 10) / 10;

  // Najlepsze ciągłe okno słoneczne (remis wygrywa wcześniejsze — zgodność z P04)
  let bestWindow: Omit<SunshineWindow, 'label'> | null = null;
  let bestMinutes = 0;
  let winStart = start;
  let winMinutes = 0;
  let winProbSum = 0;
  let winCount = 0;
  for (const interval of intervals) {
    const qualifies = !interval.isNightInterval
      && interval.sunshineMinutes !== null
      && interval.sunshineMinutes >= 1.5
      && (interval.probability ?? 0) >= 20;
    if (!qualifies) {
      winMinutes = 0;
      winProbSum = 0;
      winCount = 0;
      continue;
    }
    if (winCount === 0) winStart = interval.start;
    winMinutes += interval.sunshineMinutes ?? 0;
    winProbSum += interval.probability ?? 0;
    winCount++;
    if (!bestWindow || winMinutes > bestMinutes + 1e-9) {
      bestMinutes = winMinutes;
      bestWindow = {
        start: winStart,
        end: interval.end,
        avgProbability: Math.round(winProbSum / winCount),
        sunshineMinutes: Math.round(winMinutes * 10) / 10,
      };
    }
  }

  // Podsumowanie satelitarne i siatka 24×24 do radaru SVG
  let satellite: SatelliteRadarSummary | null = null;
  if (satField) {
    const localCloudCover = sampleSatelliteCloud(satField, lat, lon, 1);
    const horizonPt = movePointKm(lat, lon, 25, solarPosNow.azimuth);
    const horizonCloudCover = sampleSatelliteCloud(satField, horizonPt.lat, horizonPt.lon, 1);
    let scanLabel: string | null = null;
    if (satField.scanTimeIso) {
      const scanSec = Math.floor(Date.parse(satField.scanTimeIso) / 1000);
      if (Number.isFinite(scanSec)) scanLabel = formatTime(scanSec);
    }
    satellite = {
      available: true,
      scanTimeIso: satField.scanTimeIso,
      scanLabel,
      localCloudCover,
      horizonCloudCover,
      gridSize: RADAR_PREVIEW_SIZE,
      radiusKm: satField.radiusKm,
      cells: downsampleSatelliteGrid(satField, RADAR_PREVIEW_SIZE),
    };
  }

  const formattedBestWindow: SunshineWindow | null = bestWindow
    ? { ...bestWindow, label: `${formatTime(bestWindow.start)}–${formatTime(bestWindow.end)}` }
    : null;
  const formattedSunrise = sunrise === undefined ? null : { time: sunrise, label: formatTime(sunrise) };
  const formattedSunset = sunset === undefined ? null : { time: sunset, label: formatTime(sunset) };

  const verdict = buildVerdict({
    isNight,
    sunrise: formattedSunrise,
    sunriseInWindow: sunrise !== undefined && sunrise >= start && sunrise < end,
    averageProbability,
    peakProbability,
    totalSunshineMinutes,
    bestWindow: formattedBestWindow,
    holes,
    cloudWind,
    satellite,
  });

  return {
    intervals,
    averageProbability,
    peakProbability,
    currentProbability,
    totalSunshineMinutes,
    bestWindow: formattedBestWindow,
    sunrise: formattedSunrise,
    sunset: formattedSunset,
    isNight,
    rangeLabel: `${formatTime(start)}–${formatTime(end)}`,
    horizonHours: (intervalCount * 15) / 60,
    solarPos: solarPosNow,
    cloudWind,
    satellite,
    holes,
    verdict,
    sourceMode: satellite?.available ? 'satellite+model' : 'model-only',
  };
}

/** Alias wstecznej kompatybilności dla wywołań z poprzedniej wersji. */
export const getTwoHourSunshineNowcast = getSunshineNowcast;
