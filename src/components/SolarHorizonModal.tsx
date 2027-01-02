import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { SavedLocation } from '../lib/types';
import {
  calculateSolarPosition,
  getSunshineNowcast,
  type CloudHole,
  type CloudWindVector,
  type SatelliteRadarSummary,
  type SolarPosition,
  type SunshineInterval,
  type SunshineNowcast,
} from '../lib/solar-ray';
import { degreesToCardinal, getLocationSourceLabel } from '../lib/utils';
import { Icon } from './Icon';
import { UniversalSvg } from './UniversalSvg';

interface SolarHorizonModalProps {
  visible: boolean;
  onClose: () => void;
  location: SavedLocation;
  isGpsSlot?: boolean;
  gpsBusy?: boolean;
  onRefreshGps?: () => void;
}

const minuteFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const degFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
const DEG_TO_RAD = Math.PI / 180;

function formatIntervalHeadline(interval: SunshineInterval): string {
  if (interval.isNightInterval) return 'Po zmroku';
  if (interval.probability === null) return 'Brak danych';
  const mins = interval.sunshineMinutes !== null ? ` (~${minuteFormat.format(interval.sunshineMinutes)} min)` : '';
  return `${interval.probability}% szans${mins}`;
}

function formatHoleLine(hole: CloudHole): string {
  const where = hole.distanceKm <= 6
    ? 'Nad lokalizacją'
    : `${hole.distanceKm} km na ${hole.directionCode}`;
  const eta = hole.etaMinutes <= 10
    ? 'już teraz'
    : hole.etaMinutes < 60
      ? `za ~${hole.etaMinutes} min`
      : `za ~${Math.floor(hole.etaMinutes / 60)} h ${hole.etaMinutes % 60 ? `${hole.etaMinutes % 60} min` : ''}`.trim();
  return `${where} • ${eta} • prześwit ~${hole.durationMinutes} min`;
}

function buildCloudRadarSvg(
  satellite: SatelliteRadarSummary,
  cloudWind: CloudWindVector | null,
  solarPos: SolarPosition,
  holes: CloudHole[],
): string {
  const size = 220;
  const cx = 110;
  const cy = 110;
  const R = 90;
  const n = satellite.gridSize;
  const cellSpan = (2 * R) / n;

  // Rysowanie siatki chmur (chmury jasne/białe bez kropek-kratki, dziury ciemnogranatowe)
  const cloudRects: string[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const val = satellite.cells[row * n + col];
      if (val <= 14) continue;
      const x = cx - R + col * cellSpan;
      const y = cy - R + row * cellSpan;
      const t = Math.min(1, (val - 14) / 86);
      const opacity = (0.14 + Math.pow(t, 1.1) * 0.72).toFixed(2);
      const rx = val >= 75 ? '0' : '1.4';
      cloudRects.push(
        `<rect x="${(x - 0.45).toFixed(1)}" y="${(y - 0.45).toFixed(1)}" width="${(cellSpan + 0.9).toFixed(1)}" height="${(cellSpan + 0.9).toFixed(1)}" rx="${rx}" fill="#e2e8f0" fill-opacity="${opacity}" />`,
      );
    }
  }

  // Korytarz napływu chmur pod wiatr (od fromDeg w stronę centrum)
  let corridorMarkup = '';
  if (cloudWind) {
    const rad = (cloudWind.fromDeg - 90) * DEG_TO_RAD;
    const trackKm = Math.min(satellite.radiusKm - 6, Math.max(42, cloudWind.speedKmh * 3));
    const trackPx = (trackKm / satellite.radiusKm) * R;
    const endX = cx + Math.cos(rad) * trackPx;
    const endY = cy + Math.sin(rad) * trackPx;
    // Szerokość pasa ±12° wokół osi wiatru
    const halfSpread = 11 * DEG_TO_RAD;
    const leftX = cx + Math.cos(rad - halfSpread) * trackPx;
    const leftY = cy + Math.sin(rad - halfSpread) * trackPx;
    const rightX = cx + Math.cos(rad + halfSpread) * trackPx;
    const rightY = cy + Math.sin(rad + halfSpread) * trackPx;

    // Grot strzałki wskazujący ruch chmur DO centrum
    const arrowMid = trackPx * 0.62;
    const ax = cx + Math.cos(rad) * arrowMid;
    const ay = cy + Math.sin(rad) * arrowMid;
    const inRad = rad + Math.PI; // kierunek do centrum
    const tipX = ax + Math.cos(inRad) * 6;
    const tipY = ay + Math.sin(inRad) * 6;
    const wing1X = ax - Math.cos(inRad - 0.55) * 6.5;
    const wing1Y = ay - Math.sin(inRad - 0.55) * 6.5;
    const wing2X = ax - Math.cos(inRad + 0.55) * 6.5;
    const wing2Y = ay - Math.sin(inRad + 0.55) * 6.5;

    corridorMarkup =
      `<polygon points="${cx},${cy} ${leftX.toFixed(1)},${leftY.toFixed(1)} ${rightX.toFixed(1)},${rightY.toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="rgba(56,189,248,0.45)" stroke-width="0.9" stroke-dasharray="3 3" />` +
      `<line x1="${endX.toFixed(1)}" y1="${endY.toFixed(1)}" x2="${cx}" y2="${cy}" stroke="#38bdf8" stroke-width="1.6" stroke-opacity="0.85" />` +
      `<polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${wing1X.toFixed(1)},${wing1Y.toFixed(1)} ${wing2X.toFixed(1)},${wing2Y.toFixed(1)}" fill="#7dd3fc" />`;
  }

  // Znaczniki wykrytych dziur w chmurach wzdłuż korytarza
  const holeMarkers = cloudWind
    ? holes
      .filter(h => h.source === 'satellite' && h.centerDistanceKm <= satellite.radiusKm)
      .map(h => {
        const rad = (cloudWind.fromDeg - 90) * DEG_TO_RAD;
        const distPx = Math.min(R - 6, (h.centerDistanceKm / satellite.radiusKm) * R);
        const hx = cx + Math.cos(rad) * distPx;
        const hy = cy + Math.sin(rad) * distPx;
        return `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="6.5" fill="rgba(251,191,36,0.22)" stroke="#fbbf24" stroke-width="1.5" />`;
      })
      .join('')
    : '';

  // Złoty promień słońca (gdy słońce nad horyzontem lub tuż przy nim)
  let sunRayMarkup = '';
  if (solarPos.elevation > -2) {
    const sunRad = (solarPos.azimuth - 90) * DEG_TO_RAD;
    const sx = cx + Math.cos(sunRad) * (R - 2);
    const sy = cy + Math.sin(sunRad) * (R - 2);
    sunRayMarkup =
      `<line x1="${cx}" y1="${cy}" x2="${sx.toFixed(1)}" y2="${sy.toFixed(1)}" stroke="#fbbf24" stroke-width="1.6" stroke-dasharray="4 3" stroke-opacity="0.9" />` +
      `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="#fbbf24" stroke="#fef3c7" stroke-width="1.4" />`;
  }

  // Pierścienie odległości 50 / 100 / 150 km
  const r50 = ((50 / satellite.radiusKm) * R).toFixed(1);
  const r100 = ((100 / satellite.radiusKm) * R).toFixed(1);
  const r150 = ((150 / satellite.radiusKm) * R).toFixed(1);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <clipPath id="radarClip"><circle cx="${cx}" cy="${cy}" r="${R}" /></clipPath>
    <radialGradient id="skyBg" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#0b1e38" />
      <stop offset="100%" stop-color="#060f1f" />
    </radialGradient>
  </defs>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#skyBg)" />
  <g clip-path="url(#radarClip)">
    ${cloudRects.join('')}
    ${corridorMarkup}
    ${holeMarkers}
  </g>
  <circle cx="${cx}" cy="${cy}" r="${r50}" fill="none" stroke="rgba(15,23,42,0.34)" stroke-width="1" stroke-dasharray="2.5 3" />
  <circle cx="${cx}" cy="${cy}" r="${r100}" fill="none" stroke="rgba(15,23,42,0.34)" stroke-width="1" stroke-dasharray="2.5 3" />
  <circle cx="${cx}" cy="${cy}" r="${r150}" fill="none" stroke="rgba(148,163,184,0.28)" stroke-width="0.9" />
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="1.2" />
  ${sunRayMarkup}
  <circle cx="${cx}" cy="${cy}" r="8" fill="rgba(56,189,248,0.24)" stroke="#0284c7" stroke-width="1.1" />
  <circle cx="${cx}" cy="${cy}" r="3.6" fill="#0284c7" stroke="#ffffff" stroke-width="1.6" />
  <text x="${cx}" y="13" text-anchor="middle" fill="#a1a1aa" font-size="10" font-weight="700" font-family="sans-serif">N</text>
  <text x="${cx}" y="${size - 4}" text-anchor="middle" fill="#a1a1aa" font-size="10" font-weight="700" font-family="sans-serif">S</text>
  <text x="10" y="${cy + 3.5}" text-anchor="middle" fill="#a1a1aa" font-size="10" font-weight="700" font-family="sans-serif">W</text>
  <text x="${size - 10}" y="${cy + 3.5}" text-anchor="middle" fill="#a1a1aa" font-size="10" font-weight="700" font-family="sans-serif">E</text>
  <rect x="${(cx + Number(r100) - 31).toFixed(1)}" y="${cy - 12}" width="30" height="11" rx="3" fill="rgba(9,13,22,0.72)" />
  <text x="${(cx + Number(r100) - 16).toFixed(1)}" y="${cy - 3.8}" text-anchor="middle" fill="#e2e8f0" font-size="7.5" font-weight="600" font-family="sans-serif">100 km</text>
</svg>`;
}

export function SolarHorizonModal({
  visible,
  onClose,
  location,
  isGpsSlot = false,
  gpsBusy = false,
  onRefreshGps,
}: SolarHorizonModalProps) {
  const { latitude, longitude } = location;
  const locationKey = `${latitude}:${longitude}`;
  const [forecast, setForecast] = useState<{ locationKey: string; data: SunshineNowcast | null } | null>(null);
  const [selectedIntervalIndex, setSelectedIntervalIndex] = useState(0);
  const currentRequest = useRef<AbortController | null>(null);
  const [spin] = useState(() => new Animated.Value(0));
  const [dragY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) dragY.setValue(0);
  }, [visible, dragY]);

  const dragResponder = useMemo(() => {
    const springBack = () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
    };
    const dismiss = () => {
      dragY.setValue(0);
      onClose();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy > 0) dragY.setValue(g.dy);
      },
      onPanResponderRelease: (_evt, g) => {
        if (g.dy > 60 || g.vy > 0.9) dismiss();
        else springBack();
      },
      onPanResponderTerminate: springBack,
    });
  }, [dragY, onClose]);

  const nowcast = forecast?.locationKey === locationKey ? forecast.data : null;
  const loading = forecast?.locationKey !== locationKey;
  const solarPos = nowcast?.solarPos ?? (Number.isFinite(latitude) && Number.isFinite(longitude)
    ? calculateSolarPosition(latitude, longitude)
    : null);
  const safeSelectedIndex = nowcast
    ? Math.min(selectedIntervalIndex, Math.max(0, nowcast.intervals.length - 1))
    : 0;
  const activeInterval = nowcast?.intervals[safeSelectedIndex];
  const forecastEnd = nowcast?.intervals[nowcast.intervals.length - 1]?.end;
  const sunriseDuringForecast = nowcast?.sunrise && forecastEnd !== undefined && nowcast.sunrise.time < forecastEnd
    ? nowcast.sunrise : null;
  const locationLabel = getLocationSourceLabel(location.source);
  const displayCityName = location.name;

  const runFetch = useCallback((request: AbortController) => {
    currentRequest.current = request;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      Promise.resolve().then(() => {
        if (!request.signal.aborted) setForecast({ locationKey, data: null });
      });
      return;
    }
    getSunshineNowcast(latitude, longitude, new Date(), request.signal)
      .then(data => {
        if (!request.signal.aborted) setForecast({ locationKey, data });
      })
      .catch(() => {
        if (!request.signal.aborted) setForecast({ locationKey, data: null });
      });
  }, [latitude, longitude, locationKey]);

  useEffect(() => {
    if (!visible) return;
    const request = new AbortController();
    runFetch(request);
    return () => request.abort();
  }, [visible, runFetch]);

  const handleRefresh = () => {
    currentRequest.current?.abort();
    const request = new AbortController();
    setSelectedIntervalIndex(0);
    setForecast(null);
    runFetch(request);
  };

  useEffect(() => {
    if (!visible || !loading) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, loading, spin]);

  const radarSvg = useMemo(() => {
    if (!nowcast?.satellite?.available || !solarPos) return null;
    return buildCloudRadarSvg(nowcast.satellite, nowcast.cloudWind, solarPos, nowcast.holes);
  }, [nowcast, solarPos]);

  const refreshRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  if (!visible) return null;

  const headerSubtitle = `${displayCityName}${locationLabel ? ` • ${locationLabel}` : ''}${nowcast ? ` • ${nowcast.rangeLabel}` : ''}`;
  const badgeLabel = nowcast?.sourceMode === 'satellite+model'
    ? 'Satelita + 3 h'
    : 'Prognoza 3 h';

  const verdictStyle = nowcast?.verdict.tone === 'sunny'
    ? styles.verdictSunny
    : nowcast?.verdict.tone === 'partly'
      ? styles.verdictPartly
      : styles.verdictCloudy;

  const verdictIcon = nowcast?.verdict.tone === 'sunny'
    ? 'sun'
    : nowcast?.verdict.tone === 'partly'
      ? 'cloud-sun'
      : nowcast?.verdict.tone === 'night'
        ? 'moon'
        : 'cloud';

  const verdictIconColor = nowcast?.verdict.tone === 'sunny'
    ? '#fbbf24'
    : nowcast?.verdict.tone === 'partly'
      ? '#38bdf8'
      : '#a1a1aa';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Zamknij nasłonecznienie" />
        <Animated.View style={[styles.sheet, { transform: [{ translateY: dragY }] }]} accessibilityLabel="Nasłonecznienie">
          <View {...dragResponder.panHandlers}>
            <View style={styles.handleZone}>
              <View style={styles.handle} />
            </View>

            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <LinearGradient
                  colors={['rgba(245,158,11,0.28)', 'rgba(250,204,21,0.16)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.headerIcon}
                >
                  <Icon name="sun" size={20} color="#fbbf24" strokeWidth={2} />
                </LinearGradient>
                <View style={styles.headerText}>
                  <View style={styles.titleRow}>
                    <Text style={styles.heading}>Nasłonecznienie</Text>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{badgeLabel}</Text>
                    </View>
                  </View>
                  <Text style={styles.subtitle} numberOfLines={2}>{headerSubtitle}</Text>
                </View>
              </View>
              <View style={styles.headerActions}>
                {isGpsSlot && onRefreshGps ? (
                  <Pressable
                    onPress={onRefreshGps}
                    disabled={gpsBusy}
                    style={({ pressed }) => [styles.iconBtn, gpsBusy && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Zaktualizuj lokalizację GPS"
                  >
                    <Icon name="locate-fixed" size={16} color={location.source === 'gps' ? '#38bdf8' : '#fcd34d'} strokeWidth={2.2} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={handleRefresh}
                  disabled={loading}
                  style={({ pressed }) => [styles.iconBtn, loading && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Odśwież dane nasłonecznienia"
                >
                  <Animated.View style={{ transform: [{ rotate: refreshRotate }] }}>
                    <Icon name="refresh-cw" size={16} color={loading ? '#fbbf24' : '#d4d4d8'} strokeWidth={2.2} />
                  </Animated.View>
                </Pressable>
                <Pressable
                  onPress={onClose}
                  style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Zamknij okno"
                >
                  <Icon name="x" size={18} color="#d4d4d8" strokeWidth={2.2} />
                </Pressable>
              </View>
            </View>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <View style={styles.loadingBox}>
                <Text style={styles.loadingText}>Skanuję chmury z satelity i wyliczam przejaśnienia…</Text>
                <Text style={styles.loadingSub}>Satelita EUMETSAT + wiatr na wysokości chmur + model 15-min</Text>
              </View>
            ) : nowcast?.isNight ? (
              <>
                <View style={styles.nightCard}>
                  <Text style={styles.nightTitle}>Najbliższy wschód słońca</Text>
                  <Text style={styles.nightTime}>{nowcast.sunrise?.label ?? 'Brak godziny w prognozie'}</Text>
                  <Text style={styles.nightNote}>{nowcast.verdict.detail}</Text>
                </View>
                {radarSvg && nowcast.satellite ? (
                  <CloudRadarCard
                    svg={radarSvg}
                    satellite={nowcast.satellite}
                    cloudWind={nowcast.cloudWind}
                    solarPos={nowcast.solarPos}
                  />
                ) : null}
              </>
            ) : nowcast && activeInterval ? (
              <>
                <View style={[styles.verdictCard, verdictStyle]}>
                  <View style={styles.verdictHeader}>
                    <Icon name={verdictIcon} size={18} color={verdictIconColor} strokeWidth={2.1} />
                    <Text style={styles.verdictTitle} numberOfLines={2}>
                      {nowcast.verdict.title}
                    </Text>
                    <View style={styles.windowPill}>
                      <Text style={styles.windowPillText} numberOfLines={1}>
                        {sunriseDuringForecast?.label ?? nowcast.bestWindow?.label ?? 'Brak okna'}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.verdictDetail}>{nowcast.verdict.detail}</Text>
                  <View style={styles.summaryMetricsRow}>
                    <View style={styles.summaryMetric}>
                      <Text style={styles.summaryMetricLabel}>Śr. szansa</Text>
                      <Text style={styles.summaryMetricValue}>
                        {nowcast.averageProbability !== null ? `${nowcast.averageProbability}%` : '—'}
                      </Text>
                    </View>
                    <View style={styles.summaryMetricDivider} />
                    <View style={styles.summaryMetric}>
                      <Text style={styles.summaryMetricLabel}>Słońce (3 h)</Text>
                      <Text style={styles.summaryMetricValue}>
                        {nowcast.totalSunshineMinutes !== null
                          ? `~${minuteFormat.format(nowcast.totalSunshineMinutes)} min`
                          : '—'}
                      </Text>
                    </View>
                    <View style={styles.summaryMetricDivider} />
                    <View style={styles.summaryMetric}>
                      <Text style={styles.summaryMetricLabel}>
                        {sunriseDuringForecast ? 'Wschód' : 'Najlepsze okno'}
                      </Text>
                      <Text style={[styles.summaryMetricValue, styles.summaryValueAmber]} numberOfLines={1}>
                        {sunriseDuringForecast?.label ?? nowcast.bestWindow?.label ?? 'brak'}
                      </Text>
                    </View>
                  </View>
                </View>

                {radarSvg && nowcast.satellite ? (
                  <CloudRadarCard
                    svg={radarSvg}
                    satellite={nowcast.satellite}
                    cloudWind={nowcast.cloudWind}
                    solarPos={nowcast.solarPos}
                    holes={nowcast.holes}
                  />
                ) : (
                  <View style={styles.fallbackNotice}>
                    <Icon name="radar" size={14} color="#94a3b8" strokeWidth={2} />
                    <Text style={styles.fallbackNoticeText}>
                      Obliczenia z modelu 15-min i wiatru chmur (satelita EUMETSAT obejmuje Europę i Afrykę lub jest chwilowo niedostępny).
                    </Text>
                  </View>
                )}

                <View style={styles.chartCard}>
                  <View style={styles.chartHeaderRow}>
                    <Text style={styles.chartTitle}>Prawdopodobieństwo słońca (co 15 min)</Text>
                    <Text style={styles.chartScaleHint}>%</Text>
                  </View>
                  <SunshineProbabilityChart
                    forecast={nowcast}
                    selectedIndex={safeSelectedIndex}
                    onSelect={setSelectedIntervalIndex}
                  />
                  <View style={styles.activeBox}>
                    <View style={styles.activeRow}>
                      <Text style={styles.activeLabel}>{activeInterval.label}</Text>
                      <Text style={styles.activeValue}>{formatIntervalHeadline(activeInterval)}</Text>
                    </View>
                    {activeInterval.isHole ? (
                      <View style={styles.holeChip}>
                        <Icon name="sparkles" size={12} color="#fbbf24" strokeWidth={2.2} />
                        <Text style={styles.holeChipText}>Prześwit / dziura w chmurach na torze napływu</Text>
                      </View>
                    ) : null}
                    <View style={styles.activeMetaList}>
                      {activeInterval.satelliteCloudCover !== null ? (
                        <Text style={styles.activeMeta}>
                          Satelita (tor chmur): <Text style={styles.activeMetaStrong}>{activeInterval.satelliteCloudCover}% chmur</Text>
                        </Text>
                      ) : null}
                      {activeInterval.modelCloudCover !== null ? (
                        <Text style={styles.activeMeta}>
                          Model chmur: <Text style={styles.activeMetaStrong}>{Math.round(activeInterval.modelCloudCover)}%</Text>
                          {activeInterval.cloudLow !== null && activeInterval.cloudMid !== null && activeInterval.cloudHigh !== null
                            ? ` (niskie ${Math.round(activeInterval.cloudLow)}% · śr. ${Math.round(activeInterval.cloudMid)}% · wys. ${Math.round(activeInterval.cloudHigh)}%)`
                            : ''}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.errorCard}>
                <Icon name="circle-alert" size={16} color="#fcd34d" strokeWidth={2.2} />
                <Text style={styles.errorText}>Dane o nasłonecznieniu są chwilowo niedostępne.</Text>
                <Pressable
                  onPress={handleRefresh}
                  style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.75 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.retryText}>Spróbuj ponownie</Text>
                </Pressable>
              </View>
            )}

            {solarPos ? (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>
                  Słońce {degFormat.format(solarPos.elevation)}° ({degreesToCardinal(solarPos.azimuth)})
                </Text>
                {nowcast?.sunset ? (
                  <Text style={styles.footerText}>Zachód {nowcast.sunset.label}</Text>
                ) : null}
                {nowcast?.cloudWind ? (
                  <Text style={styles.footerText}>
                    Ruch chmur: {nowcast.cloudWind.directionCode} {nowcast.cloudWind.speedKmh} km/h
                  </Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function CloudRadarCard({
  svg,
  satellite,
  cloudWind,
  solarPos,
  holes = [],
}: {
  svg: string;
  satellite: SatelliteRadarSummary;
  cloudWind: CloudWindVector | null;
  solarPos: SolarPosition;
  holes?: CloudHole[];
}) {
  return (
    <View style={styles.radarCard}>
      <View style={styles.radarHeader}>
        <Text style={styles.radarTitle}>Radar chmur z satelity ({satellite.radiusKm} km)</Text>
        {satellite.scanLabel ? (
          <Text style={styles.radarTimestamp}>Skan {satellite.scanLabel}</Text>
        ) : null}
      </View>
      <View style={styles.radarBody}>
        <View style={styles.radarSvgWrap}>
          <UniversalSvg xml={svg} width={144} height={144} />
        </View>
        <View style={styles.radarMetaCol}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#e2e8f0' }]} />
            <Text style={styles.legendText}>Chmury (EUMETSAT)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#0b1e38', borderColor: '#38bdf8', borderWidth: 1 }]} />
            <Text style={styles.legendText}>Dziury / czyste niebo</Text>
          </View>
          {cloudWind ? (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#38bdf8' }]} />
              <Text style={styles.legendText}>Tor: {cloudWind.directionCode} {cloudWind.speedKmh} km/h</Text>
            </View>
          ) : null}
          {solarPos.elevation > -2 ? (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#fbbf24' }]} />
              <Text style={styles.legendText}>Słońce: {degreesToCardinal(solarPos.azimuth)} {degFormat.format(solarPos.elevation)}°</Text>
            </View>
          ) : null}
          {satellite.localCloudCover !== null ? (
            <View style={styles.radarStatChip}>
              <Text style={styles.radarStatText}>
                Nad miastem: {satellite.localCloudCover}%
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {holes.length > 0 ? (
        <View style={styles.holesBox}>
          <Text style={styles.holesHeading}>Wykryte prześwity na torze chmur:</Text>
          {holes.slice(0, 2).map((hole, idx) => (
            <Text key={`${hole.distanceKm}-${idx}`} style={styles.holeLine}>
              • {formatHoleLine(hole)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function SunshineProbabilityChart({ forecast, selectedIndex, onSelect }: {
  forecast: SunshineNowcast;
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const { bestWindow, intervals, sunset, sunrise } = forecast;
  const start = intervals[0].start;
  const end = intervals[intervals.length - 1].end;
  const sunsetPosition = sunset && sunset.time >= start && sunset.time <= end
    ? ((sunset.time - start) / (end - start)) * 100 : null;
  const sunrisePosition = sunrise && sunrise.time >= start && sunrise.time <= end
    ? ((sunrise.time - start) / (end - start)) * 100 : null;

  return (
    <View style={styles.chartWrap}>
      {sunsetPosition !== null ? (
        <View pointerEvents="none" style={[styles.solarEventLine, { left: `${sunsetPosition}%`, borderColor: '#fb923c' }]} />
      ) : null}
      {sunrisePosition !== null ? (
        <View pointerEvents="none" style={[styles.solarEventLine, { left: `${sunrisePosition}%`, borderColor: '#fbbf24' }]} />
      ) : null}
      <View style={styles.chartGrid}>
        {intervals.map((interval, index) => {
          const { start: intervalStart, label, probability, isHole, isNightInterval } = interval;
          const isBestWindow = !!bestWindow && intervalStart >= bestWindow.start && intervalStart < bestWindow.end;
          const selected = selectedIndex === index;
          const pct = probability === null ? 0 : Math.max(0, Math.min(100, probability));
          // Na 12 kolumnach pokazuj etykietę co 2. słupek (co 30 min) albo dla wybranego, bez kolizji z sąsiadem
          const showLabel = selected || (index % 2 === 0 && Math.abs(index - selectedIndex) !== 1);
          const barColor = isNightInterval
            ? 'rgba(113,113,122,0.35)'
            : isBestWindow
              ? 'rgba(251,191,36,0.88)'
              : isHole
                ? 'rgba(250,204,21,0.72)'
                : pct >= 35
                  ? 'rgba(56,189,248,0.82)'
                  : 'rgba(148,163,184,0.48)';

          return (
            <Pressable
              key={intervalStart}
              onPress={() => onSelect(index)}
              style={[styles.chartCol, selected && styles.chartColSelected]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}, ${formatIntervalHeadline(interval)}${isBestWindow ? ', w najlepszym oknie' : ''}`}
            >
              <Text style={[styles.barPct, selected && styles.barPctSelected]}>
                {probability === null ? '—' : isNightInterval ? '·' : selected ? `${pct}%` : `${pct}`}
              </Text>
              <View style={styles.barTrack}>
                {probability === null ? (
                  <Text style={styles.barEmpty}>—</Text>
                ) : (
                  <View
                    style={[
                      styles.bar,
                      { height: `${Math.max(pct > 0 ? 6 : 2, pct)}%`, backgroundColor: barColor },
                    ]}
                  />
                )}
              </View>
              <Text style={[styles.barLabel, selected && { color: '#bae6fd', fontWeight: '700' }]} numberOfLines={1}>
                {showLabel ? label.slice(0, 5) : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.86)',
  },
  sheet: {
    width: '100%',
    maxWidth: 512,
    maxHeight: '92%',
    alignSelf: 'center',
    backgroundColor: 'rgba(9,9,11,0.97)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
    boxShadow: '0px -12px 24px rgba(0, 0, 0, 0.9)',
  },
  handleZone: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
  },
  handle: {
    width: 48,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    boxShadow: '0px 0px 8px rgba(251, 191, 36, 0.3)',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  heading: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.30)',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#fcd34d',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  subtitle: {
    marginTop: 2,
    fontSize: 11.5,
    color: '#a1a1aa',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexGrow: 0,
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 22,
    gap: 12,
  },
  loadingBox: {
    paddingVertical: 26,
    alignItems: 'center',
    gap: 6,
  },
  loadingText: {
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  loadingSub: {
    textAlign: 'center',
    fontSize: 11.5,
    color: '#a1a1aa',
  },
  verdictCard: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  verdictSunny: {
    backgroundColor: 'rgba(251,191,36,0.12)',
    borderColor: 'rgba(251,191,36,0.30)',
  },
  verdictPartly: {
    backgroundColor: 'rgba(56,189,248,0.11)',
    borderColor: 'rgba(56,189,248,0.28)',
  },
  verdictCloudy: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderColor: 'rgba(255,255,255,0.12)',
  },
  verdictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  verdictTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  windowPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.38)',
    flexShrink: 0,
  },
  windowPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  verdictDetail: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#e4e4e7',
  },
  summaryMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
    gap: 8,
  },
  summaryMetric: {
    flex: 1,
    minWidth: 0,
  },
  summaryMetricDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  summaryMetricLabel: {
    fontSize: 10.5,
    color: '#a1a1aa',
  },
  summaryMetricValue: {
    marginTop: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  summaryValueAmber: {
    color: '#fcd34d',
  },
  nightCard: {
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  nightTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  nightTime: {
    marginTop: 4,
    fontSize: 24,
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  nightNote: {
    marginTop: 6,
    fontSize: 12,
    textAlign: 'center',
    color: '#d4d4d8',
    lineHeight: 17,
  },
  radarCard: {
    padding: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    gap: 8,
  },
  radarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  radarTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  radarTimestamp: {
    fontSize: 11,
    color: '#7dd3fc',
    fontVariant: ['tabular-nums'],
  },
  radarBody: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  radarSvgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarMetaCol: {
    flex: 1,
    minWidth: 122,
    gap: 5,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  legendText: {
    flex: 1,
    fontSize: 11,
    color: '#d4d4d8',
  },
  radarStatChip: {
    marginTop: 2,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  radarStatText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#f4f4f5',
    fontVariant: ['tabular-nums'],
  },
  holesBox: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    gap: 3,
  },
  holesHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fcd34d',
  },
  holeLine: {
    fontSize: 11.5,
    color: '#e4e4e7',
    lineHeight: 16,
  },
  fallbackNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  fallbackNoticeText: {
    flex: 1,
    fontSize: 11,
    color: '#a1a1aa',
    lineHeight: 15,
  },
  chartCard: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    gap: 10,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chartTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  chartScaleHint: {
    fontSize: 10.5,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    position: 'relative',
  },
  solarEventLine: {
    position: 'absolute',
    top: 14,
    height: 60,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    zIndex: 10,
  },
  chartGrid: {
    flexDirection: 'row',
    borderRadius: 12,
    backgroundColor: 'rgba(9,9,11,0.55)',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  chartCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 4,
    paddingHorizontal: 1,
    borderRadius: 7,
    overflow: 'visible',
  },
  chartColSelected: {
    backgroundColor: 'rgba(56,189,248,0.20)',
  },
  barPct: {
    fontSize: 9.5,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  barPctSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  barTrack: {
    height: 54,
    width: '66%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.18)',
  },
  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  barEmpty: {
    fontSize: 10,
    color: '#a1a1aa',
  },
  barLabel: {
    fontSize: 9.5,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
    minHeight: 12,
    minWidth: 34,
    marginHorizontal: -6,
    textAlign: 'center',
  },
  activeBox: {
    gap: 6,
    paddingHorizontal: 2,
  },
  activeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  activeLabel: {
    fontSize: 13.5,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  activeValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 13.5,
    fontWeight: '700',
    color: '#fcd34d',
    fontVariant: ['tabular-nums'],
  },
  holeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251,191,36,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.32)',
  },
  holeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#fcd34d',
  },
  activeMetaList: {
    gap: 2,
  },
  activeMeta: {
    fontSize: 11.5,
    color: '#a1a1aa',
  },
  activeMetaStrong: {
    color: '#e4e4e7',
    fontWeight: '600',
  },
  errorCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  errorText: {
    flex: 1,
    minWidth: 120,
    fontSize: 14,
    color: '#e4e4e7',
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 4,
    paddingHorizontal: 4,
  },
  footerText: {
    fontSize: 11.5,
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
  },
});
