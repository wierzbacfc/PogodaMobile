import type { WidgetSnapshot } from '../lib/types';

export const WIDGET_1X1_NAME = 'PogodaLiveIcon';
export const WIDGET_4X2_NAME = 'PogodaChart';

export async function syncAndroidWidgets(_snapshot: WidgetSnapshot): Promise<void> {
  // No-op on web preview
}
