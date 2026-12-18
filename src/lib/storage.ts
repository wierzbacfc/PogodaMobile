import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_COMMUTE_HOURS, normalizeCommuteHours, type CommuteHours } from './cycling';
import type { SavedLocation, WeatherResult, WidgetSnapshot } from './types';

const LAST_GPS_LOCATION_KEY = 'pogoda_mobile:last_gps_location:v1';
const SAVED_CITIES_KEY = 'pogoda_mobile:saved_cities:v1';
const WEATHER_CACHE_KEY = 'pogoda_mobile:weather_cache:v1';
const WIDGET_SNAPSHOT_KEY = 'pogoda_mobile:widget_snapshot:v1';
const COMMUTE_HOURS_KEY = 'pogoda_mobile:commute_hours:v1';

export async function loadCommuteHours(): Promise<CommuteHours> {
  try {
    const raw = await AsyncStorage.getItem(COMMUTE_HOURS_KEY);
    if (!raw) return DEFAULT_COMMUTE_HOURS;
    return normalizeCommuteHours(JSON.parse(raw));
  } catch {
    return DEFAULT_COMMUTE_HOURS;
  }
}

export async function saveCommuteHours(hours: CommuteHours): Promise<void> {
  try {
    await AsyncStorage.setItem(COMMUTE_HOURS_KEY, JSON.stringify(normalizeCommuteHours(hours)));
  } catch {
    // Ignore storage error
  }
}

export const DEFAULT_LOCATION: SavedLocation = {
  name: 'Poznań',
  latitude: 52.4064,
  longitude: 16.9252,
  source: 'default',
  updatedAt: 0,
  admin1: 'Wielkopolskie',
  countryCode: 'PL',
};

export async function saveLastGpsLocation(location: SavedLocation): Promise<void> {
  await AsyncStorage.setItem(LAST_GPS_LOCATION_KEY, JSON.stringify(location));
}

export async function loadLastGpsLocation(): Promise<SavedLocation> {
  try {
    const raw = await AsyncStorage.getItem(LAST_GPS_LOCATION_KEY);
    if (!raw) return DEFAULT_LOCATION;
    const parsed = JSON.parse(raw) as SavedLocation;
    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number' && parsed.name) {
      return parsed;
    }
    return DEFAULT_LOCATION;
  } catch {
    return DEFAULT_LOCATION;
  }
}

export async function loadSavedCities(): Promise<SavedLocation[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_CITIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveSavedCities(cities: SavedLocation[]): Promise<void> {
  await AsyncStorage.setItem(SAVED_CITIES_KEY, JSON.stringify(cities));
}

export async function saveCachedWeather(locationKey: string, weather: WeatherResult): Promise<void> {
  try {
    await AsyncStorage.setItem(`${WEATHER_CACHE_KEY}:${locationKey}`, JSON.stringify(weather));
  } catch {
    // Ignore cache quota errors
  }
}

export async function loadCachedWeather(locationKey: string): Promise<WeatherResult | null> {
  try {
    const raw = await AsyncStorage.getItem(`${WEATHER_CACHE_KEY}:${locationKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherResult;
    return { ...parsed, meta: { ...parsed.meta, fromCache: true } };
  } catch {
    return null;
  }
}

export async function saveWidgetSnapshot(snapshot: WidgetSnapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(WIDGET_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage error
  }
}

export async function loadWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WidgetSnapshot;
  } catch {
    return null;
  }
}

export function makeLocationKey(lat: number, lon: number): string {
  return `${lat.toFixed(2)}_${lon.toFixed(2)}`;
}
