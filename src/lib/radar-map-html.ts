import { LEAFLET_CSS, LEAFLET_JS } from './leaflet-inline';
import { BASEMAP_TILES, CLOUD_LAYER, RADAR_COVERAGE_URL, type RadarBasemap, type RadarMode } from './radar';

export interface RadarMapConfig {
  latitude: number;
  longitude: number;
  mode: RadarMode;
  basemap: RadarBasemap;
  tileUrl?: string;
  cloudUrl?: string;
  parentOrigin?: string;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * Self-contained HTML page with Leaflet rendering a clean CARTO dark/light basemap,
 * Canvas-enhanced precipitation and cloud layers (transparent dry/clear areas, crisp
 * meteorological palette, smoothed cloud cover), and city/border labels always on top.
 */
export function buildRadarMapHtml(config: RadarMapConfig): string {
  const normalized: RadarMapConfig = {
    latitude: config.latitude,
    longitude: config.longitude,
    mode: config.mode,
    basemap: config.basemap,
    tileUrl: config.tileUrl,
    cloudUrl: config.cloudUrl,
    parentOrigin: config.parentOrigin,
  };
  const initialBg = BASEMAP_TILES[config.basemap].bg;

  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>${LEAFLET_CSS}</style>
<style>
  html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; background: ${initialBg}; }
  .leaflet-container { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: ${initialBg}; }
  .leaflet-control-zoom a {
    color: #f4f4f5 !important;
    background: rgba(9, 13, 22, 0.88) !important;
    border-color: rgba(255, 255, 255, 0.16) !important;
    backdrop-filter: blur(8px);
  }
  .leaflet-control-zoom {
    border: 1px solid rgba(255, 255, 255, 0.16) !important;
    border-radius: 10px !important;
    overflow: hidden;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45) !important;
  }
  .leaflet-control-zoom a.leaflet-disabled { opacity: 0.4; }
  .leaflet-cloud-pane { pointer-events: none; filter: blur(11px); }
  .leaflet-precip-pane { pointer-events: none; filter: blur(4px); }
  .leaflet-precip-pane.is-radar { filter: blur(0.8px); }
  .leaflet-labels-pane { pointer-events: none; }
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
  var BASEMAPS = ${safeJson(BASEMAP_TILES)};
  var EARTH_HALF = 20037508.342789244;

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
    zoom: 7,
    minZoom: 3,
    maxZoom: 11,
    zoomControl: false,
    attributionControl: false
  });

  // Dedicated panes keep weather overlays clean and city/border labels crisp on top.
  var coveragePane = map.createPane('coveragePane');
  coveragePane.style.zIndex = '260';
  coveragePane.style.pointerEvents = 'none';

  var cloudPane = map.createPane('cloudPane');
  cloudPane.style.zIndex = '320';
  cloudPane.className += ' leaflet-cloud-pane';

  var precipPane = map.createPane('precipPane');
  precipPane.style.zIndex = '380';
  precipPane.className += ' leaflet-precip-pane';

  var labelsPane = map.createPane('labelsPane');
  labelsPane.style.zIndex = '460';
  labelsPane.className += ' leaflet-labels-pane';

  L.control.zoom({ zoomInTitle: 'Przybliż mapę', zoomOutTitle: 'Oddal mapę' }).addTo(map);

  // Crisp meteorological gradient: Cyan -> Vivid Blue -> Amber Yellow -> Orange -> Crimson
  var STOPS_DARK = [
    [0.00, 56, 189, 248],
    [0.30, 59, 130, 246],
    [0.58, 250, 204, 21],
    [0.80, 249, 115, 22],
    [1.00, 225, 29, 72]
  ];
  var STOPS_LIGHT = [
    [0.00, 14, 165, 233],
    [0.30, 37, 99, 235],
    [0.58, 234, 179, 8],
    [0.80, 234, 88, 12],
    [1.00, 220, 38, 38]
  ];

  function samplePalette(t, isLight, out) {
    var stops = isLight ? STOPS_LIGHT : STOPS_DARK;
    var x = t < 0 ? 0 : t > 1 ? 1 : t;
    for (var i = 0; i < stops.length - 1; i++) {
      var a = stops[i];
      var b = stops[i + 1];
      if (x <= b[0] || i === stops.length - 2) {
        var f = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0;
        out[0] = (a[1] + (b[1] - a[1]) * f) | 0;
        out[1] = (a[2] + (b[2] - a[2]) * f) | 0;
        out[2] = (a[3] + (b[3] - a[3]) * f) | 0;
        return;
      }
    }
  }

  function processForecastPrecip(data, isLight) {
    var rgb = [0, 0, 0];
    for (var i = 0; i < data.length; i += 4) {
      var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 10) { data[i + 3] = 0; continue; }
      var maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      var minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      var chroma = maxC - minC;
      // WeatherAPI dry areas are white / near-white (#ffffff..#eff6ff)
      if ((r > 236 && g > 243 && b > 247) || (minC > 232 && chroma < 8)) {
        data[i + 3] = 0;
        continue;
      }
      var t, outA;
      if (b >= r) {
        var raw = (244 - r) / 210;
        if (raw < 0) raw = 0;
        if (raw > 1) raw = 1;
        var boosted = Math.pow(raw, 0.78);
        t = boosted * 0.50;
        outA = (108 + Math.pow(raw, 0.62) * 124) | 0;
      } else {
        var warm = (240 - g) / 180;
        if (warm < 0) warm = 0;
        if (warm > 1) warm = 1;
        t = 0.56 + warm * 0.44;
        outA = (224 + warm * 24) | 0;
      }
      samplePalette(t, isLight, rgb);
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = outA;
    }
  }

  function processRadarPrecip(data, isLight) {
    var rgb = [0, 0, 0];
    for (var i = 0; i < data.length; i += 4) {
      var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 18) { data[i + 3] = 0; continue; }
      var t, outA;
      var isStrongWarm = r > 205 && g > 110 && b < 115 && a >= 220;
      var isStormCore = r > 175 && g < 110 && a >= 220;
      if (isStormCore) {
        t = 0.86 + Math.min(1, (220 - g) / 220) * 0.14;
        outA = 244;
      } else if (isStrongWarm) {
        var warm = Math.max(0, Math.min(1, (235 - g) / 135));
        t = 0.56 + warm * 0.30;
        outA = 238;
      } else if (b > r) {
        var blueDepth = Math.max(0, Math.min(1, (195 - r) / 195));
        t = 0.14 + blueDepth * 0.40;
        outA = (172 + blueDepth * 64) | 0;
      } else {
        // Convert RainViewer's dull beige-olive low-dBZ mist into clean light cyan
        var weak = Math.min(1, a / 230);
        t = weak * 0.14;
        outA = (52 + weak * 116) | 0;
      }
      samplePalette(t, isLight, rgb);
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = outA;
    }
  }

  function processCloudCover(data, isLight) {
    for (var i = 0; i < data.length; i += 4) {
      var a = data[i + 3];
      if (a < 10) { data[i + 3] = 0; continue; }
      var lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
      // Clear sky (0-18%) becomes fully transparent instead of dark gray haze
      if (lum <= 48) { data[i + 3] = 0; continue; }
      var t = (lum - 48) / 207;
      if (t > 1) t = 1;
      var v = Math.pow(t, 1.3);
      if (isLight) {
        data[i] = (118 - 36 * v) | 0;
        data[i + 1] = (130 - 38 * v) | 0;
        data[i + 2] = (148 - 38 * v) | 0;
        data[i + 3] = (v * 118) | 0;
      } else {
        data[i] = (218 + 34 * v) | 0;
        data[i + 1] = (230 + 23 * v) | 0;
        data[i + 2] = (246 + 9 * v) | 0;
        data[i + 3] = (v * 124) | 0;
      }
    }
  }

  function tileToBbox(x, y, z) {
    var n = Math.pow(2, z);
    var span = (2 * EARTH_HALF) / n;
    var minX = -EARTH_HALF + x * span;
    var maxX = minX + span;
    var maxY = EARTH_HALF - y * span;
    var minY = maxY - span;
    return minX.toFixed(2) + ',' + minY.toFixed(2) + ',' + maxX.toFixed(2) + ',' + maxY.toFixed(2);
  }

  function buildWmsUrl(baseUrl, coords) {
    var sep = baseUrl.indexOf('?') >= 0 ? '&' : '?';
    return baseUrl + sep +
      'service=WMS&request=GetMap&layers=' + encodeURIComponent(CLOUD_LAYER) +
      '&styles=CLOUD&format=image%2Fpng&transparent=true&version=1.3.0' +
      '&width=256&height=256&crs=EPSG%3A3857&bbox=' + tileToBbox(coords.x, coords.y, coords.z);
  }

  function buildXyzUrl(template, coords) {
    return template
      .replace('{z}', String(coords.z))
      .replace('{x}', String(coords.x))
      .replace('{y}', String(coords.y));
  }

  function createProcessedLayer(opts) {
    var Layer = L.GridLayer.extend({
      createTile: function (coords, done) {
        var tile = document.createElement('canvas');
        var size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;

        var url = opts.getUrl(coords);
        var img = new Image();
        img.crossOrigin = 'anonymous';
        var self = this;

        img.onload = function () {
          try {
            var ctx = tile.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.drawImage(img, 0, 0, size.x, size.y);
              try {
                var imgData = ctx.getImageData(0, 0, size.x, size.y);
                opts.process(imgData.data, opts.isLight);
                ctx.putImageData(imgData, 0, 0);
              } catch (secErr) {
                // Fallback to unmodified tile if CORS pixel read is ever blocked.
              }
            }
          } catch (e) {}
          done(null, tile);
        };
        img.onerror = function () {
          self._hadTileError = true;
          done(null, tile);
        };
        img.src = url;
        return tile;
      }
    });

    return new Layer({
      pane: opts.pane,
      maxNativeZoom: opts.maxNativeZoom,
      updateWhenIdle: true,
      keepBuffer: 0,
      noWrap: true
    });
  }

  var baseLayer = null;
  var labelsLayer = null;
  var coverage = L.tileLayer(COVERAGE_URL, {
    pane: 'coveragePane',
    updateWhenIdle: true,
    keepBuffer: 0,
    noWrap: true,
    maxNativeZoom: 7,
    opacity: 0.24
  });

  // Crisp double-ring city marker sitting above labels.
  var markerHalo = L.circleMarker([initial.latitude, initial.longitude], {
    radius: 13, color: '#38bdf8', weight: 1.5, opacity: 0.55, fillColor: '#38bdf8', fillOpacity: 0.16, interactive: false
  }).addTo(map);
  var markerCore = L.circleMarker([initial.latitude, initial.longitude], {
    radius: 5.5, color: '#ffffff', weight: 2.2, fillColor: '#0284c7', fillOpacity: 1, interactive: false
  }).addTo(map);

  function setBasemap(name) {
    var spec = BASEMAPS[name] || BASEMAPS.dark;
    document.documentElement.style.background = spec.bg;
    document.body.style.background = spec.bg;
    map.getContainer().style.background = spec.bg;
    if (baseLayer) { baseLayer.remove(); baseLayer = null; }
    if (labelsLayer) { labelsLayer.remove(); labelsLayer = null; }
    baseLayer = L.tileLayer(spec.base, {
      maxNativeZoom: 15,
      maxZoom: 16,
      updateWhenIdle: true,
      noWrap: true
    }).addTo(map);
    labelsLayer = L.tileLayer(spec.labels, {
      pane: 'labelsPane',
      maxNativeZoom: 15,
      maxZoom: 16,
      updateWhenIdle: true,
      noWrap: true
    }).addTo(map);
    coverage.setOpacity(name === 'light' ? 0.32 : 0.22);
  }

  var overlay = null;
  var overlayGen = 0;
  var cloud = null;
  var cloudGen = 0;

  function setTile(cfg) {
    overlayGen++;
    var gen = overlayGen;
    if (overlay) {
      overlay.off();
      overlay.remove();
      overlay = null;
    }
    if (cfg.mode === 'radar') {
      precipPane.classList.add('is-radar');
    } else {
      precipPane.classList.remove('is-radar');
    }
    if (cfg.mode === 'radar' && cfg.tileUrl) {
      coverage.addTo(map);
    } else {
      coverage.remove();
    }
    if (!cfg.tileUrl) {
      post({ type: 'tile-status', status: 'ready' });
      return;
    }
    post({ type: 'tile-status', status: 'loading' });
    var isLight = cfg.basemap === 'light';
    var urlTemplate = cfg.tileUrl;
    overlay = createProcessedLayer({
      pane: 'precipPane',
      maxNativeZoom: cfg.mode === 'forecast' ? 6 : 7,
      isLight: isLight,
      getUrl: function (coords) { return buildXyzUrl(urlTemplate, coords); },
      process: cfg.mode === 'forecast' ? processForecastPrecip : processRadarPrecip
    });
    overlay._hadTileError = false;
    overlay.on('loading', function () {
      if (gen !== overlayGen) return;
      overlay._hadTileError = false;
      post({ type: 'tile-status', status: 'loading' });
    });
    overlay.on('load', function () {
      if (gen !== overlayGen) return;
      post({ type: 'tile-status', status: overlay._hadTileError ? 'error' : 'ready' });
    });
    overlay.addTo(map);
  }

  function setCloud(cfg) {
    cloudGen++;
    var gen = cloudGen;
    if (cloud) {
      cloud.off();
      cloud.remove();
      cloud = null;
    }
    if (!cfg.cloudUrl) {
      post({ type: 'cloud-status', status: 'ready' });
      return;
    }
    post({ type: 'cloud-status', status: 'loading' });
    var isLight = cfg.basemap === 'light';
    var wmsUrl = cfg.cloudUrl;
    cloud = createProcessedLayer({
      pane: 'cloudPane',
      maxNativeZoom: 6,
      isLight: isLight,
      getUrl: function (coords) { return buildWmsUrl(wmsUrl, coords); },
      process: processCloudCover
    });
    cloud._hadTileError = false;
    cloud.on('loading', function () {
      if (gen !== cloudGen) return;
      cloud._hadTileError = false;
      post({ type: 'cloud-status', status: 'loading' });
    });
    cloud.on('load', function () {
      if (gen !== cloudGen) return;
      post({ type: 'cloud-status', status: cloud._hadTileError ? 'error' : 'ready' });
    });
    cloud.addTo(map);
  }

  function apply(cfg) {
    if (!cfg) return;
    if (cfg.latitude !== undefined && cfg.longitude !== undefined) {
      initial.latitude = cfg.latitude;
      initial.longitude = cfg.longitude;
      markerHalo.setLatLng([cfg.latitude, cfg.longitude]);
      markerCore.setLatLng([cfg.latitude, cfg.longitude]);
    }
    var basemapChanged = cfg.basemap !== current.basemap;
    var tileChanged = cfg.tileUrl !== current.tileUrl || cfg.mode !== current.mode || basemapChanged;
    var cloudChanged = cfg.cloudUrl !== current.cloudUrl || basemapChanged;
    current = cfg;
    if (basemapChanged) setBasemap(cfg.basemap);
    if (tileChanged) setTile(cfg);
    if (cloudChanged) setCloud(cfg);
  }

  var current = {};
  setBasemap(initial.basemap);
  setTile(initial);
  setCloud(initial);
  current = initial;

  window.__radarUpdate = apply;
  window.__recenter = function () {
    map.setView([initial.latitude, initial.longitude], 7);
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
    basemap: config.basemap,
    tileUrl: config.tileUrl,
    cloudUrl: config.cloudUrl,
  })}); true;`;
}
