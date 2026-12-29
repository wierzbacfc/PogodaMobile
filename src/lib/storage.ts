import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_COMMUTE_HOURS, normalizeCommuteHours, type CommuteHours } from './cycling';
import type { SavedLocation, WeatherResult, WidgetSnapshot } from './types';

const LAST_GPS_LOCATION_KEY = 'pogoda_mobile:last_gps_location:v1';
const SAVED_CITIES_KEY = 'pogoda_mobile:saved_cities:v1';
const WEATHER_CACHE_KEY = 'pogoda_mobile:weather_cache:v1';
const WIDGET_SNAPSHOT_KEY = 'pogoda_mobile:widget_snapshot:v1';
const COMMUTE_HOURS_KEY = 'pogoda_mobile:commute_hours:v1';
const SHOW_SECOND_WEEK_KEY = 'pogoda_mobile:show_second_week:v1';
const RADAR_BASEMAP_KEY = 'pogoda_mobile:radar_basemap:v1';

export async function loadRadarBasemap(): Promise<'dark' | 'light'> {
  try {
    return (await AsyncStorage.getItem(RADAR_BASEMAP_KEY)) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export async function saveRadarBasemap(basemap: 'dark' | 'light'): Promise<void> {
  try {
    await AsyncStorage.setItem(RADAR_BASEMAP_KEY, basemap);
  } catch {
    // Ignore storage error
  }
}

export async function loadShowSecondWeek(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SHOW_SECOND_WEEK_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function saveShowSecondWeek(show: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(SHOW_SECOND_WEEK_KEY, show ? '1' : '0');
  } catch {
    // Ignore storage error
  }
}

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
      return {
        ...parsed,
        // Until a fresh GPS fix succeeds this session, mark stored GPS as "Ostatnia pozycja".
        source: parsed.source === 'gps' ? 'last' : parsed.source,
      };
    }
    return DEFAULT_LOCATION;
  } catch {
    return DEFAULT_LOCATION;
  }
}

/** Same starter list as the PWA (Warszawa, Kraków) on first launch. */
export const INITIAL_CITIES: SavedLocation[] = [
  {
    name: 'Warszawa',
    latitude: 52.2297,
    longitude: 21.0122,
    source: 'manual',
    updatedAt: 0,
    admin1: 'Województwo mazowieckie',
    countryCode: 'PL',
  },
  {
    name: 'Kraków',
    latitude: 50.0614,
    longitude: 19.9366,
    source: 'manual',
    updatedAt: 0,
    admin1: 'Województwo małopolskie',
    countryCode: 'PL',
  },
];

export async function loadSavedCities(): Promise<SavedLocation[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_CITIES_KEY);
    if (raw === null) return INITIAL_CITIES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_CITIES;
  } catch {
    return INITIAL_CITIES;
  }
}

const LAST_ACTIVE_CITY_KEY = 'pogoda_mobile:last_active_city:v1';

export async function saveLastActiveCity(key: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_ACTIVE_CITY_KEY, key);
  } catch {
    // ignore
  }
}

export async function loadLastActiveCity(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_ACTIVE_CITY_KEY);
  } catch {
    return null;
  }
}

export async function clearWeatherCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const doomed = keys.filter(k => k.startsWith(`${WEATHER_CACHE_KEY}:`));
    if (doomed.length) await AsyncStorage.multiRemove(doomed);
  } catch {
    // ignore
  }
}

export async function countCachedWeather(locationKeys: string[]): Promise<number> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const set = new Set(keys);
    return locationKeys.filter(k => set.has(`${WEATHER_CACHE_KEY}:${k}`)).length;
  } catch {
    return 0;
  }
}

export function cityKey(loc: SavedLocation): string {
  return loc.source === 'gps' || loc.source === 'last' || loc.source === 'default'
    ? 'gps'
    : makeLocationKey(loc.latitude, loc.longitude);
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
