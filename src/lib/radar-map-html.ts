import { LEAFLET_CSS, LEAFLET_JS } from './leaflet-inline';
import { CLOUD_LAYER, RADAR_COVERAGE_URL, type RadarMode } from './radar';

export interface RadarMapConfig {
  latitude: number;
  longitude: number;
  mode: RadarMode;
  tileUrl?: string;
  cloudUrl?: string;
  parentOrigin?: string;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * Self-contained HTML page with Leaflet rendering OSM + precipitation overlay,
 * optional cloud WMS overlay, and a city marker. Works in Android WebView and
 * in a web iframe.
 */
export function buildRadarMapHtml(config: RadarMapConfig): string {
  const normalized: RadarMapConfig = {
    latitude: config.latitude,
    longitude: config.longitude,
    mode: config.mode,
    tileUrl: config.tileUrl,
    cloudUrl: config.cloudUrl,
    parentOrigin: config.parentOrigin,
  };
  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>${LEAFLET_CSS}</style>
<style>
  html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; background: #27272a; }
  .leaflet-container { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #27272a; }
  .leaflet-control-zoom a { color: #f4f4f5 !important; background: rgba(9, 9, 11, 0.92) !important; border-color: rgba(255, 255, 255, 0.15) !important; }
  .leaflet-control-zoom { border: 1px solid rgba(255,255,255,0.15) !important; border-radius: 10px !important; overflow: hidden; box-shadow: 0 8px 20px rgba(0,0,0,0.5) !important; }
  .leaflet-control-zoom a.leaflet-disabled { opacity: 0.4; }
  .radar-forecast-layer { mix-blend-mode: multiply; }
  .leaflet-tile-pane { background: #27272a; }
</style>
</head>
<body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
(function () {
  var initial = ${safeJson(normalized)};
  var TARGET_ORIGIN = initial.parentOrigin || (window.location.origin && window.location.origin !== 'null' ? window.location.origin : '');
  var COVERAGE_URL = ${safeJson(RADAR_COVERAGE_URL)};
  var CLOUD_LAYER = ${safeJson(CLOUD_LAYER)};
  var OVERLAY_OPTIONS = { updateWhenIdle: true, keepBuffer: 0, noWrap: true };

  function post(message) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      } else if (window.parent && window.parent !== window && TARGET_ORIGIN) {
        window.parent.postMessage(message, TARGET_ORIGIN);
      }
    } catch (e) {}
  }

  var map = L.map('map', {
    center: [initial.latitude, initial.longitude],
    zoom: 8,
    minZoom: 3,
    maxZoom: 11,
    zoomControl: false,
    attributionControl: false
  });

  L.control.zoom({ zoomInTitle: 'Przybliż mapę', zoomOutTitle: 'Oddal mapę' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { updateWhenIdle: true, noWrap: true }).addTo(map);
  var coverage = L.tileLayer(COVERAGE_URL, L.extend({}, OVERLAY_OPTIONS, { maxNativeZoom: 7, opacity: 0.38, zIndex: 2 }));
  L.circleMarker([initial.latitude, initial.longitude], {
    radius: 7, color: '#ffffff', weight: 2, fillColor: '#0284c7', fillOpacity: 1, interactive: false
  }).addTo(map);

  var overlay = null;
  var cloud = null;

  function setTile(cfg) {
    if (overlay) {
      overlay.off();
      overlay.remove();
      overlay = null;
    }
    if (cfg.mode === 'radar' && cfg.tileUrl) {
      coverage.addTo(map);
    } else {
      coverage.remove();
    }
    if (!cfg.tileUrl) return;
    post({ type: 'tile-status', status: 'loading' });
    overlay = L.tileLayer(cfg.tileUrl, L.extend({}, OVERLAY_OPTIONS, {
      maxNativeZoom: cfg.mode === 'forecast' ? 6 : 7,
      className: cfg.mode === 'forecast' ? 'radar-forecast-layer' : '',
      opacity: 0.8,
      zIndex: 4
    }));
    var failed = false;
    overlay.on('loading', function () { failed = false; post({ type: 'tile-status', status: 'loading' }); });
    overlay.on('tileerror', function () { failed = true; });
    overlay.on('load', function () { post({ type: 'tile-status', status: failed ? 'error' : 'ready' }); });
    overlay.addTo(map);
  }

  function setCloud(cfg) {
    if (cloud) {
      cloud.off();
      cloud.remove();
      cloud = null;
    }
    if (!cfg.cloudUrl) return;
    post({ type: 'cloud-status', status: 'loading' });
    cloud = L.tileLayer.wms(cfg.cloudUrl, L.extend({}, OVERLAY_OPTIONS, {
      layers: CLOUD_LAYER,
      styles: 'CLOUD',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      maxNativeZoom: 6,
      opacity: 0.6,
      zIndex: 3,
      className: 'radar-cloud-layer'
    }));
    var failed = false;
    cloud.on('loading', function () { failed = false; post({ type: 'cloud-status', status: 'loading' }); });
    cloud.on('tileerror', function () { failed = true; });
    cloud.on('load', function () { post({ type: 'cloud-status', status: failed ? 'error' : 'ready' }); });
    cloud.addTo(map);
  }

  function apply(cfg) {
    if (!cfg) return;
    if (cfg.latitude !== undefined && cfg.longitude !== undefined) {
      initial.latitude = cfg.latitude;
      initial.longitude = cfg.longitude;
    }
    var tileChanged = cfg.tileUrl !== current.tileUrl || cfg.mode !== current.mode;
    var cloudChanged = cfg.cloudUrl !== current.cloudUrl;
    current = cfg;
    if (tileChanged) setTile(cfg);
    if (cloudChanged) setCloud(cfg);
  }

  var current = {};
  setTile(initial);
  setCloud(initial);
  current = initial;

  window.__radarUpdate = apply;
  window.__recenter = function () {
    map.setView([initial.latitude, initial.longitude], 8);
  };

  function onMessage(event) {
    if (TARGET_ORIGIN && event && event.origin && event.origin !== TARGET_ORIGIN) return;
    var data = event && event.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return; }
    }
    if (!data || typeof data !== 'object') return;
    if (data.type === 'radar-update') apply(data.config);
    if (data.type === 'radar-command' && data.command === 'recenter') window.__recenter();
  }
  window.addEventListener('message', onMessage);
  document.addEventListener('message', onMessage);
})();
</script>
</body>
</html>`;
}

export function buildRadarUpdateScript(config: RadarMapConfig): string {
  return `window.__radarUpdate && window.__radarUpdate(${safeJson({
    latitude: config.latitude,
    longitude: config.longitude,
    mode: config.mode,
    tileUrl: config.tileUrl,
    cloudUrl: config.cloudUrl,
  })}); true;`;
}
