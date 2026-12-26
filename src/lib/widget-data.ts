import { fetchFullWeather } from './api';
import { loadLastGpsLocation, loadWidgetSnapshot, saveWidgetSnapshot } from './storage';
import type { WidgetSnapshot } from './types';
import {
  buildWidgetSnapshot,
  createFallbackWidgetSnapshot,
  formatWidgetUpdatedLabel,
  WIDGET_STALE_AFTER_MS,
} from './widget-snapshot';

export { buildWidgetSnapshot, createFallbackWidgetSnapshot, formatWidgetUpdatedLabel, WIDGET_STALE_AFTER_MS };

export async function refreshWidgetSnapshotFromGps(): Promise<WidgetSnapshot> {
  const gpsLocation = await loadLastGpsLocation();
  try {
    const weather = await fetchFullWeather(gpsLocation.latitude, gpsLocation.longitude);
    const snapshot = buildWidgetSnapshot(gpsLocation, weather);
    await saveWidgetSnapshot(snapshot);
    return snapshot;
  } catch {
    const cached = await loadWidgetSnapshot();
    if (cached) return cached;
    return createFallbackWidgetSnapshot(gpsLocation.name);
  }
}
