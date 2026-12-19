import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { WidgetSnapshot } from '../lib/types';
import { buildWidget1x1Svg, buildWidget4x2Svg } from '../widgets/widget-svg';
import { UniversalSvg } from './UniversalSvg';

interface WidgetPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  liveSnapshot: WidgetSnapshot | null;
}

const DEMO_STATES: { label: string; patch: Partial<WidgetSnapshot> }[] = [
  {
    label: 'Słońce',
    patch: { weatherCode: 0, isDay: true, weatherKind: 'sunny', currentTemp: 22, precipProbNow: 0, isFogNow: false },
  },
  {
    label: 'Chmury',
    patch: { weatherCode: 2, isDay: true, weatherKind: 'partly', currentTemp: 14, precipProbNow: 10, isFogNow: false },
  },
  {
    label: 'Deszcz',
    patch: { weatherCode: 63, isDay: true, weatherKind: 'rain', currentTemp: 9, precipProbNow: 80, isFogNow: false },
  },
  {
    label: 'Mgła',
    patch: { weatherCode: 45, isDay: true, weatherKind: 'fog', currentTemp: 3, precipProbNow: 0, isFogNow: true, visibilityM: 600 },
  },
  {
    label: 'Noc',
    patch: { weatherCode: 0, isDay: false, weatherKind: 'clear-night', currentTemp: -2, precipProbNow: 0, isFogNow: false },
  },
];

function createDemo4x2Snapshot(kind: 'rain' | 'fog'): WidgetSnapshot {
  if (kind === 'fog') {
    return {
      cityName: 'Poznań',
      updatedLabel: '06:40',
      fetchedAt: Date.now(),
      weatherCode: 45,
      isDay: true,
      weatherKind: 'fog',
      conditionLabel: 'Mgła',
      currentTemp: 3,
      feelsLike: 0,
      minTemp: 2,
      maxTemp: 11,
      precipProbNow: 10,
      precipSumToday: 0,
      windKmh: 6,
      gustsMaxKmh: 14,
      windDirCode: 'Pd-Zach',
      aqi: 56,
      aqiLabel: 'Umiarkowana',
      aqiColor: '#fbbf24',
      visibilityM: 600,
      isFogNow: true,
      headlineBadge: 'Mgła 0,6 km',
      secondaryNote: 'Ustąpi ok. 10:00',
      sunEventLabel: 'Zachód 19:42',
      hours: [
        { timeIso: '2026-12-17T07:00', hourLabel: '07', temp: 3, feelsLike: 0, precipMm: 0, precipProb: 5, windKmh: 6, gustsKmh: 10, weatherCode: 45, isDay: true, visibilityM: 600, isFog: true, fogStrength: 0.78 },
        { timeIso: '2026-12-17T08:00', hourLabel: '08', temp: 4, feelsLike: 1, precipMm: 0, precipProb: 5, windKmh: 7, gustsKmh: 12, weatherCode: 45, isDay: true, visibilityM: 1400, isFog: true, fogStrength: 0.58 },
        { timeIso: '2026-12-17T09:00', hourLabel: '09', temp: 6, feelsLike: 4, precipMm: 0, precipProb: 5, windKmh: 9, gustsKmh: 14, weatherCode: 45, isDay: true, visibilityM: 3200, isFog: true, fogStrength: 0.36 },
        { timeIso: '2026-12-17T10:00', hourLabel: '10', temp: 9, feelsLike: 7, precipMm: 0, precipProb: 10, windKmh: 11, gustsKmh: 18, weatherCode: 2, isDay: true, visibilityM: 12000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T11:00', hourLabel: '11', temp: 10, feelsLike: 9, precipMm: 0, precipProb: 10, windKmh: 12, gustsKmh: 19, weatherCode: 2, isDay: true, visibilityM: 15000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T12:00', hourLabel: '12', temp: 11, feelsLike: 10, precipMm: 0, precipProb: 5, windKmh: 12, gustsKmh: 20, weatherCode: 1, isDay: true, visibilityM: 20000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T13:00', hourLabel: '13', temp: 11, feelsLike: 10, precipMm: 0, precipProb: 5, windKmh: 10, gustsKmh: 17, weatherCode: 1, isDay: true, visibilityM: 20000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T14:00', hourLabel: '14', temp: 10, feelsLike: 8, precipMm: 0, precipProb: 10, windKmh: 9, gustsKmh: 15, weatherCode: 2, isDay: true, visibilityM: 18000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T15:00', hourLabel: '15', temp: 8, feelsLike: 6, precipMm: 0, precipProb: 10, windKmh: 8, gustsKmh: 13, weatherCode: 2, isDay: true, visibilityM: 15000, isFog: false, fogStrength: 0 },
        { timeIso: '2026-12-17T16:00', hourLabel: '16', temp: 7, feelsLike: 4, precipMm: 0, precipProb: 15, windKmh: 7, gustsKmh: 11, weatherCode: 3, isDay: false, visibilityM: 12000, isFog: false, fogStrength: 0 },
      ],
    };
  }

  return {
    cityName: 'Poznań',
    updatedLabel: '14:20',
    fetchedAt: Date.now(),
    weatherCode: 2,
    isDay: true,
    weatherKind: 'partly',
    conditionLabel: 'Częściowe zachmurzenie',
    currentTemp: 14,
    feelsLike: 11,
    minTemp: 7,
    maxTemp: 17,
    precipProbNow: 15,
    precipSumToday: 3.8,
    windKmh: 14,
    gustsMaxKmh: 28,
    windDirCode: 'SW',
    aqi: 42,
    aqiLabel: 'Umiarkowana',
    aqiColor: '#34d399',
    visibilityM: 16000,
    isFogNow: false,
    headlineBadge: 'Deszcz 17–20',
    secondaryNote: 'Porywy 28 km/h · SW',
    sunEventLabel: 'Zachód 19:42',
    hours: [
      { timeIso: '2026-12-17T14:00', hourLabel: '14', temp: 14, feelsLike: 12, precipMm: 0, precipProb: 10, windKmh: 14, gustsKmh: 22, weatherCode: 2, isDay: true, visibilityM: 18000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T15:00', hourLabel: '15', temp: 16, feelsLike: 14, precipMm: 0, precipProb: 10, windKmh: 16, gustsKmh: 24, weatherCode: 1, isDay: true, visibilityM: 20000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T16:00', hourLabel: '16', temp: 17, feelsLike: 14, precipMm: 0, precipProb: 20, windKmh: 19, gustsKmh: 26, weatherCode: 2, isDay: true, visibilityM: 16000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T17:00', hourLabel: '17', temp: 15, feelsLike: 11, precipMm: 0.3, precipProb: 55, windKmh: 24, gustsKmh: 28, weatherCode: 51, isDay: true, visibilityM: 11000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T18:00', hourLabel: '18', temp: 12, feelsLike: 8, precipMm: 1.8, precipProb: 80, windKmh: 28, gustsKmh: 36, weatherCode: 63, isDay: true, visibilityM: 7000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T19:00', hourLabel: '19', temp: 11, feelsLike: 7, precipMm: 1.2, precipProb: 75, windKmh: 22, gustsKmh: 30, weatherCode: 61, isDay: false, visibilityM: 8500, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T20:00', hourLabel: '20', temp: 10, feelsLike: 7, precipMm: 0.5, precipProb: 45, windKmh: 16, gustsKmh: 22, weatherCode: 51, isDay: false, visibilityM: 10000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T21:00', hourLabel: '21', temp: 9, feelsLike: 7, precipMm: 0, precipProb: 15, windKmh: 12, gustsKmh: 18, weatherCode: 3, isDay: false, visibilityM: 14000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T22:00', hourLabel: '22', temp: 8, feelsLike: 6, precipMm: 0, precipProb: 10, windKmh: 9, gustsKmh: 14, weatherCode: 0, isDay: false, visibilityM: 16000, isFog: false, fogStrength: 0 },
      { timeIso: '2026-12-17T23:00', hourLabel: '23', temp: 7, feelsLike: 5, precipMm: 0, precipProb: 5, windKmh: 8, gustsKmh: 12, weatherCode: 0, isDay: false, visibilityM: 16000, isFog: false, fogStrength: 0 },
    ],
  };
}

export function WidgetPreviewModal({ visible, onClose, liveSnapshot }: WidgetPreviewModalProps) {
  const [scene, setScene] = useState<'live' | 'rain' | 'fog'>('live');

  const activeSnap = useMemo(() => {
    if (scene === 'rain') return createDemo4x2Snapshot('rain');
    if (scene === 'fog') return createDemo4x2Snapshot('fog');
    return liveSnapshot ?? createDemo4x2Snapshot('rain');
  }, [scene, liveSnapshot]);

  const svg4x2 = useMemo(() => buildWidget4x2Svg(activeSnap), [activeSnap]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Podgląd widżetów Android</Text>
              <Text style={styles.subtitle}>Ostatnie miasto GPS · kolory zależne od pogody</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Zamknij</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.sectionLabel}>1. Widżet 1×1 „Żywa ikona” (przeszklone ikony, bez miasta)</Text>
            <View style={styles.iconRow}>
              {DEMO_STATES.map(item => {
                const snap: WidgetSnapshot = { ...activeSnap, ...item.patch };
                const xml = buildWidget1x1Svg(snap);
                return (
                  <View key={item.label} style={styles.iconItem}>
                    <UniversalSvg xml={xml} width={58} height={58} />
                    <Text style={styles.iconLabel}>{item.label}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.sceneHeader}>
              <Text style={styles.sectionLabel}>2. Widżet 4×2 z wykresem i linią odczuwalnej</Text>
              <View style={styles.tabs}>
                {(['live', 'rain', 'fog'] as const).map(tab => (
                  <Pressable
                    key={tab}
                    onPress={() => setScene(tab)}
                    style={[styles.tabBtn, scene === tab && styles.tabBtnActive]}
                  >
                    <Text style={[styles.tabText, scene === tab && styles.tabTextActive]}>
                      {tab === 'live' ? 'Na żywo' : tab === 'rain' ? 'Deszcz' : 'Mgła'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.widget4Frame}>
              <UniversalSvg xml={svg4x2} width="100%" height={198} />
            </View>

            <Text style={styles.hint}>
              Na Androidzie (Xiaomi 12) przytrzymaj pusty pulpit → Widżety → Pogoda i dodaj „Żywa ikona 1×1” lub „Wykres 4×2”.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: '#0c1322',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 15,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
  subtitle: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e4e4e7',
  },
  content: {
    gap: 12,
    paddingBottom: 18,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  iconRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  iconItem: {
    alignItems: 'center',
    gap: 5,
  },
  iconLabel: {
    fontSize: 10,
    color: '#cbd5e1',
  },
  sceneHeader: {
    gap: 8,
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
  },
  tabBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  tabBtnActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
  },
  tabText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94a3b8',
  },
  tabTextActive: {
    color: '#ffffff',
  },
  widget4Frame: {
    borderRadius: 20,
    padding: 8,
    backgroundColor: '#070b15',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    color: '#94a3b8',
  },
});
