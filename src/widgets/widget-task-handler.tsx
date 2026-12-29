import React from 'react';
import { Platform } from 'react-native';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { requestWidgetUpdate } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../lib/types';
import { refreshWidgetSnapshotFromGps } from '../lib/widget-data';
import { PogodaWidget1x1 } from './PogodaWidget1x1';
import { PogodaWidget4x2 } from './PogodaWidget4x2';

export const WIDGET_1X1_NAME = 'PogodaLiveIcon';
export const WIDGET_4X2_NAME = 'PogodaChart';

function renderWidgetByName(name: string, snapshot: WidgetSnapshot, width?: number, height?: number) {
  if (name === WIDGET_1X1_NAME) {
    return <PogodaWidget1x1 snapshot={snapshot} width={width} height={height} />;
  }
  return <PogodaWidget4x2 snapshot={snapshot} width={width} height={height} />;
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, renderWidget } = props;

  if (widgetAction === 'WIDGET_DELETED') {
    return;
  }

  const snapshot = await refreshWidgetSnapshotFromGps();
  renderWidget(renderWidgetByName(widgetInfo.widgetName, snapshot, widgetInfo.width, widgetInfo.height));
}

const WIDGET_UPDATE_TIMEOUT_MS = 5_000;
const BETWEEN_WIDGETS_DELAY_MS = 250;

let lastSyncedSignature = '';
let syncChain: Promise<void> = Promise.resolve();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | void> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(), ms);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve();
      },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Called by the app after GPS weather refreshes. Runs sequentially and with a strict timeout
 * so heavy 3D-icon SVG serialization never stalls the UI thread or blocks pull-to-refresh.
 */
export function syncAndroidWidgets(snapshot: WidgetSnapshot): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  const signature = `${snapshot.cityName}|${snapshot.fetchedAt}|${snapshot.currentTemp ?? ''}|${snapshot.weatherCode}`;
  if (signature === lastSyncedSignature) return syncChain;
  lastSyncedSignature = signature;

  const task = syncChain.then(async () => {
    try {
      await withTimeout(
        requestWidgetUpdate({
          widgetName: WIDGET_1X1_NAME,
          renderWidget: (info) => (
            <PogodaWidget1x1 snapshot={snapshot} width={info.width} height={info.height} />
          ),
        }),
        WIDGET_UPDATE_TIMEOUT_MS,
      );
      await sleep(BETWEEN_WIDGETS_DELAY_MS);
      await withTimeout(
        requestWidgetUpdate({
          widgetName: WIDGET_4X2_NAME,
          renderWidget: (info) => (
            <PogodaWidget4x2 snapshot={snapshot} width={info.width} height={info.height} />
          ),
        }),
        WIDGET_UPDATE_TIMEOUT_MS,
      );
    } catch {
      // Ignore when widgets are not pinned or running in Expo Go
    }
  });
  syncChain = task;
  return task;
}
