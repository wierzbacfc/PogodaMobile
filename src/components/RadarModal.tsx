import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type GestureResponderEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  cloudMapUrl,
  cloudTimeForFrame,
  fetchCloudTimeline,
  fetchRadarTimeline,
  forecastMapTimes,
  forecastTileUrl,
  radarTileUrl,
  type CloudTimeline,
  type RadarMode,
  type RadarTimeline,
} from '../lib/radar';
import { RadarMap } from './RadarMap';
import type { RadarMapHandle, TileStatus } from './RadarMap.types';
import { Icon } from './Icon';

interface RadarModalProps {
  cityName: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  onClose: () => void;
}

const MODE_LABELS: Record<RadarMode, string> = {
  forecast: 'Prognoza 12 h',
  radar: 'Ostatnie pomiary',
};

const ECCC_URL = 'https://eccc-msc.github.io/open-data/msc-data/nwp_gdps/readme_gdps-geomet_en/';
const WEATHERAPI_URL = 'https://www.weatherapi.com/docs/weather-maps/';
const RAINVIEWER_URL = 'https://www.rainviewer.com/';
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

export function RadarModal({ cityName, latitude, longitude, timezone, onClose }: RadarModalProps) {
  const { width: winW, height: winH } = useWindowDimensions();
  const isLandscapeCompact = winW > winH && winH < 540;
  const [mode, setMode] = useState<RadarMode>('forecast');
  const [forecastStart, setForecastStart] = useState(() => Date.now());
  const [forecastIndex, setForecastIndex] = useState(0);
  const [timeline, setTimeline] = useState<RadarTimeline | null>(null);
  const [radarIndex, setRadarIndex] = useState(0);
  const [radarLoading, setRadarLoading] = useState(true);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [tileStatus, setTileStatus] = useState<TileStatus>('loading');
  const [playing, setPlaying] = useState(false);
  const [radarRequest, setRadarRequest] = useState(0);
  const [showClouds, setShowClouds] = useState(true);
  const [cloudTimeline, setCloudTimeline] = useState<CloudTimeline | null>(null);
  const [cloudLoading, setCloudLoading] = useState(true);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<TileStatus>('loading');
  const [cloudRequest, setCloudRequest] = useState(0);
  const mapRef = useRef<RadarMapHandle>(null);

  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  const isForecast = mode === 'forecast';
  const frameIndex = isForecast ? forecastIndex : radarIndex;
  const setFrameIndex = isForecast ? setForecastIndex : setRadarIndex;
  const forecastTimes = useMemo(() => forecastMapTimes(forecastStart), [forecastStart]);
  const radarFrame = timeline?.frames[radarIndex];
  const time = isForecast ? forecastTimes[forecastIndex] : radarFrame?.time;
  const lastIndex = isForecast ? forecastTimes.length - 1 : (timeline?.frames.length ?? 1) - 1;
  const lastTime = isForecast ? forecastTimes[lastIndex] : timeline?.frames[lastIndex]?.time;
  const loading = !isForecast && radarLoading;
  const tileUrl = isForecast
    ? forecastTileUrl(forecastTimes[forecastIndex], forecastStart)
    : !loading && timeline && radarFrame ? radarTileUrl(timeline.host, radarFrame) : undefined;
  const cloudTime = cloudTimeForFrame(cloudTimeline?.times ?? [], time);
  const cloudUrl = showClouds && !cloudLoading && !cloudError && cloudTime !== undefined && cloudTimeline
    ? cloudMapUrl(cloudTime, cloudTimeline.referenceTime) : undefined;

  const timeFormatter = useMemo(
    () => new Intl.DateTimeFormat('pl-PL', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: timezone,
    }),
    [timezone],
  );

  // Radar observations are fetched lazily the first time the radar mode is opened.
  useEffect(() => {
    if (!hasCoordinates || !radarRequest) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let disposed = false;

    fetchRadarTimeline(controller.signal).then(data => {
      if (disposed) return;
      setTimeline(data);
      setRadarIndex(data.frames.length - 1);
    }).catch(() => {
      if (!disposed) setRadarError('Nie udało się pobrać obrazów radarowych.');
    }).finally(() => {
      clearTimeout(timeout);
      if (!disposed) setRadarLoading(false);
    });

    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [radarRequest, hasCoordinates]);

  // Cloud cover forecast timeline (ECCC GDPS WMS).
  useEffect(() => {
    if (!hasCoordinates || !showClouds) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let disposed = false;
    fetchCloudTimeline(controller.signal).then(data => {
      if (!disposed) setCloudTimeline(data);
    }).catch(() => {
      if (!disposed) setCloudError('Nie udało się pobrać zachmurzenia. Spróbuj odświeżyć mapę.');
    }).finally(() => {
      clearTimeout(timeout);
      if (!disposed) setCloudLoading(false);
    });
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [hasCoordinates, showClouds, cloudRequest]);

  // Frame-by-frame animation for the forecast / radar slider.
  useEffect(() => {
    if (!playing || loading || tileStatus === 'loading' || (showClouds && cloudLoading) || (cloudUrl && cloudStatus === 'loading')) return;
    const timer = setTimeout(() => {
      if (frameIndex >= lastIndex || tileStatus === 'error' || (cloudUrl && cloudStatus === 'error')) setPlaying(false);
      else setFrameIndex(frameIndex + 1);
    }, 950);
    return () => clearTimeout(timer);
  }, [playing, loading, frameIndex, lastIndex, setFrameIndex, tileStatus, showClouds, cloudLoading, cloudUrl, cloudStatus]);

  const selectMode = (nextMode: RadarMode) => {
    if (nextMode === mode) return;
    setPlaying(false);
    if (nextMode === 'radar' && !radarRequest) {
      setRadarLoading(true);
      setRadarError(null);
      setRadarRequest(1);
    }
    setMode(nextMode);
  };

  const refreshMap = () => {
    setPlaying(false);
    setCloudLoading(true);
    setCloudError(null);
    setCloudRequest(id => id + 1);
    if (isForecast) {
      setForecastStart(Date.now());
      setForecastIndex(0);
    } else {
      setRadarLoading(true);
      setRadarError(null);
      setRadarRequest(id => id + 1);
    }
  };

  const currentTime = time !== undefined ? timeFormatter.format(time * 1000) : '';
  const endTime = lastTime !== undefined ? timeFormatter.format(lastTime * 1000) : '';
  const tileError = tileStatus === 'error' && (isForecast
    ? 'Nie udało się wczytać całej mapy prognozy.'
    : 'Nie udało się wczytać części obrazu radarowego.');
  const status = !hasCoordinates ? 'Brak współrzędnych dla tego miasta.'
    : isForecast ? tileError : radarError ?? (loading ? 'Pobieranie radaru…' : tileError);
  const cloudForecastLabel = cloudTime !== undefined ? timeFormatter.format(cloudTime * 1000) : '';
  const cloudLoadingSuffix = cloudStatus === 'loading' ? ' · wczytywanie…' : '';

  const controlsContent = (
    <>
      {hasCoordinates ? (
        <View style={styles.cloudToggleRow}>
          <Pressable
            onPress={() => {
              setPlaying(false);
              if (!showClouds) {
                setCloudLoading(true);
                setCloudError(null);
              }
              setShowClouds(value => !value);
            }}
            style={[styles.cloudToggle, showClouds && styles.cloudToggleActive]}
            accessibilityRole="button"
            accessibilityState={{ checked: showClouds }}
            accessibilityLabel={`Chmury ${showClouds ? 'włączone' : 'wyłączone'}`}
          >
            <Text style={[styles.cloudToggleText, showClouds && { color: '#ffffff' }]}>
              Chmury{showClouds ? ' ✓' : ''}
            </Text>
          </Pressable>
          <View
            style={styles.cloudLegend}
            accessibilityLabel="Zachmurzenie: od ciemnego 0% do jasnego 100%"
          >
            <Text style={styles.legendText}>0%</Text>
            <LinearGradient
              colors={['#18181b', '#ffffff']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.cloudLegendBar}
            />
            <Text style={styles.legendText}>100%</Text>
          </View>
        </View>
      ) : null}

      {showClouds && hasCoordinates ? (
        cloudLoading ? (
          <Text style={styles.cloudStatus}>Pobieranie zachmurzenia…</Text>
        ) : cloudError ? (
          <Text style={styles.cloudStatus}>{cloudError}</Text>
        ) : cloudTime === undefined ? (
          <Text style={styles.cloudStatus}>Brak prognozy chmur dla tej godziny.</Text>
        ) : cloudStatus === 'error' ? (
          <Text style={styles.cloudStatus}>Nie udało się wczytać mapy zachmurzenia.</Text>
        ) : (
          <Text style={styles.cloudStatus}>
            Chmury · prognoza {cloudForecastLabel}{cloudLoadingSuffix} ·{' '}
            <Text style={styles.link} onPress={() => void Linking.openURL(ECCC_URL)}>ECCC / GDPS</Text>
          </Text>
        )
      ) : null}

      {hasCoordinates ? (
        <View style={styles.segment} accessibilityLabel="Rodzaj mapy opadów">
          {(['forecast', 'radar'] as const).map(option => {
            const active = mode === option;
            return (
              <Pressable
                key={option}
                onPress={() => selectMode(option)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={MODE_LABELS[option]}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {MODE_LABELS[option]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {status ? <Text style={styles.statusText}>{status}</Text> : null}

      {hasCoordinates && time !== undefined ? (
        <>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>
              {isForecast ? 'Prognoza' : 'Pomiar'}{' '}
              <Text style={styles.timeStrong}>{currentTime}</Text>
            </Text>
            <Text style={[styles.timeText, styles.timeMuted]}>
              {isForecast ? 'Do' : 'Najnowszy obraz'} {endTime}
            </Text>
          </View>
          <View style={styles.sliderRow}>
            <Pressable
              onPress={() => {
                if (!playing && frameIndex === lastIndex) setFrameIndex(0);
                setPlaying(value => !value);
              }}
              disabled={loading || lastIndex < 1}
              style={({ pressed }) => [styles.controlBtn, (loading || lastIndex < 1) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Zatrzymaj animację opadów' : 'Odtwórz animację opadów'}
            >
              <Icon name={playing ? 'pause' : 'play'} size={17} color="#f4f4f5" strokeWidth={2.2} />
            </Pressable>
            <RangeSlider
              value={frameIndex}
              min={0}
              max={lastIndex}
              disabled={loading || lastIndex < 1}
              onChange={value => {
                setPlaying(false);
                setFrameIndex(value);
              }}
              accessibilityLabel={isForecast ? 'Godzina prognozy opadów' : 'Godzina obrazu radarowego'}
              accessibilityValueText={currentTime}
            />
          </View>
        </>
      ) : null}

      {hasCoordinates ? (
        isForecast ? (
          <View style={styles.precipLegendRow}>
            <View
              style={styles.precipLegend}
              accessibilityLabel="Skala natężenia opadów od 0 do 64 mm/h"
            >
              <LinearGradient
                colors={['#eff6ff', '#50aaff', '#329bff', '#008cff', '#ffc800', '#ff5000']}
                locations={[0, 0.25, 0.45, 0.65, 0.83, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.precipBar}
              />
              <View style={styles.precipLabels}>
                <Text style={[styles.precipLabel, { left: 0 }]}>0</Text>
                <Text style={[styles.precipLabel, { left: '25%', transform: [{ translateX: -3 }] }]}>4</Text>
                <Text style={[styles.precipLabel, { left: '45%', transform: [{ translateX: -3 }] }]}>8</Text>
                <Text style={[styles.precipLabel, { left: '65%', transform: [{ translateX: -6 }] }]}>16</Text>
                <Text style={[styles.precipLabel, { right: 0 }]}>64 mm/h</Text>
              </View>
            </View>
            <Text style={styles.link} onPress={() => void Linking.openURL(WEATHERAPI_URL)}>WeatherAPI.com</Text>
          </View>
        ) : (
          <View style={styles.radarLegendRow}>
            <Text style={styles.radarLegendText}>Ciemny obszar oznacza brak zasięgu</Text>
            <Text style={styles.link} onPress={() => void Linking.openURL(RAINVIEWER_URL)}>RainViewer</Text>
          </View>
        )
      ) : null}
    </>
  );

  return (
    <Modal visible animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Zamknij mapę opadów" />
        <View style={[styles.dialog, isLandscapeCompact && styles.dialogLandscape]} accessibilityLabel="Opady i chmury">
          <View style={[styles.header, isLandscapeCompact && styles.headerLandscape]}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Opady i chmury</Text>
              <Text style={styles.city} numberOfLines={1}>{cityName}</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={refreshMap}
                disabled={loading || !hasCoordinates}
                style={({ pressed }) => [styles.controlBtn, isLandscapeCompact && styles.controlBtnCompact, (loading || !hasCoordinates) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel="Odśwież mapę opadów"
              >
                <Icon name="refresh-cw" size={17} color="#f4f4f5" strokeWidth={2.2} />
              </Pressable>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.controlBtn, isLandscapeCompact && styles.controlBtnCompact, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel="Zamknij mapę opadów"
              >
                <Icon name="x" size={19} color="#f4f4f5" strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.body, isLandscapeCompact && styles.bodyLandscape]}>
            <View style={styles.mapWrap}>
              {hasCoordinates ? (
                <>
                  <RadarMap
                    ref={mapRef}
                    latitude={latitude}
                    longitude={longitude}
                    mode={mode}
                    tileUrl={tileUrl}
                    cloudUrl={cloudUrl}
                    onTileStatus={setTileStatus}
                    onCloudStatus={setCloudStatus}
                  />
                  <Pressable
                    onPress={() => mapRef.current?.recenter()}
                    style={({ pressed }) => [styles.recenterBtn, pressed && { opacity: 0.75 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Wyśrodkuj mapę na mieście"
                  >
                    <Icon name="crosshair" size={18} color="#f4f4f5" strokeWidth={2.2} />
                  </Pressable>
                  <Pressable
                    onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL)}
                    style={styles.attribution}
                    accessibilityRole="link"
                    accessibilityLabel="© OpenStreetMap"
                  >
                    <Text style={styles.attributionText}>© OpenStreetMap</Text>
                  </Pressable>
                </>
              ) : (
                <View style={styles.mapFallback}>
                  <Text style={styles.mapFallbackText}>Brak współrzędnych dla tego miasta.</Text>
                </View>
              )}
            </View>

            {isLandscapeCompact ? (
              <ScrollView
                style={[styles.footerLandscape, { width: Math.min(285, Math.max(230, Math.round(winW * 0.39))) }]}
                contentContainerStyle={styles.footerLandscapeContent}
                showsVerticalScrollIndicator={false}
              >
                {controlsContent}
              </ScrollView>
            ) : (
              <View style={styles.footer}>{controlsContent}</View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

interface RangeSliderProps {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  accessibilityLabel: string;
  accessibilityValueText?: string;
}

function RangeSlider({
  value,
  min,
  max,
  disabled = false,
  onChange,
  accessibilityLabel,
  accessibilityValueText,
}: RangeSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const span = Math.max(1, max - min);
  const ratio = Math.max(0, Math.min(1, (value - min) / span));
  const pct = `${ratio * 100}%` as const;

  const onLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  const update = useCallback((event: GestureResponderEvent) => {
    if (disabled || trackWidth <= 0 || max <= min) return;
    const x = Math.max(0, Math.min(trackWidth, event.nativeEvent.locationX));
    onChange(Math.round(min + (x / trackWidth) * (max - min)));
  }, [disabled, trackWidth, max, min, onChange]);

  return (
    <View
      style={[styles.sliderHit, disabled && { opacity: 0.4 }]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={update}
      onResponderMove={update}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max, now: value, text: accessibilityValueText }}
    >
      <View pointerEvents="none" style={styles.sliderTrack} />
      <View pointerEvents="none" style={[styles.sliderFill, { width: pct }]} />
      <View pointerEvents="none" style={[styles.sliderThumb, { left: pct }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  dialog: {
    width: '94%',
    maxWidth: 650,
    height: '84%',
    maxHeight: 700,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
    backgroundColor: '#09090b',
    overflow: 'hidden',
    boxShadow: '0px 14px 28px rgba(0, 0, 0, 0.85)',
  },
  dialogLandscape: {
    width: '96%',
    maxWidth: 960,
    height: '94%',
    maxHeight: undefined,
    borderRadius: 20,
  },
  header: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerLandscape: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  controlBtnCompact: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  bodyLandscape: {
    flexDirection: 'row',
  },
  footerLandscape: {
    flexGrow: 0,
    flexShrink: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.10)',
  },
  footerLandscapeContent: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
  },
  city: {
    marginTop: 2,
    fontSize: 12,
    color: '#d4d4d8',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  controlBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(24,24,27,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mapWrap: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#27272a',
    overflow: 'hidden',
  },
  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  mapFallbackText: {
    fontSize: 12,
    color: '#d4d4d8',
  },
  recenterBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(9,9,11,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  attribution: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderTopLeftRadius: 8,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(9,9,11,0.85)',
    zIndex: 5,
  },
  attributionText: {
    fontSize: 10,
    color: '#e4e4e7',
    textDecorationLine: 'underline',
  },
  footer: {
    flexShrink: 0,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
  },
  cloudToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cloudToggle: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  cloudToggleActive: {
    backgroundColor: 'rgba(203,213,225,0.20)',
  },
  cloudToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  cloudLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendText: {
    fontSize: 10,
    color: '#d4d4d8',
  },
  cloudLegendBar: {
    width: 64,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
  },
  cloudStatus: {
    fontSize: 11,
    color: '#d4d4d8',
  },
  link: {
    fontSize: 11,
    color: '#d4d4d8',
    textDecorationLine: 'underline',
  },
  segment: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(56,189,248,0.20)',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d4d4d8',
  },
  segmentTextActive: {
    color: '#e0f2fe',
  },
  statusText: {
    fontSize: 12,
    color: '#e4e4e7',
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 4,
  },
  timeText: {
    fontSize: 12,
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  timeStrong: {
    fontWeight: '700',
  },
  timeMuted: {
    color: '#d4d4d8',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sliderHit: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
    minWidth: 0,
  },
  sliderTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.20)',
  },
  sliderFill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(56,189,248,0.35)',
  },
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: '#38bdf8',
  },
  precipLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  precipLegend: {
    flex: 1,
    maxWidth: 224,
    minWidth: 0,
  },
  precipBar: {
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  precipLabels: {
    position: 'relative',
    marginTop: 3,
    height: 14,
  },
  precipLabel: {
    position: 'absolute',
    top: 0,
    fontSize: 10,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  radarLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  radarLegendText: {
    flexShrink: 1,
    fontSize: 11,
    color: '#d4d4d8',
  },
});
