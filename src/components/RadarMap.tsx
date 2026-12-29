import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { buildRadarMapHtml, buildRadarUpdateScript, type RadarMapConfig } from '../lib/radar-map-html';
import type { RadarMapHandle, RadarMapProps, TileStatus } from './RadarMap.types';

interface MapMessage {
  type?: string;
  status?: TileStatus;
}

/**
 * Native (Android/iOS) Leaflet map rendered inside a WebView with offline Leaflet shell.
 */
export const RadarMap = forwardRef<RadarMapHandle, RadarMapProps>(function RadarMap(
  { latitude, longitude, mode, basemap, tileUrl, cloudUrl, onTileStatus, onCloudStatus },
  ref,
) {
  const webRef = useRef<WebView<object>>(null);
  const loadedRef = useRef(false);

  const config = useMemo<RadarMapConfig>(
    () => ({ latitude, longitude, mode, basemap, tileUrl, cloudUrl }),
    [latitude, longitude, mode, basemap, tileUrl, cloudUrl],
  );
  const [initialConfig] = useState(config);
  const html = useMemo(() => buildRadarMapHtml(initialConfig), [initialConfig]);

  const sendUpdate = useCallback(() => {
    webRef.current?.injectJavaScript(buildRadarUpdateScript(config));
  }, [config]);

  useEffect(() => {
    if (loadedRef.current) sendUpdate();
  }, [sendUpdate]);

  useImperativeHandle(
    ref,
    () => ({
      recenter: () => {
        webRef.current?.injectJavaScript('window.__recenter && window.__recenter(); true;');
      },
    }),
    [],
  );

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const message = JSON.parse(event.nativeEvent.data) as MapMessage;
        if (message.type === 'tile-status' && message.status) onTileStatus(message.status);
        if (message.type === 'cloud-status' && message.status) onCloudStatus(message.status);
      } catch {
        // ignore malformed messages
      }
    },
    [onTileStatus, onCloudStatus],
  );

  return (
    <View style={styles.host}>
      <WebView<object>
        ref={webRef}
        source={{ html }}
        originWhitelist={['about:*', 'data:*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        onMessage={onMessage}
        onLoadEnd={() => {
          loadedRef.current = true;
          sendUpdate();
        }}
        style={styles.web}
        containerStyle={styles.web}
        accessibilityLabel={mode === 'forecast' ? 'Mapa prognozy opadów' : 'Mapa radarowa opadów'}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: '#0b1018',
  },
  web: {
    flex: 1,
    backgroundColor: '#0b1018',
  },
});
