import React from 'react';
import { Platform } from 'react-native';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { requestWidgetUpdate } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../lib/types';
import { refreshWidgetSnapshotFromGps } from '../lib/widget-data';
import { shouldSkipWidgetSync } from '../lib/widget-snapshot';

export const WIDGET_1X1_NAME = 'PogodaLiveIcon';
export const WIDGET_4X2_NAME = 'PogodaChart';

async function renderWidgetByName(name: string, snapshot: WidgetSnapshot, width?: number, height?: number) {
  if (name === WIDGET_1X1_NAME) {
    const { PogodaWidget1x1 } = await import('./PogodaWidget1x1');
    return <PogodaWidget1x1 snapshot={snapshot} width={width} height={height} />;
  }
  const { PogodaWidget4x2 } = await import('./PogodaWidget4x2');
  return <PogodaWidget4x2 snapshot={snapshot} width={width} height={height} />;
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, renderWidget } = props;

  if (widgetAction === 'WIDGET_DELETED') {
    return;
  }

  const snapshot = await refreshWidgetSnapshotFromGps();
  const element = await renderWidgetByName(widgetInfo.widgetName, snapshot, widgetInfo.width, widgetInfo.height);
  renderWidget(element);
}

const WIDGET_UPDATE_TIMEOUT_MS = 5_000;
const BETWEEN_WIDGETS_DELAY_MS = 1_500;

let lastSyncState: { signature: string; syncedAt: number } | null = null;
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

function waitForIdleUi(): Promise<void> {
  return new Promise(resolve => {
    let settled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      if (raf1 !== null) cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      resolve();
    };
    const guard = setTimeout(finish, 2_000);
    raf1 = requestAnimationFrame(() => {
      raf1 = null;
      raf2 = requestAnimationFrame(() => {
        raf2 = null;
        finish();
      });
    });
  });
}

/**
 * Called by the app after fresh GPS weather refreshes. Lazy-loads the 606 KB 3D icon bundle
 * only when updating widgets, deduplicates unchanged visual snapshots, and runs sequentially
 * after interactions settle so the UI thread never stalls.
 */
export function syncAndroidWidgets(snapshot: WidgetSnapshot): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  const nowMs = Date.now();
  const decision = shouldSkipWidgetSync(lastSyncState, snapshot, nowMs);
  if (decision.skip) return syncChain;
  lastSyncState = { signature: decision.signature, syncedAt: nowMs };

  const task = syncChain.then(async () => {
    try {
      await waitForIdleUi();
      let rendered1x1 = true;
      await withTimeout(
        requestWidgetUpdate({
          widgetName: WIDGET_1X1_NAME,
          widgetNotFound: () => {
            rendered1x1 = false;
          },
          renderWidget: async (info) => {
            const { PogodaWidget1x1 } = await import('./PogodaWidget1x1');
            return <PogodaWidget1x1 snapshot={snapshot} width={info.width} height={info.height} />;
          },
        }),
        WIDGET_UPDATE_TIMEOUT_MS,
      );
      if (rendered1x1) {
        await sleep(BETWEEN_WIDGETS_DELAY_MS);
        await waitForIdleUi();
      }
      await withTimeout(
        requestWidgetUpdate({
          widgetName: WIDGET_4X2_NAME,
          renderWidget: async (info) => {
            const { PogodaWidget4x2 } = await import('./PogodaWidget4x2');
            return <PogodaWidget4x2 snapshot={snapshot} width={info.width} height={info.height} />;
          },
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
