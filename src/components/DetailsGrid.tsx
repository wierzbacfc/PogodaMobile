import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DailyData, HourlyData } from '../lib/types';
import {
  formatTemp,
  formatTime,
  getCloudCoverInfo,
  getMoonPhase,
  getSunArcProgress,
  getVisibilityInfo,
  uvColor,
  uvDescription,
} from '../lib/utils';
import { UniversalSvg } from './UniversalSvg';

type MetricType = 'sun' | 'visibility' | 'cloudiness' | 'humidity' | 'uv' | 'pressure';

interface DetailsGridProps {
  hourly: HourlyData;
  daily: DailyData;
  currentIdx: number;
  dailyIdx: number;
  utcOffsetSeconds: number;
}

export function DetailsGrid({
  hourly,
  daily,
  currentIdx,
  dailyIdx,
  utcOffsetSeconds,
}: DetailsGridProps) {
  const [selected, setSelected] = useState<MetricType | null>(null);

  const toggle = (m: MetricType) => setSelected(prev => (prev === m ? null : m));

  const sunrise = daily.sunrise?.[dailyIdx];
  const sunset = daily.sunset?.[dailyIdx];
  const sunArc = getSunArcProgress(sunrise, sunset, utcOffsetSeconds);
  const moon = getMoonPhase();

  const visM = hourly.visibility?.[currentIdx] ?? null;
  const visInfo = getVisibilityInfo(visM);
  const visText = visM === null ? '—' : `${visInfo.km} km`;

  const cloudVal = hourly.cloudcover?.[currentIdx] ?? 0;
  const cloudInfo = getCloudCoverInfo(cloudVal);

  const temp = hourly.temperature_2m[currentIdx];
  const humidity = hourly.relativehumidity_2m[currentIdx] ?? 0;
  const dewPoint = temp == null ? null : temp - (100 - humidity) / 5;

  const uvIndex = hourly.uv_index?.[currentIdx] ?? null;
  const dailyUvMax = daily.uv_index_max?.[dailyIdx] ?? null;
  const uvLabel = uvIndex === null ? 'Brak danych' : uvDescription(uvIndex);
  const uvCol = uvIndex === null ? '#a1a1aa' : uvColor(uvIndex);

  const pressure = hourly.surface_pressure?.[currentIdx];
  const pressureText = pressure == null ? '—' : `${Math.round(pressure)} hPa`;
  const pressureDesc =
    pressure == null ? 'Brak danych' : pressure > 1020 ? 'Wysokie (Wyż)' : pressure < 1005 ? 'Niskie (Niż)' : 'W normie';

  // Parabolic sun arc SVG matching PWA DetailsGrid
  const sunX = 10 + sunArc.progress * 100;
  const sunY = 32 - Math.sin(sunArc.progress * Math.PI) * 24;
  const sunArcSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 38">
    <path d="M10 32 Q60 -12 110 32" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2" stroke-dasharray="3 3" />
    <line x1="6" y1="32" x2="114" y2="32" stroke="rgba(255,255,255,0.18)" stroke-width="1" />
    <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="4.5" fill="${sunArc.isDay ? '#fbbf24' : '#818cf8'}" stroke="#ffffff" stroke-width="1.2" />
  </svg>`;

  const renderDetailBubble = (type: MetricType) => {
    if (type === 'sun') {
      return (
        <View style={styles.bubble}>
          <Text style={styles.bubbleTitle}>☀ Słońce i Księżyc · {sunArc.countdown}</Text>
          <View style={styles.bubbleRow}>
            <View style={styles.bubbleBox}>
              <Text style={styles.boxLabel}>WSCHÓD</Text>
              <Text style={styles.boxVal}>{formatTime(sunrise) || '—'}</Text>
            </View>
            <View style={styles.bubbleBox}>
              <Text style={styles.boxLabel}>ZACHÓD</Text>
              <Text style={[styles.boxVal, { color: '#fbbf24' }]}>{formatTime(sunset) || '—'}</Text>
            </View>
            <View style={styles.bubbleBox}>
              <Text style={styles.boxLabel}>DŁUGOŚĆ DNIA</Text>
              <Text style={styles.boxVal}>{sunArc.daylightStr}</Text>
            </View>
          </View>
          <Text style={styles.bubbleAdvice}>
            {moon.icon} Faza księżyca: {moon.name} ({moon.illumination}%)
          </Text>
        </View>
      );
    }
    if (type === 'visibility') {
      return (
        <View style={styles.bubble}>
          <Text style={styles.bubbleTitle}>👁 Widoczność pozioma · {visText}</Text>
          <Text style={styles.bubbleAdvice}>
            Warunki: <Text style={{ color: visInfo.color, fontWeight: '700' }}>{visInfo.label}</Text>. {visInfo.advice}
          </Text>
        </View>
      );
    }
    if (type === 'cloudiness') {
      return (
        <View style={styles.bubble}>
          <Text style={styles.bubbleTitle}>☁ Zachmurzenie · {cloudInfo.percent}%</Text>
          <Text style={styles.bubbleAdvice}>
            {cloudInfo.label}. {cloudInfo.desc}
          </Text>
        </View>
      );
    }
    if (type === 'humidity') {
      return (
        <View style={styles.bubble}>
          <Text style={styles.bubbleTitle}>💧 Wilgotność i punkt rosy · {Math.round(humidity)}%</Text>
          <Text style={styles.bubbleAdvice}>
            Punkt rosy: {formatTemp(dewPoint)} · Komfort: {humidity > 70 ? 'Wilgotno' : 'Komfortowo'}. Zakres 40–60% jest optymalny dla samopoczucia.
          </Text>
        </View>
      );
    }
    if (type === 'uv') {
      const spf =
        uvIndex === null ? '—' : uvIndex >= 8 ? 'SPF 50+' : uvIndex >= 6 ? 'SPF 30–50' : uvIndex >= 3 ? 'SPF 15–30' : 'Niepotrzebny';
      return (
        <View style={styles.bubble}>
          <Text style={styles.bubbleTitle}>☀ Indeks UV · {uvIndex === null ? '—' : Math.round(uvIndex)} / 11</Text>
          <Text style={styles.bubbleAdvice}>
            Maksimum dziś: {dailyUvMax === null ? '—' : Math.round(dailyUvMax)} · Zalecany filtr: {spf}.
          </Text>
        </View>
      );
    }
    return (
      <View style={styles.bubble}>
        <Text style={styles.bubbleTitle}>⏱ Ciśnienie atmosferyczne · {pressureText}</Text>
        <Text style={styles.bubbleAdvice}>
          Układ baryczny: {pressureDesc}.{' '}
          {pressure != null && pressure > 1020
            ? 'Wyż sprzyja stabilnej aurze.'
            : pressure != null && pressure < 1005
              ? 'Niż może powodować znużenie u meteopatów.'
              : 'Ciśnienie w normie barycznej.'}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.gridWrap}>
      {/* Row 1: Sun & Visibility */}
      <View style={styles.row}>
        <Pressable onPress={() => toggle('sun')} style={[styles.tile, selected === 'sun' && styles.tileActive]}>
          <Text style={styles.tileHead}>SŁOŃCE</Text>
          <UniversalSvg xml={sunArcSvg} width="100%" height={36} />
          <View style={styles.sunTimes}>
            <Text style={styles.tileSub}>↑ {formatTime(sunrise)}</Text>
            <Text style={[styles.tileSub, { color: '#fcd34d' }]}>↓ {formatTime(sunset)}</Text>
          </View>
        </Pressable>

        <Pressable onPress={() => toggle('visibility')} style={[styles.tile, selected === 'visibility' && styles.tileActive]}>
          <Text style={styles.tileHead}>WIDOCZNOŚĆ</Text>
          <Text style={styles.tileVal}>{visText}</Text>
          <Text style={[styles.tileSub, { color: visInfo.color }]} numberOfLines={1}>
            {visInfo.label}
          </Text>
        </Pressable>
      </View>
      {selected === 'sun' || selected === 'visibility' ? renderDetailBubble(selected) : null}

      {/* Row 2: Cloudiness & Humidity */}
      <View style={styles.row}>
        <Pressable onPress={() => toggle('cloudiness')} style={[styles.tile, selected === 'cloudiness' && styles.tileActive]}>
          <Text style={styles.tileHead}>ZACHMURZENIE</Text>
          <Text style={styles.tileVal}>{cloudInfo.percent}%</Text>
          <View style={styles.miniBar}>
            <View style={[styles.miniBarFill, { width: `${cloudInfo.percent}%`, backgroundColor: '#38bdf8' }]} />
          </View>
          <Text style={styles.tileSub} numberOfLines={1}>
            {cloudInfo.label}
          </Text>
        </Pressable>

        <Pressable onPress={() => toggle('humidity')} style={[styles.tile, selected === 'humidity' && styles.tileActive]}>
          <Text style={styles.tileHead}>WILGOTNOŚĆ</Text>
          <Text style={styles.tileVal}>{Math.round(humidity)}%</Text>
          <Text style={styles.tileSub}>Punkt rosy {formatTemp(dewPoint)}</Text>
        </Pressable>
      </View>
      {selected === 'cloudiness' || selected === 'humidity' ? renderDetailBubble(selected) : null}

      {/* Row 3: UV & Pressure */}
      <View style={styles.row}>
        <Pressable onPress={() => toggle('uv')} style={[styles.tile, selected === 'uv' && styles.tileActive]}>
          <Text style={styles.tileHead}>INDEKS UV</Text>
          <Text style={[styles.tileVal, { color: uvCol }]}>{uvIndex === null ? '—' : Math.round(uvIndex)}</Text>
          <Text style={styles.tileSub}>
            {uvLabel} · max {dailyUvMax === null ? '—' : Math.round(dailyUvMax)}
          </Text>
        </Pressable>

        <Pressable onPress={() => toggle('pressure')} style={[styles.tile, selected === 'pressure' && styles.tileActive]}>
          <Text style={styles.tileHead}>CIŚNIENIE</Text>
          <Text style={styles.tileVal}>{pressure == null ? '—' : Math.round(pressure)}</Text>
          <Text style={styles.tileSub}>hPa · {pressureDesc}</Text>
        </Pressable>
      </View>
      {selected === 'uv' || selected === 'pressure' ? renderDetailBubble(selected) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gridWrap: {
    marginTop: 12,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    minHeight: 88,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(11,13,20,0.72)',
    padding: 12,
    justifyContent: 'space-between',
  },
  tileActive: {
    borderColor: 'rgba(96,165,250,0.55)',
    backgroundColor: 'rgba(15,23,42,0.86)',
  },
  tileHead: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#a1a1aa',
  },
  tileVal: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    marginVertical: 2,
  },
  tileSub: {
    fontSize: 10.5,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
  },
  sunTimes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  miniBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
    marginVertical: 3,
  },
  miniBarFill: {
    height: 4,
    borderRadius: 2,
  },
  bubble: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(9,11,18,0.9)',
    padding: 12,
    gap: 8,
  },
  bubbleTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  bubbleRow: {
    flexDirection: 'row',
    gap: 6,
  },
  bubbleBox: {
    flex: 1,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  boxLabel: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#a1a1aa',
  },
  boxVal: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  bubbleAdvice: {
    fontSize: 11.5,
    lineHeight: 16,
    color: '#d4d4d8',
  },
});
