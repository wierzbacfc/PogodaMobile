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

/**
 * Called by the app whenever GPS weather refreshes, immediately updating all pinned Android widgets.
 */
export async function syncAndroidWidgets(snapshot: WidgetSnapshot): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Promise.allSettled([
      requestWidgetUpdate({
        widgetName: WIDGET_1X1_NAME,
        renderWidget: (info) => (
          <PogodaWidget1x1 snapshot={snapshot} width={info.width} height={info.height} />
        ),
      }),
      requestWidgetUpdate({
        widgetName: WIDGET_4X2_NAME,
        renderWidget: (info) => (
          <PogodaWidget4x2 snapshot={snapshot} width={info.width} height={info.height} />
        ),
      }),
    ]);
  } catch {
    // Ignore when widgets are not pinned or running in Expo Go
  }
}
