import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { buildRadarMapHtml, type RadarMapConfig } from '../lib/radar-map-html';
import type { RadarMapHandle, RadarMapProps, TileStatus } from './RadarMap.types';

interface MapMessage {
  type?: string;
  status?: TileStatus;
}

/**
 * Web preview twin of the native RadarMap: embeds the same self-contained Leaflet
 * page in an iframe and talks to it over postMessage.
 */
export const RadarMap = forwardRef<RadarMapHandle, RadarMapProps>(function RadarMap(
  { latitude, longitude, mode, basemap, tileUrl, cloudUrl, onTileStatus, onCloudStatus },
  ref,
) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const loadedRef = useRef(false);

  const targetOrigin = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin && window.location.origin !== 'null' ? window.location.origin : '';
  }, []);

  const config = useMemo<RadarMapConfig>(
    () => ({ latitude, longitude, mode, basemap, tileUrl, cloudUrl, parentOrigin: targetOrigin || undefined }),
    [latitude, longitude, mode, basemap, tileUrl, cloudUrl, targetOrigin],
  );
  const [initialConfig] = useState(config);
  const html = useMemo(() => buildRadarMapHtml(initialConfig), [initialConfig]);

  const sendUpdate = useCallback(() => {
    if (!targetOrigin) return;
    iframeRef.current?.contentWindow?.postMessage({ type: 'radar-update', config }, targetOrigin);
  }, [config, targetOrigin]);

  useEffect(() => {
    if (loadedRef.current) sendUpdate();
  }, [sendUpdate]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (targetOrigin && event.origin !== targetOrigin && event.origin !== 'null') return;
      let message = event.data as MapMessage | string;
      if (typeof message === 'string') {
        try {
          message = JSON.parse(message) as MapMessage;
        } catch {
          return;
        }
      }
      if (!message || typeof message !== 'object') return;
      if (message.type === 'tile-status' && message.status) onTileStatus(message.status);
      if (message.type === 'cloud-status' && message.status) onCloudStatus(message.status);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onTileStatus, onCloudStatus, targetOrigin]);

  useImperativeHandle(
    ref,
    () => ({
      recenter: () => {
        if (!targetOrigin) return;
        iframeRef.current?.contentWindow?.postMessage({ type: 'radar-command', command: 'recenter' }, targetOrigin);
      },
    }),
    [targetOrigin],
  );

  return (
    <View style={styles.host}>
      <iframe
        ref={iframeRef}
        srcDoc={html}
        title={mode === 'forecast' ? 'Mapa prognozy opadów' : 'Mapa radarowa opadów'}
        onLoad={() => {
          loadedRef.current = true;
          sendUpdate();
        }}
        style={{ border: 'none', width: '100%', height: '100%', display: 'block', backgroundColor: basemap === 'light' ? '#e8edf3' : '#0b1018' }}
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
});
