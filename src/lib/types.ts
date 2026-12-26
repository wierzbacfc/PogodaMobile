export interface SavedLocation {
  name: string;
  latitude: number;
  longitude: number;
  source: 'gps' | 'last' | 'manual' | 'default';
  updatedAt: number;
  admin1?: string;
  countryCode?: string;
  country?: string;
}

export interface AirQualityHourly {
  time: string[];
  european_aqi: (number | null)[];
  pm10: (number | null)[];
  pm2_5: (number | null)[];
}

export interface AirQualityData {
  time?: string;
  european_aqi?: number | null;
  pm10?: number | null;
  pm2_5?: number | null;
  hourly?: AirQualityHourly;
}

export interface HourlyData {
  time: string[];
  temperature_2m: (number | null)[];
  apparent_temperature: (number | null)[];
  precipitation_probability: (number | null)[];
  precipitation: (number | null)[];
  weathercode: number[];
  windspeed_10m: number[];
  winddirection_10m: number[];
  relativehumidity_2m: number[];
  uv_index: number[];
  visibility: number[];
  surface_pressure?: number[];
  windgusts_10m?: number[];
  cloudcover?: number[];
  cloud_cover_low?: number[];
  cloud_cover_mid?: number[];
  cloud_cover_high?: number[];
  is_day: number[];
}

export interface DailyData {
  time: string[];
  weathercode: number[];
  temperature_2m_max: (number | null)[];
  temperature_2m_min: (number | null)[];
  apparent_temperature_max: number[];
  apparent_temperature_min: number[];
  precipitation_sum: (number | null)[];
  precipitation_probability_max: (number | null)[];
  windspeed_10m_max: number[];
  winddirection_10m_dominant: number[];
  sunrise: string[];
  sunset: string[];
  uv_index_max: number[];
}

export interface OpenMeteoResponse {
  hourly: HourlyData;
  daily: DailyData;
  timezone: string;
  utc_offset_seconds: number;
}

export interface WeatherResult extends OpenMeteoResponse {
  airQuality?: AirQualityData | null;
  meta: {
    fetchedAt: number;
    fromCache: boolean;
    isFallback?: boolean;
    lat: number;
    lon: number;
  };
}

export interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country_code: string;
  country: string;
  admin1?: string;
}

export type WeatherKind =
  | 'sunny'
  | 'clear-night'
  | 'partly'
  | 'partly-night'
  | 'cloudy'
  | 'cloudy-night'
  | 'drizzle'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog';

export interface WidgetHourPoint {
  timeIso: string;
  hourLabel: string;
  temp: number | null;
  feelsLike: number | null;
  precipMm: number;
  precipProb: number | null;
  windKmh: number;
  gustsKmh: number | null;
  weatherCode: number;
  isDay: boolean;
  visibilityM: number | null;
  isFog: boolean;
  fogStrength: number;
}

export interface WidgetSnapshot {
  cityName: string;
  updatedLabel: string;
  fetchedAt: number;
  weatherCode: number;
  isDay: boolean;
  weatherKind: WeatherKind;
  conditionLabel: string;
  currentTemp: number | null;
  feelsLike: number | null;
  minTemp: number | null;
  maxTemp: number | null;
  precipProbNow: number | null;
  precipSumToday: number;
  windKmh: number | null;
  gustsMaxKmh: number | null;
  windDirCode: string;
  aqi: number | null;
  aqiLabel: string;
  aqiColor: string;
  visibilityM: number | null;
  isFogNow: boolean;
  headlineBadge: string;
  secondaryNote: string;
  sunEventLabel: string;
  hours: WidgetHourPoint[];
}
