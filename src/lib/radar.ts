/**
 * Radar opadów, prognoza opadów 12 h i zachmurzenie ECCC / GDPS.
 * Port z Pogoda/src/lib/radar.ts (PWA), z parsowaniem XML bez DOMParser (działa też w React Native).
 */
import { fetchJsonWithTimeout, fetchTextWithTimeout } from './api';

export const RADAR_TIMEOUT_MS = 12_000;

export type RadarMode = 'forecast' | 'radar';
export type RadarBasemap = 'dark' | 'light';

export const BASEMAP_TILES: Record<RadarBasemap, { base: string; labels: string; bg: string }> = {
  dark: {
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    bg: '#1c1f24',
  },
  light: {
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    bg: '#d9dfe6',
  },
};

export interface RadarFrame {
  time: number;
  path: string;
}

export interface RadarTimeline {
  host: string;
  frames: RadarFrame[];
}

const FRAME_PATH = /^\/v2\/radar\/[a-zA-Z0-9_-]+$/;
const RADAR_HOST = 'https://tilecache.rainviewer.com';
const RADAR_TIMELINE_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const FORECAST_MAP_HOST = 'https://weathermaps.weatherapi.com';
const HOUR_SECONDS = 3600;

export const RADAR_COVERAGE_URL = `${RADAR_HOST}/v2/coverage/0/256/{z}/{x}/{y}/0/0_0.png`;
export const CLOUD_MAP_URL = 'https://geo.weather.gc.ca/geomet';
export const CLOUD_LAYER = 'GDPS_15km_TotalCloudCover';

export interface CloudTimeline {
  times: number[];
  referenceTime: string;
}

// Cloud forecasts are hourly. Never substitute a future or unrelated frame
// for a radar observation, or silently show the server's default time.
export function cloudTimeForFrame(times: number[], time?: number) {
  if (time === undefined) return undefined;
  return times.find(candidate => candidate <= time && time - candidate < HOUR_SECONDS);
}

export function cloudMapUrl(time: number, referenceTime: string) {
  const iso = new Date(time * 1000).toISOString().replace('.000Z', 'Z');
  return `${CLOUD_MAP_URL}?TIME=${encodeURIComponent(iso)}&DIM_REFERENCE_TIME=${encodeURIComponent(referenceTime)}`;
}

function extractAttribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
  return match?.[1];
}

export async function fetchCloudTimeline(
  signal?: AbortSignal,
  timeoutMs = RADAR_TIMEOUT_MS,
): Promise<CloudTimeline> {
  const url = `${CLOUD_MAP_URL}?service=WMS&version=1.3.0&request=GetCapabilities&layer=${CLOUD_LAYER}`;
  const response = await fetchTextWithTimeout(url, timeoutMs, { signal });
  if (!response.ok || response.data === null) throw new Error('Zachmurzenie jest chwilowo niedostępne.');
  const xml = response.data;
  // Find the <Layer> block for our layer (it has no nested layers).
  const layerStart = xml.indexOf(`<Name>${CLOUD_LAYER}</Name>`);
  if (layerStart < 0) throw new Error('Brak dostępnej prognozy zachmurzenia.');
  const blockStart = xml.lastIndexOf('<Layer', layerStart);
  const blockEnd = xml.indexOf('</Layer>', layerStart);
  const block = xml.slice(Math.max(0, blockStart), blockEnd < 0 ? undefined : blockEnd);
  const dimensionTags = block.match(/<Dimension\b[^>]*>[^<]*<\/Dimension>/g) ?? [];
  let values: string | undefined;
  let referenceTime: string | undefined;
  for (const tag of dimensionTags) {
    const name = extractAttribute(tag, 'name');
    const inner = tag.replace(/^<Dimension\b[^>]*>/, '').replace(/<\/Dimension>$/, '');
    if (name === 'time') values = inner;
    if (name === 'reference_time') referenceTime = extractAttribute(tag, 'default');
  }
  const times = [...new Set((values ?? '').split(',').map(value => Date.parse(value.trim()) / 1000).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!times.length || !referenceTime || !Number.isFinite(Date.parse(referenceTime))) {
    throw new Error('Brak dostępnej prognozy zachmurzenia.');
  }
  return { times, referenceTime };
}

export function forecastMapTimes(now = Date.now()) {
  const currentHour = Math.floor(now / 1000 / HOUR_SECONDS) * HOUR_SECONDS;
  return Array.from({ length: 12 }, (_, index) => currentHour + (index + 1) * HOUR_SECONDS);
}

export function forecastTileUrl(time: number, revision: number) {
  const hour = new Date(time * 1000).toISOString().slice(0, 13).replace(/[-T]/g, '');
  return `${FORECAST_MAP_HOST}/precip/tiles/${hour}/{z}/{x}/{y}.png?v=${revision}`;
}

export function radarTileUrl(host: string, frame: RadarFrame) {
  return `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}

function isRadarFrame(frame: unknown): frame is RadarFrame {
  if (!frame || typeof frame !== 'object' || !('time' in frame) || !('path' in frame)) return false;
  return typeof frame.time === 'number' && Number.isInteger(frame.time) && frame.time > 0 && frame.time < 8.64e12
    && typeof frame.path === 'string' && FRAME_PATH.test(frame.path);
}

interface RadarTimelineResponse {
  host?: unknown;
  radar?: { past?: unknown };
}

export async function fetchRadarTimeline(
  signal?: AbortSignal,
  timeoutMs = RADAR_TIMEOUT_MS,
): Promise<RadarTimeline> {
  const response = await fetchJsonWithTimeout<RadarTimelineResponse>(RADAR_TIMELINE_URL, timeoutMs, { signal });
  if (!response.ok || !response.data) throw new Error('Radar opadów jest chwilowo niedostępny.');

  const data = response.data;
  const past = data?.radar?.past;
  if (data?.host !== RADAR_HOST || !Array.isArray(past)) {
    throw new Error('Brak dostępnych obrazów radarowych.');
  }

  const frames = [...new Map(
    past.filter(isRadarFrame).map(frame => [frame.time, frame]),
  ).values()].sort((left, right) => left.time - right.time);
  if (!frames.length) throw new Error('Brak dostępnych obrazów radarowych.');

  return { host: data.host, frames };
}
