import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './widget-task-handler';

export function registerAndroidWidgets(): void {
  if (Platform.OS === 'android') {
    registerWidgetTaskHandler(widgetTaskHandler);
  }
}
