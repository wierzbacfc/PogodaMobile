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
  type GestureResponderEvent,
  type LayoutChangeEvent,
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
  type RadarBasemap,
  type RadarMode,
  type RadarTimeline,
} from '../lib/radar';
import { loadRadarBasemap, saveRadarBasemap } from '../lib/storage';
import { Icon } from './Icon';
import { RadarMap } from './RadarMap';
import type { RadarMapHandle, TileStatus } from './RadarMap.types';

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
const ESRI_URL = 'https://www.esri.com/en-us/legal/terms/full-master-agreement';

export function RadarModal({ cityName, latitude, longitude, timezone, onClose }: RadarModalProps) {
  const { width: winW, height: winH } = useWindowDimensions();
  const isLandscapeCompact = winW > winH && winH < 540;
  const isNarrow = winW < 360;

  const [mode, setMode] = useState<RadarMode>('forecast');
  const [basemap, setBasemap] = useState<RadarBasemap>('dark');
  const [showPrecip, setShowPrecip] = useState(true);
  const [showClouds, setShowClouds] = useState(true);

  const [forecastStart, setForecastStart] = useState(() => Date.now());
  const [forecastIndex, setForecastIndex] = useState(0);
  const [timeline, setTimeline] = useState<RadarTimeline | null>(null);
  const [radarIndex, setRadarIndex] = useState(0);
  const [radarLoading, setRadarLoading] = useState(true);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [tileStatus, setTileStatus] = useState<TileStatus>('loading');
  const [playing, setPlaying] = useState(false);
  const [radarRequest, setRadarRequest] = useState(0);

  const [cloudTimeline, setCloudTimeline] = useState<CloudTimeline | null>(null);
  const [cloudLoading, setCloudLoading] = useState(true);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<TileStatus>('loading');
  const [cloudRequest, setCloudRequest] = useState(0);
  const mapRef = useRef<RadarMapHandle>(null);

  useEffect(() => {
    let active = true;
    loadRadarBasemap().then(saved => {
      if (active) setBasemap(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleBasemap = useCallback(() => {
    setBasemap(prev => {
      const next: RadarBasemap = prev === 'dark' ? 'light' : 'dark';
      void saveRadarBasemap(next);
      return next;
    });
  }, []);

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

  const rawTileUrl = isForecast
    ? forecastTileUrl(forecastTimes[forecastIndex], forecastStart)
    : !loading && timeline && radarFrame ? radarTileUrl(timeline.host, radarFrame) : undefined;
  const tileUrl = showPrecip ? rawTileUrl : undefined;

  const cloudTime = cloudTimeForFrame(cloudTimeline?.times ?? [], time);
  const cloudUrl = showClouds && !cloudLoading && !cloudError && cloudTime !== undefined && cloudTimeline
    ? cloudMapUrl(cloudTime, cloudTimeline.referenceTime) : undefined;

  const timeFormatter = useMemo(
    () => new Intl.DateTimeFormat('pl-PL', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: timezone,
    }),
    [timezone],
  );
  const shortTimeFormatter = useMemo(
    () => new Intl.DateTimeFormat('pl-PL', {
      hour: '2-digit', minute: '2-digit', timeZone: timezone,
    }),
    [timezone],
  );

  // Radar observations are fetched lazily the first time the radar mode is opened.
  useEffect(() => {
    if (!hasCoordinates || !radarRequest) return;
    const controller = new AbortController();
    let disposed = false;

    fetchRadarTimeline(controller.signal).then(data => {
      if (disposed) return;
      setTimeline(data);
      setRadarIndex(data.frames.length - 1);
    }).catch(() => {
      if (!disposed) setRadarError('Nie udało się pobrać obrazów radarowych.');
    }).finally(() => {
      if (!disposed) setRadarLoading(false);
    });

    return () => {
      disposed = true;
      controller.abort();
    };
  }, [radarRequest, hasCoordinates]);

  // Cloud cover forecast timeline (ECCC GDPS WMS).
  useEffect(() => {
    if (!hasCoordinates || !showClouds) return;
    const controller = new AbortController();
    let disposed = false;

    fetchCloudTimeline(controller.signal).then(data => {
      if (!disposed) setCloudTimeline(data);
    }).catch(() => {
      if (!disposed) setCloudError('Nie udało się pobrać zachmurzenia.');
    }).finally(() => {
      if (!disposed) setCloudLoading(false);
    });

    return () => {
      disposed = true;
      controller.abort();
    };
  }, [hasCoordinates, showClouds, cloudRequest]);

  // Frame-by-frame animation for the forecast / radar slider.
  useEffect(() => {
    const waitingForTiles = Boolean(tileUrl) && tileStatus === 'loading';
    const waitingForClouds = showClouds && (cloudLoading || (Boolean(cloudUrl) && cloudStatus === 'loading'));
    if (!playing || loading || waitingForTiles || waitingForClouds) return;

    const timer = setTimeout(() => {
      const tileFailed = Boolean(tileUrl) && tileStatus === 'error';
      const cloudFailed = Boolean(cloudUrl) && cloudStatus === 'error';
      if (frameIndex >= lastIndex || tileFailed || cloudFailed) setPlaying(false);
      else setFrameIndex(frameIndex + 1);
    }, 950);
    return () => clearTimeout(timer);
  }, [
    playing,
    loading,
    frameIndex,
    lastIndex,
    setFrameIndex,
    tileUrl,
    tileStatus,
    showClouds,
    cloudLoading,
    cloudUrl,
    cloudStatus,
  ]);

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
    if (showClouds) {
      setCloudLoading(true);
      setCloudError(null);
      setCloudRequest(id => id + 1);
    }
    if (isForecast) {
      setForecastStart(Date.now());
      setForecastIndex(0);
    } else {
      setRadarLoading(true);
      setRadarError(null);
      setRadarRequest(id => id + 1);
    }
  };

  const togglePrecip = () => {
    setPlaying(false);
    setShowPrecip(prev => !prev);
  };

  const toggleClouds = () => {
    setPlaying(false);
    setShowClouds(prev => {
      if (!prev) {
        setCloudLoading(true);
        setCloudError(null);
      }
      return !prev;
    });
  };

  const currentTime = time !== undefined ? timeFormatter.format(time * 1000) : '';
  const endTime = lastTime !== undefined ? shortTimeFormatter.format(lastTime * 1000) : '';

  const tileError = showPrecip && tileStatus === 'error'
    ? (isForecast ? 'Nie wczytano całej warstwy opadów.' : 'Nie wczytano części radaru.')
    : null;
  const cloudWarning = showClouds
    ? (cloudError ?? (cloudStatus === 'error' ? 'Nie wczytano warstwy chmur.' : (!cloudLoading && cloudTime === undefined ? 'Brak chmur dla tej godziny.' : null)))
    : null;

  const statusMessage = !hasCoordinates
    ? 'Brak współrzędnych dla tego miasta.'
    : !isForecast && radarError
      ? radarError
      : !isForecast && loading
        ? 'Pobieranie ostatnich pomiarów…'
        : tileError ?? cloudWarning ?? null;

  const isAnyLayerLoading = (Boolean(tileUrl) && tileStatus === 'loading') || (showClouds && (cloudLoading || (Boolean(cloudUrl) && cloudStatus === 'loading')));

  const precipColors = basemap === 'light'
    ? (['#0ea5e9', '#2563eb', '#eab308', '#ea580c', '#dc2626'] as const)
    : (['#38bdf8', '#3b82f6', '#facc15', '#f97316', '#e11d48'] as const);

  const controlsContent = (
    <>
      {hasCoordinates ? (
        <View style={styles.topControls}>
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
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
                    {MODE_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.layerPills}>
            <Pressable
              onPress={togglePrecip}
              style={[styles.layerPill, showPrecip && styles.layerPillPrecip]}
              accessibilityRole="button"
              accessibilityState={{ checked: showPrecip }}
              accessibilityLabel={`Warstwa opadów ${showPrecip ? 'włączona' : 'wyłączona'}`}
            >
              <Icon name="droplets" size={13} color={showPrecip ? '#7dd3fc' : '#a1a1aa'} strokeWidth={2.3} />
              <Text style={[styles.layerPillText, showPrecip && styles.layerPillTextPrecip]}>
                Opady
              </Text>
              <View style={[styles.layerDot, showPrecip ? styles.layerDotPrecip : styles.layerDotOff]} />
            </Pressable>

            <Pressable
              onPress={toggleClouds}
              style={[styles.layerPill, showClouds && styles.layerPillCloud]}
              accessibilityRole="button"
              accessibilityState={{ checked: showClouds }}
              accessibilityLabel={`Warstwa chmur ${showClouds ? 'włączona' : 'wyłączona'}`}
            >
              <Icon name="cloud" size={13} color={showClouds ? '#f8fafc' : '#a1a1aa'} strokeWidth={2.3} />
              <Text style={[styles.layerPillText, showClouds && styles.layerPillTextCloud]}>
                Chmury
              </Text>
              <View style={[styles.layerDot, showClouds ? styles.layerDotCloud : styles.layerDotOff]} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {hasCoordinates && time !== undefined ? (
        <View style={styles.timelineBlock}>
          <View style={styles.timeRow}>
            <View style={styles.timeBadge}>
              <View style={[styles.timeLiveDot, isForecast ? styles.timeDotForecast : styles.timeDotRadar]} />
              <Text style={styles.timeBadgeText}>
                {isForecast ? 'Prognoza' : 'Pomiar'} · <Text style={styles.timeStrong}>{currentTime}</Text>
              </Text>
            </View>
            <Text style={styles.timeMuted} numberOfLines={1}>
              {isAnyLayerLoading ? 'Wczytuję…' : `${isForecast ? 'do' : 'ostatni'} ${endTime}`}
            </Text>
          </View>

          <View style={styles.sliderRow}>
            <Pressable
              onPress={() => {
                if (!playing && frameIndex === lastIndex) setFrameIndex(0);
                setPlaying(value => !value);
              }}
              disabled={loading || lastIndex < 1}
              style={({ pressed }) => [
                styles.playBtn,
                playing && styles.playBtnActive,
                (loading || lastIndex < 1) && { opacity: 0.4 },
                pressed && { opacity: 0.75 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Zatrzymaj animację' : 'Odtwórz animację'}
            >
              <Icon name={playing ? 'pause' : 'play'} size={15} color={playing ? '#ffffff' : '#e0f2fe'} strokeWidth={2.3} />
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
        </View>
      ) : null}

      {statusMessage ? (
        <Text style={styles.statusText} numberOfLines={2}>{statusMessage}</Text>
      ) : (
        <View style={styles.sourcesRow}>
          <Text style={styles.sourceText} numberOfLines={1}>
            {showPrecip ? (
              <>
                <Text style={styles.link} onPress={() => void Linking.openURL(isForecast ? WEATHERAPI_URL : RAINVIEWER_URL)}>
                  {isForecast ? 'WeatherAPI' : 'RainViewer'}
                </Text>
                {showClouds ? ' · ' : ''}
              </>
            ) : null}
            {showClouds ? (
              <Text style={styles.link} onPress={() => void Linking.openURL(ECCC_URL)}>
                Chmury ECCC
              </Text>
            ) : null}
            {!showPrecip && !showClouds ? 'Włącz Opady lub Chmury, aby zobaczyć warstwy' : null}
          </Text>
          {!isForecast && showPrecip ? (
            <Text style={styles.sourceHint} numberOfLines={1}>Ciemne = brak zasięgu</Text>
          ) : null}
        </View>
      )}
    </>
  );

  return (
    <Modal visible animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Zamknij mapę opadów" />
        <View style={[styles.dialog, isLandscapeCompact && styles.dialogLandscape]} accessibilityLabel="Opady i chmury">
          <View style={[styles.header, isLandscapeCompact && styles.headerLandscape]}>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1}>Opady i chmury</Text>
              <Text style={styles.city} numberOfLines={1}>{cityName}</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={refreshMap}
                disabled={loading || !hasCoordinates}
                style={({ pressed }) => [styles.iconBtn, isLandscapeCompact && styles.iconBtnCompact, (loading || !hasCoordinates) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel="Odśwież mapę opadów"
              >
                <Icon name="refresh-cw" size={16} color="#f4f4f5" strokeWidth={2.2} />
              </Pressable>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.iconBtn, isLandscapeCompact && styles.iconBtnCompact, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel="Zamknij mapę opadów"
              >
                <Icon name="x" size={18} color="#f4f4f5" strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.body, isLandscapeCompact && styles.bodyLandscape]}>
            <View style={[styles.mapWrap, basemap === 'light' && styles.mapWrapLight]}>
              {hasCoordinates ? (
                <>
                  <RadarMap
                    ref={mapRef}
                    latitude={latitude}
                    longitude={longitude}
                    mode={mode}
                    basemap={basemap}
                    tileUrl={tileUrl}
                    cloudUrl={cloudUrl}
                    onTileStatus={setTileStatus}
                    onCloudStatus={setCloudStatus}
                  />

                  {/* Map overlay controls: recenter + dark/light basemap toggle */}
                  <View style={styles.mapFloatRight}>
                    <Pressable
                      onPress={() => mapRef.current?.recenter()}
                      style={({ pressed }) => [styles.mapFloatBtn, pressed && { opacity: 0.75 }]}
                      accessibilityRole="button"
                      accessibilityLabel="Wyśrodkuj mapę na mieście"
                    >
                      <Icon name="crosshair" size={17} color="#f4f4f5" strokeWidth={2.2} />
                    </Pressable>
                    <Pressable
                      onPress={toggleBasemap}
                      style={({ pressed }) => [styles.mapFloatBtn, pressed && { opacity: 0.75 }]}
                      accessibilityRole="button"
                      accessibilityLabel={basemap === 'dark' ? 'Przełącz na jasny podkład mapy' : 'Przełącz na ciemny podkład mapy'}
                    >
                      <Icon name={basemap === 'dark' ? 'sun' : 'moon'} size={16} color={basemap === 'dark' ? '#fde68a' : '#bae6fd'} strokeWidth={2.2} />
                    </Pressable>
                  </View>

                  {/* Compact floating legend for active layers only */}
                  {(showPrecip || showClouds) ? (
                    <View style={styles.floatingLegend} pointerEvents="none">
                      {showPrecip ? (
                        <View style={styles.legendGroup}>
                          <LinearGradient
                            colors={precipColors}
                            locations={[0, 0.3, 0.58, 0.8, 1]}
                            start={{ x: 0, y: 0.5 }}
                            end={{ x: 1, y: 0.5 }}
                            style={[styles.legendBar, isNarrow && styles.legendBarNarrow]}
                          />
                          <View style={styles.legendScaleRow}>
                            <Text style={styles.legendScaleText}>Słaby</Text>
                            <Text style={styles.legendScaleText}>Silny</Text>
                            <Text style={styles.legendScaleText}>Ulewa</Text>
                          </View>
                        </View>
                      ) : null}
                      {showClouds ? (
                        <View style={styles.legendCloudChip}>
                          <LinearGradient
                            colors={basemap === 'light' ? ['rgba(108,122,142,0.18)', 'rgba(76,88,108,0.88)'] : ['rgba(212,226,244,0.12)', 'rgba(252,253,255,0.92)']}
                            start={{ x: 0, y: 0.5 }}
                            end={{ x: 1, y: 0.5 }}
                            style={styles.legendCloudSwatch}
                          />
                          <Text style={styles.legendScaleText}>Chmury</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={styles.attribution}>
                    <Pressable onPress={() => void Linking.openURL(ESRI_URL)} accessibilityRole="link" accessibilityLabel="© Esri">
                      <Text style={styles.attributionText}>© Esri</Text>
                    </Pressable>
                  </View>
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
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  dialog: {
    width: '95%',
    maxWidth: 660,
    height: '88%',
    maxHeight: 740,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: '#090d16',
    overflow: 'hidden',
    boxShadow: '0px 16px 32px rgba(0, 0, 0, 0.85)',
  },
  dialogLandscape: {
    width: '96%',
    maxWidth: 980,
    height: '94%',
    maxHeight: undefined,
    borderRadius: 20,
  },
  header: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerLandscape: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
  },
  city: {
    marginTop: 1,
    fontSize: 12,
    color: '#94a3b8',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 9,
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  bodyLandscape: {
    flexDirection: 'row',
  },
  mapWrap: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#0b1018',
    overflow: 'hidden',
  },
  mapWrapLight: {
    backgroundColor: '#e8edf3',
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
  mapFloatRight: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 8,
    zIndex: 5,
  },
  mapFloatBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(9,13,22,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingLegend: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(9,13,22,0.84)',
    zIndex: 5,
    maxWidth: '72%',
  },
  legendGroup: {
    gap: 3,
  },
  legendBar: {
    width: 116,
    height: 6,
    borderRadius: 3,
  },
  legendBarNarrow: {
    width: 90,
  },
  legendScaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  legendScaleText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#e2e8f0',
  },
  legendCloudChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendCloudSwatch: {
    width: 20,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  attribution: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderTopLeftRadius: 8,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(9,13,22,0.82)',
    zIndex: 5,
  },
  attributionText: {
    fontSize: 9.5,
    color: '#cbd5e1',
    textDecorationLine: 'underline',
  },
  attributionSep: {
    fontSize: 9.5,
    color: '#64748b',
  },
  footer: {
    flexShrink: 0,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#090d16',
  },
  footerLandscape: {
    flexGrow: 0,
    flexShrink: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#090d16',
  },
  footerLandscapeContent: {
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  topControls: {
    gap: 8,
  },
  segment: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 9,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(56,189,248,0.22)',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94a3b8',
  },
  segmentTextActive: {
    color: '#e0f2fe',
  },
  layerPills: {
    flexDirection: 'row',
    gap: 8,
  },
  layerPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  layerPillPrecip: {
    borderColor: 'rgba(56,189,248,0.45)',
    backgroundColor: 'rgba(14,165,233,0.16)',
  },
  layerPillCloud: {
    borderColor: 'rgba(226,232,240,0.40)',
    backgroundColor: 'rgba(226,232,240,0.13)',
  },
  layerPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#94a3b8',
  },
  layerPillTextPrecip: {
    color: '#e0f2fe',
  },
  layerPillTextCloud: {
    color: '#f8fafc',
  },
  layerDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  layerDotPrecip: {
    backgroundColor: '#38bdf8',
  },
  layerDotCloud: {
    backgroundColor: '#f8fafc',
  },
  layerDotOff: {
    backgroundColor: 'rgba(148,163,184,0.32)',
  },
  timelineBlock: {
    gap: 4,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  timeDotForecast: {
    backgroundColor: '#38bdf8',
  },
  timeDotRadar: {
    backgroundColor: '#34d399',
  },
  timeBadgeText: {
    fontSize: 12,
    color: '#cbd5e1',
    fontVariant: ['tabular-nums'],
  },
  timeStrong: {
    fontWeight: '700',
    color: '#ffffff',
  },
  timeMuted: {
    fontSize: 11,
    color: '#94a3b8',
    fontVariant: ['tabular-nums'],
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.32)',
    backgroundColor: 'rgba(56,189,248,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  playBtnActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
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
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  sliderFill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#38bdf8',
  },
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: '#38bdf8',
    borderWidth: 2,
    borderColor: '#e0f2fe',
  },
  statusText: {
    fontSize: 11.5,
    color: '#fbbf24',
  },
  sourcesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sourceText: {
    fontSize: 10.5,
    color: '#94a3b8',
    flexShrink: 1,
  },
  sourceHint: {
    fontSize: 10.5,
    color: '#64748b',
  },
  link: {
    fontSize: 10.5,
    color: '#94a3b8',
    textDecorationLine: 'underline',
  },
});
