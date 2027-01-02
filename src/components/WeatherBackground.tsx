import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { getWeatherKind } from '../lib/weather-codes';
import { UniversalSvg } from './UniversalSvg';

interface WeatherBackgroundProps {
  weatherCode: number;
  isDay: boolean;
  paused?: boolean;
  children: React.ReactNode;
}

type EffectType =
  | 'sunny'
  | 'partly'
  | 'cloudy'
  | 'cloudy-night'
  | 'starry'
  | 'partly-night'
  | 'drizzle'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog'
  | 'none';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

function getEffectType(code: number, isDay: boolean): EffectType {
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle';
  if ([95, 96, 99].includes(code)) return 'storm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([45, 48].includes(code)) return 'fog';
  if (code === 0 || code === 1) return isDay ? 'sunny' : 'starry';
  if (code === 2) return isDay ? 'partly' : 'partly-night';
  if (code === 3) return isDay ? 'cloudy' : 'cloudy-night';
  return 'none';
}

const STOPS: Record<string, { cx: string; cy: string; r: string; stops: [string, string][] }> = {
  sunny: {
    cx: '86%',
    cy: '11%',
    r: '105%',
    stops: [
      ['0%', '#fff3c4'],
      ['14%', '#ffca28'],
      ['36%', '#2998f2'],
      ['72%', '#1565c0'],
      ['100%', '#0a3a82'],
    ],
  },
  'clear-night': {
    cx: '82%',
    cy: '14%',
    r: '105%',
    stops: [
      ['0%', '#283593'],
      ['28%', '#161f61'],
      ['65%', '#0a1030'],
      ['100%', '#040714'],
    ],
  },
  partly: {
    cx: '82%',
    cy: '11%',
    r: '105%',
    stops: [
      ['0%', '#ffe082'],
      ['16%', '#ffa726'],
      ['42%', '#29b6f6'],
      ['74%', '#0277bd'],
      ['100%', '#014a82'],
    ],
  },
  'partly-night': {
    cx: '78%',
    cy: '16%',
    r: '105%',
    stops: [
      ['0%', '#3949ab'],
      ['34%', '#1b2258'],
      ['70%', '#0d122d'],
      ['100%', '#050816'],
    ],
  },
  cloudy: {
    cx: '55%',
    cy: '12%',
    r: '105%',
    stops: [
      ['0%', '#6c8796'],
      ['32%', '#4b616e'],
      ['68%', '#31424c'],
      ['100%', '#1b262d'],
    ],
  },
  'cloudy-night': {
    cx: '55%',
    cy: '18%',
    r: '105%',
    stops: [
      ['0%', '#2d3c49'],
      ['40%', '#1a242e'],
      ['100%', '#0c1218'],
    ],
  },
  drizzle: {
    cx: '65%',
    cy: '14%',
    r: '105%',
    stops: [
      ['0%', '#3d8da6'],
      ['34%', '#245e75'],
      ['70%', '#153f52'],
      ['100%', '#0a2330'],
    ],
  },
  rain: {
    cx: '68%',
    cy: '14%',
    r: '105%',
    stops: [
      ['0%', '#235e8c'],
      ['32%', '#153d63'],
      ['68%', '#0c2440'],
      ['100%', '#061222'],
    ],
  },
  storm: {
    cx: '50%',
    cy: '10%',
    r: '105%',
    stops: [
      ['0%', '#56348f'],
      ['28%', '#2f1a59'],
      ['62%', '#180f36'],
      ['100%', '#090617'],
    ],
  },
  snow: {
    cx: '60%',
    cy: '10%',
    r: '105%',
    stops: [
      ['0%', '#81ccf7'],
      ['26%', '#4aa3e8'],
      ['58%', '#2277c7'],
      ['84%', '#14539c'],
      ['100%', '#0b326b'],
    ],
  },
  fog: {
    cx: '50%',
    cy: '18%',
    r: '105%',
    stops: [
      ['0%', '#8ba2ae'],
      ['36%', '#647f8d'],
      ['70%', '#425762'],
      ['100%', '#223038'],
    ],
  },
};

function buildBackgroundSvg(kind: string): string {
  const g = STOPS[kind] ?? STOPS.cloudy;
  const stops = g.stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}" />`).join('');
  const glow = (id: string, cx: string, cy: string, r: string, inner: string, mid: string) =>
    `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">
      <stop offset="0%" stop-color="${inner}" />
      <stop offset="46%" stop-color="${mid}" />
      <stop offset="100%" stop-color="${mid}" stop-opacity="0" />
    </radialGradient>`;

  let extras = '';
  if (kind === 'sunny') {
    extras =
      `<defs>${glow('g1', '88%', '7%', '50%', 'rgba(254,240,138,0.58)', 'rgba(245,158,11,0.18)')}${glow('g2', '18%', '58%', '54%', 'rgba(96,165,250,0.22)', 'rgba(56,189,248,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'partly') {
    extras =
      `<defs>${glow('g1', '84%', '8%', '44%', 'rgba(251,191,36,0.48)', 'rgba(245,158,11,0.14)')}${glow('g2', '18%', '48%', '50%', 'rgba(56,189,248,0.20)', 'rgba(14,165,233,0.04)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'partly-night' || kind === 'clear-night') {
    extras =
      `<defs>${glow('g1', '82%', '14%', '46%', 'rgba(129,140,248,0.32)', 'rgba(99,102,241,0.08)')}${glow('g2', '12%', '56%', '54%', 'rgba(37,99,235,0.24)', 'rgba(30,64,175,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'drizzle') {
    extras =
      `<defs>${glow('g1', '50%', '26%', '60%', 'rgba(56,189,248,0.22)', 'rgba(14,116,144,0.06)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'rain' || kind === 'storm') {
    extras =
      `<defs>${glow('g1', '50%', '30%', '62%', 'rgba(59,130,246,0.24)', 'rgba(30,58,138,0.07)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
    if (kind === 'storm') {
      extras +=
        `<defs>${glow('g2', '50%', '14%', '56%', 'rgba(168,85,247,0.34)', 'rgba(126,34,206,0.08)')}</defs>` +
        `<rect width="100%" height="100%" fill="url(#g2)" />`;
    }
  } else if (kind === 'snow') {
    extras =
      `<defs>${glow('g1', '84%', '20%', '48%', 'rgba(224,242,254,0.36)', 'rgba(125,211,252,0.09)')}${glow('g2', '12%', '60%', '50%', 'rgba(96,165,250,0.22)', 'rgba(59,130,246,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'cloudy') {
    extras =
      `<defs>${glow('g1', '74%', '11%', '50%', 'rgba(226,232,240,0.24)', 'rgba(148,163,184,0.06)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'cloudy-night') {
    extras =
      `<defs>${glow('g1', '78%', '14%', '48%', 'rgba(148,163,184,0.20)', 'rgba(71,85,105,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="none">
    <defs><radialGradient id="bg" cx="${g.cx}" cy="${g.cy}" r="${g.r}">${stops}</radialGradient></defs>
    <rect width="390" height="844" fill="url(#bg)" />
    ${extras}
  </svg>`;
}

const STATIC_CLOUD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="none">
  <defs>
    <radialGradient id="c1" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.14" /><stop offset="52%" stop-color="#ffffff" stop-opacity="0.04" /><stop offset="78%" stop-color="#ffffff" stop-opacity="0" /></radialGradient>
    <radialGradient id="c2" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#bfdbfe" stop-opacity="0.11" /><stop offset="52%" stop-color="#bfdbfe" stop-opacity="0.03" /><stop offset="78%" stop-color="#bfdbfe" stop-opacity="0" /></radialGradient>
    <radialGradient id="c3" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.08" /><stop offset="72%" stop-color="#cbd5e1" stop-opacity="0" /></radialGradient>
  </defs>
  <ellipse cx="138" cy="144" rx="234" ry="112" fill="url(#c1)" />
  <ellipse cx="255" cy="248" rx="214" ry="104" fill="url(#c2)" />
  <ellipse cx="128" cy="384" rx="192" ry="96" fill="url(#c3)" />
</svg>`;

const SUN_CORONA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 260">
  <defs>
    <radialGradient id="sc1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.88" />
      <stop offset="18%" stop-color="#fef9c3" stop-opacity="0.66" />
      <stop offset="40%" stop-color="#fde047" stop-opacity="0.32" />
      <stop offset="70%" stop-color="#f59e0b" stop-opacity="0.10" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="130" cy="130" r="130" fill="url(#sc1)" />
</svg>`;

const SUN_BEAMS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
  <defs>
    <linearGradient id="beam" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.32" />
      <stop offset="40%" stop-color="#fde047" stop-opacity="0.13" />
      <stop offset="78%" stop-color="#f59e0b" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </linearGradient>
  </defs>
  <polygon points="284,6 82,286 142,296 296,20" fill="url(#beam)" />
  <polygon points="288,10 10,176 48,220 296,20" fill="url(#beam)" opacity="0.82" />
  <polygon points="290,12 194,296 246,296 298,24" fill="url(#beam)" opacity="0.66" />
</svg>`;

const MOON_HALO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
  <defs>
    <radialGradient id="mh1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#e0e7ff" stop-opacity="0.46" />
      <stop offset="30%" stop-color="#a5b4fc" stop-opacity="0.22" />
      <stop offset="64%" stop-color="#6366f1" stop-opacity="0.07" />
      <stop offset="100%" stop-color="#312e81" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="80" cy="80" r="78" fill="url(#mh1)" />
  <circle cx="80" cy="80" r="14" fill="#eef2ff" opacity="0.82" />
  <circle cx="86" cy="76" r="12.5" fill="#1b2363" opacity="0.86" />
</svg>`;

const LIGHTNING_BOLT_A_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 220">
  <path d="M 78 0 L 60 50 L 80 56 L 48 118 L 68 124 L 38 192" fill="none" stroke="rgba(196,181,253,0.48)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 78 0 L 60 50 L 80 56 L 48 118 L 68 124 L 38 192" fill="none" stroke="#f5f3ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 60 50 L 40 82 L 48 86 L 30 114" fill="none" stroke="rgba(224,231,255,0.78)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 68 124 L 88 150 L 82 156 L 98 178" fill="none" stroke="rgba(224,231,255,0.68)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

const LIGHTNING_BOLT_B_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 220">
  <path d="M 55 0 L 73 48 L 57 58 L 86 114 L 69 122 L 94 186" fill="none" stroke="rgba(165,180,252,0.44)" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 55 0 L 73 48 L 57 58 L 86 114 L 69 122 L 94 186" fill="none" stroke="#eef2ff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 73 48 L 95 80 L 86 86 L 106 110" fill="none" stroke="rgba(224,231,255,0.74)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

/* ───────────── Shared Native-Driver Animation Helpers ───────────── */

function useLinearCycle(durationMs: number) {
  const [val] = useState(() => new Animated.Value(0));
  useEffect(() => {
    val.setValue(0);
    const anim = Animated.loop(
      Animated.timing(val, {
        toValue: 1,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [val, durationMs]);
  return val;
}

function usePingPong(durationMs: number, delayMs = 0, enabled = true) {
  const [val] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled) {
      val.stopAnimation();
      return;
    }
    val.setValue(0);
    const anim = Animated.loop(
      Animated.sequence([
        ...(delayMs > 0 ? [Animated.delay(delayMs)] : []),
        Animated.timing(val, {
          toValue: 1,
          duration: durationMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(val, {
          toValue: 0,
          duration: durationMs,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [val, durationMs, delayMs, enabled]);
  return val;
}

function clampPhase(phase: number): number {
  return Math.max(0.06, Math.min(0.94, phase));
}

function makeWrapOffset(
  driver: Animated.Value,
  rawPhase: number,
  start: number,
  end: number,
): Animated.AnimatedInterpolation<number> {
  const phase = clampPhase(rawPhase);
  const span = end - start;
  const v0 = start + (1 - phase) * span;
  return driver.interpolate({
    inputRange: [0, phase - 0.001, phase, phase + 0.001, 1],
    outputRange: [v0, end, end, start, v0],
  });
}

function makeWrapOpacity(
  driver: Animated.Value,
  rawPhase: number,
  baseOp: number,
): Animated.AnimatedInterpolation<number> {
  const phase = clampPhase(rawPhase);
  return driver.interpolate({
    inputRange: [0, phase - 0.03, phase - 0.002, phase + 0.002, phase + 0.03, 1],
    outputRange: [baseOp, baseOp, 0, 0, baseOp, baseOp],
  });
}

/* ───────────── Lightweight Native Atmospheric Effects ───────────── */

function SoftCloudRibbon({
  driver,
  phase,
  topPct,
  ribbonW,
  ribbonH,
  viewportW,
  baseColor,
  peakOpacity,
  reverse = false,
}: {
  driver: Animated.Value;
  phase: number;
  topPct: number;
  ribbonW: number;
  ribbonH: number;
  viewportW: number;
  baseColor: string;
  peakOpacity: number;
  reverse?: boolean;
}) {
  const start = reverse ? viewportW + 40 : -ribbonW - 40;
  const end = reverse ? -ribbonW - 40 : viewportW + 40;
  const translateX = makeWrapOffset(driver, phase, start, end);
  const opacity = makeWrapOpacity(driver, phase, 1);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: `${topPct}%`,
        left: 0,
        width: ribbonW,
        height: ribbonH,
        opacity,
        transform: [{ translateX }],
      }}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', baseColor, baseColor, 'rgba(255,255,255,0)']}
        locations={[0, 0.28, 0.72, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: ribbonH * 0.62,
          borderRadius: ribbonH * 0.35,
          opacity: peakOpacity,
        }}
      />
      <LinearGradient
        colors={['rgba(255,255,255,0)', baseColor, 'rgba(255,255,255,0)']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          position: 'absolute',
          left: ribbonW * 0.16,
          width: ribbonW * 0.52,
          top: ribbonH * 0.08,
          height: ribbonH * 0.68,
          borderRadius: ribbonH * 0.36,
          opacity: peakOpacity * 0.9,
        }}
      />
      <LinearGradient
        colors={['rgba(255,255,255,0)', baseColor, 'rgba(255,255,255,0)']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          position: 'absolute',
          left: ribbonW * 0.42,
          width: ribbonW * 0.44,
          top: ribbonH * 0.22,
          height: ribbonH * 0.56,
          borderRadius: ribbonH * 0.3,
          opacity: peakOpacity * 0.75,
        }}
      />
    </Animated.View>
  );
}

function CloudDeck({ effectType, width }: { effectType: EffectType; width: number }) {
  const cSlow = useLinearCycle(effectType === 'storm' ? 28_000 : effectType === 'rain' ? 32_000 : 40_000);
  const cFast = useLinearCycle(effectType === 'storm' ? 19_000 : effectType === 'rain' ? 22_000 : 28_000);

  const palette = useMemo(() => {
    if (effectType === 'partly') return { top: '#fffbeb', mid: '#e2e8f0', op: 0.18 };
    if (effectType === 'cloudy') return { top: '#e2e8f0', mid: '#cbd5e1', op: 0.18 };
    if (effectType === 'cloudy-night' || effectType === 'partly-night') return { top: '#94a3b8', mid: '#64748b', op: 0.14 };
    if (effectType === 'storm') return { top: '#94a3b8', mid: '#475569', op: 0.22 };
    return { top: '#bae6fd', mid: '#64748b', op: 0.17 };
  }, [effectType]);

  const showThird = effectType === 'cloudy' || effectType === 'cloudy-night';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <UniversalSvg xml={STATIC_CLOUD_SVG} width="100%" height="100%" resizeMode="stretch" />
      <SoftCloudRibbon
        driver={cSlow}
        phase={0.18}
        topPct={1}
        ribbonW={Math.round(width * 1.15)}
        ribbonH={120}
        viewportW={width}
        baseColor={palette.top}
        peakOpacity={palette.op}
      />
      <SoftCloudRibbon
        driver={cFast}
        phase={0.62}
        topPct={16}
        ribbonW={Math.round(width * 0.95)}
        ribbonH={104}
        viewportW={width}
        baseColor={palette.mid}
        peakOpacity={palette.op * 0.85}
      />
      {showThird ? (
        <SoftCloudRibbon
          driver={cSlow}
          phase={0.78}
          topPct={32}
          ribbonW={Math.round(width * 1.05)}
          ribbonH={96}
          viewportW={width}
          baseColor={palette.mid}
          peakOpacity={palette.op * 0.7}
          reverse
        />
      ) : null}
    </View>
  );
}

interface DropSpec {
  id: number;
  leftPct: number;
  layer: 0 | 1 | 2;
  phase: number;
  len: number;
  w: number;
  op: number;
  tip: boolean;
}

function buildRainDrops(count: number, storm: boolean): DropSpec[] {
  const list: DropSpec[] = [];
  for (let i = 0; i < count; i++) {
    const layer = (i % 3) as 0 | 1 | 2;
    const h = (i * 37 + layer * 19 + 11) % 100;
    const leftPct = 3 + ((i + 0.35) / count) * 94 + ((h % 7) - 3) * 0.6;
    const phase = 0.08 + (((i * 29 + layer * 17) % 84) / 100);
    const len =
      layer === 0 ? (storm ? 22 : 16) + (h % 8) : layer === 1 ? (storm ? 32 : 24) + (h % 12) : (storm ? 46 : 36) + (h % 14);
    const w = layer === 0 ? 1 : layer === 1 ? 1.4 : 1.9;
    const op = layer === 0 ? 0.34 : layer === 1 ? 0.56 : 0.78;
    list.push({ id: i, leftPct, layer, phase, len, w, op, tip: layer === 2 || (layer === 1 && i % 2 === 0) });
  }
  return list;
}

function StormLightning() {
  const [flash] = useState(() => new Animated.Value(0));
  const [sheet] = useState(() => new Animated.Value(0));
  const [boltA] = useState(() => new Animated.Value(0));
  const [boltB] = useState(() => new Animated.Value(0));

  useEffect(() => {
    flash.setValue(0);
    sheet.setValue(0);
    boltA.setValue(0);
    boltB.setValue(0);
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(3000),
        Animated.timing(sheet, { toValue: 0.68, duration: 90, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(sheet, { toValue: 0.1, duration: 140, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.26, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0.92, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0.96, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.04, duration: 85, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0.2, duration: 85, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.42, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 1, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0, duration: 400, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0, duration: 440, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(3800),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.34, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0.82, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltB, { toValue: 0.94, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0, duration: 340, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltB, { toValue: 0, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(2000),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [flash, sheet, boltA, boltB]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 220, opacity: sheet }}
      >
        <LinearGradient
          colors={['rgba(237,233,254,0.62)', 'rgba(167,139,250,0.26)', 'rgba(76,29,149,0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: '#e0e7ff', opacity: flash }]}
      />
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, right: '12%', width: 140, height: 220, opacity: boltA }}
      >
        <UniversalSvg xml={LIGHTNING_BOLT_A_SVG} width={140} height={220} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: '10%', width: 140, height: 220, opacity: boltB }}
      >
        <UniversalSvg xml={LIGHTNING_BOLT_B_SVG} width={140} height={220} />
      </Animated.View>
    </View>
  );
}

function RainAtmosphere({ height, storm }: { height: number; storm: boolean }) {
  const d0 = useLinearCycle(storm ? 1050 : 1320);
  const d1 = useLinearCycle(storm ? 740 : 900);
  const d2 = useLinearCycle(storm ? 520 : 640);
  const drivers = [d0, d1, d2];
  const drops = useMemo(() => buildRainDrops(26, storm), [storm]);
  const fallEnd = height + 70;
  const tilt = storm ? '13deg' : '9deg';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        style={{
          position: 'absolute',
          top: -60,
          bottom: -60,
          left: -70,
          right: -70,
          transform: [{ rotate: tilt }],
        }}
        pointerEvents="none"
      >
        {drops.map(drop => {
          const driver = drivers[drop.layer];
          const translateY = makeWrapOffset(driver, drop.phase, -70, fallEnd);
          const opacity = makeWrapOpacity(driver, drop.phase, drop.op);
          const color = drop.layer === 2 ? '#e0f2fe' : drop.layer === 1 ? '#bae6fd' : '#93c5fd';
          return (
            <Animated.View
              key={drop.id}
              style={{
                position: 'absolute',
                top: 0,
                left: `${drop.leftPct}%`,
                width: drop.w,
                height: drop.len,
                borderRadius: drop.w,
                backgroundColor: color,
                opacity,
                transform: [{ translateY }],
              }}
            >
              {drop.tip ? (
                <View
                  style={{
                    position: 'absolute',
                    bottom: -1,
                    left: -0.4,
                    width: drop.w + 0.8,
                    height: 3.4,
                    borderRadius: 2,
                    backgroundColor: '#ffffff',
                  }}
                />
              ) : null}
            </Animated.View>
          );
        })}
      </View>

      <LinearGradient
        colors={['rgba(186,230,253,0)', 'rgba(186,230,253,0.06)', 'rgba(14,116,144,0.14)']}
        locations={[0, 0.65, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.round(height * 0.32) }}
        pointerEvents="none"
      />
      {storm ? <StormLightning /> : null}
    </View>
  );
}

function DrizzleAtmosphere({ height }: { height: number }) {
  const d0 = useLinearCycle(2050);
  const d1 = useLinearCycle(1400);
  const drivers = [d0, d1];
  const drops = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const layer = (i % 2) as 0 | 1;
        const h = (i * 43 + layer * 23 + 7) % 100;
        return {
          id: i,
          layer,
          leftPct: 4 + ((i + 0.4) / 18) * 92 + ((h % 5) - 2) * 0.5,
          phase: 0.08 + (((i * 31 + layer * 19) % 84) / 100),
          len: layer === 0 ? 11 + (h % 6) : 16 + (h % 8),
          w: layer === 0 ? 1 : 1.25,
          op: layer === 0 ? 0.32 : 0.54,
        };
      }),
    [],
  );
  const fallEnd = height + 50;

  return (
    <View
      style={{
        position: 'absolute',
        top: -40,
        bottom: -40,
        left: -40,
        right: -40,
        transform: [{ rotate: '6deg' }],
      }}
      pointerEvents="none"
    >
      {drops.map(drop => {
        const driver = drivers[drop.layer];
        const translateY = makeWrapOffset(driver, drop.phase, -50, fallEnd);
        const opacity = makeWrapOpacity(driver, drop.phase, drop.op);
        return (
          <Animated.View
            key={drop.id}
            style={{
              position: 'absolute',
              top: 0,
              left: `${drop.leftPct}%`,
              width: drop.w,
              height: drop.len,
              borderRadius: 1,
              backgroundColor: drop.layer === 1 ? '#cffafe' : '#67e8f9',
              opacity,
              transform: [{ translateY }],
            }}
          />
        );
      })}
    </View>
  );
}

function SnowAtmosphere({ height }: { height: number }) {
  const d0 = useLinearCycle(9800);
  const d1 = useLinearCycle(6800);
  const d2 = useLinearCycle(4900);
  const sway = usePingPong(4600);
  const drivers = [d0, d1, d2];

  const flakes = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const layer = (i % 3) as 0 | 1 | 2;
        const h = (i * 41 + layer * 17 + 13) % 100;
        const size = layer === 0 ? 2.8 + (h % 2) : layer === 1 ? 4.8 + (h % 3) : 9 + (h % 5);
        const swayAmp = layer === 0 ? 9 : layer === 1 ? 15 : 22;
        return {
          id: i,
          layer,
          leftPct: 3 + ((i + 0.35) / 24) * 94 + ((h % 7) - 3) * 0.5,
          phase: 0.08 + (((i * 27 + layer * 13) % 84) / 100),
          size,
          swayAmp: i % 2 === 0 ? swayAmp : -swayAmp,
          op: layer === 0 ? 0.62 : layer === 1 ? 0.85 : 0.28,
        };
      }),
    [],
  );

  const fallEnd = height + 40;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {flakes.map(flake => {
        const driver = drivers[flake.layer];
        const translateY = makeWrapOffset(driver, flake.phase, -40, fallEnd);
        const translateX = sway.interpolate({ inputRange: [0, 1], outputRange: [-flake.swayAmp, flake.swayAmp] });
        const opacity = makeWrapOpacity(driver, flake.phase, flake.op);
        return (
          <Animated.View
            key={flake.id}
            style={{
              position: 'absolute',
              top: 0,
              left: `${flake.leftPct}%`,
              width: flake.size,
              height: flake.size,
              borderRadius: flake.size / 2,
              backgroundColor: flake.layer === 2 ? 'rgba(224,242,254,0.72)' : '#ffffff',
              borderWidth: flake.layer === 1 ? 0.8 : 0,
              borderColor: 'rgba(186,230,253,0.9)',
              opacity,
              transform: [{ translateY }, { translateX }],
            }}
          />
        );
      })}
    </View>
  );
}

function FogAtmosphere({ width }: { width: number }) {
  const cSlow = useLinearCycle(30_000);
  const cFast = useLinearCycle(22_000);
  const ribbonW = Math.round(width * 1.25);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SoftCloudRibbon
        driver={cSlow}
        phase={0.14}
        topPct={8}
        ribbonW={ribbonW}
        ribbonH={140}
        viewportW={width}
        baseColor="#f1f5f9"
        peakOpacity={0.16}
      />
      <SoftCloudRibbon
        driver={cFast}
        phase={0.56}
        topPct={34}
        ribbonW={Math.round(width * 1.1)}
        ribbonH={160}
        viewportW={width}
        baseColor="#e2e8f0"
        peakOpacity={0.19}
        reverse
      />
      <SoftCloudRibbon
        driver={cSlow}
        phase={0.82}
        topPct={62}
        ribbonW={ribbonW}
        ribbonH={150}
        viewportW={width}
        baseColor="#cbd5e1"
        peakOpacity={0.15}
      />
    </View>
  );
}

function SunnyAtmosphere({ height, intense }: { height: number; intense: boolean }) {
  const pulse = usePingPong(4200);
  const m0 = useLinearCycle(11_500);
  const m1 = useLinearCycle(16_500);
  const drivers = [m0, m1];

  const coronaScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.12] });
  const coronaOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.68 : 0.45, intense ? 0.96 : 0.72] });
  const beamRotate = pulse.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] });
  const beamOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.48 : 0.28, intense ? 0.85 : 0.56] });

  const motes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const layer = (i % 2) as 0 | 1;
        const h = (i * 53 + 17) % 100;
        return {
          id: i,
          layer,
          leftPct: 24 + ((i * 19 + h) % 68),
          phase: 0.08 + (((i * 23 + layer * 17) % 84) / 100),
          size: 2.5 + (i % 3) * 1.4,
          op: 0.34 + (i % 3) * 0.16,
        };
      }),
    [],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -24,
          right: -24,
          width: 300,
          height: 300,
          opacity: beamOpacity,
          transform: [{ rotate: beamRotate }],
        }}
      >
        <UniversalSvg xml={SUN_BEAMS_SVG} width={300} height={300} />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -86,
          right: -86,
          width: 260,
          height: 260,
          opacity: coronaOpacity,
          transform: [{ scale: coronaScale }],
        }}
      >
        <UniversalSvg xml={SUN_CORONA_SVG} width={260} height={260} />
      </Animated.View>

      {motes.map(mote => {
        const driver = drivers[mote.layer];
        const translateY = makeWrapOffset(driver, mote.phase, Math.round(height * 0.72), -20);
        const opacity = makeWrapOpacity(driver, mote.phase, mote.op);
        return (
          <Animated.View
            key={mote.id}
            style={{
              position: 'absolute',
              top: 0,
              left: `${mote.leftPct}%`,
              width: mote.size,
              height: mote.size,
              borderRadius: mote.size / 2,
              backgroundColor: '#fef08a',
              opacity,
              transform: [{ translateY }],
            }}
          />
        );
      })}
    </View>
  );
}

function ShootingStar({ topPct, leftPct, width, cycleMs, delayMs }: { topPct: number; leftPct: number; width: number; cycleMs: number; delayMs: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    t.setValue(0);
    const streakMs = 820;
    const waitMs = Math.max(2800, cycleMs - streakMs);
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(t, {
          toValue: 1,
          duration: streakMs,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.delay(waitMs),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [t, cycleMs, delayMs]);

  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-20, 185] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-12, 118] });
  const opacity = t.interpolate({ inputRange: [0, 0.14, 0.65, 1], outputRange: [0, 1, 0.74, 0] });
  const scaleX = t.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.2, 1, 0.35] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: `${topPct}%`,
        left: `${leftPct}%`,
        width,
        height: 2,
        opacity,
        transform: [{ translateX }, { translateY }, { rotate: '32deg' }, { scaleX }],
      }}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(186,230,253,0.85)', '#ffffff']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ flex: 1, borderRadius: 2 }}
      />
    </Animated.View>
  );
}

function NightAtmosphere({ starry }: { starry: boolean }) {
  const twinkleA = usePingPong(2400, 0);
  const twinkleB = usePingPong(3400, 1100);

  const opA = twinkleA.interpolate({ inputRange: [0, 1], outputRange: [0.36, 1] });
  const opB = twinkleB.interpolate({ inputRange: [0, 1], outputRange: [1, 0.32] });

  const [starsA, starsB] = useMemo(() => {
    const a: { id: number; leftPct: number; topPct: number; size: number; color: string }[] = [];
    const b: { id: number; leftPct: number; topPct: number; size: number; color: string }[] = [];
    for (let i = 0; i < 28; i++) {
      const target = i % 2 === 0 ? a : b;
      const color = i % 7 === 0 ? '#bae6fd' : i % 9 === 0 ? '#fde68a' : '#ffffff';
      target.push({
        id: i,
        leftPct: 3 + ((i * 37 + 11) % 94),
        topPct: 2 + ((i * 23 + (i % 5) * 7) % 60),
        size: i % 5 === 0 ? 3.2 : i % 3 === 0 ? 2.2 : 1.5,
        color,
      });
    }
    return [a, b];
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -12,
          right: -10,
          width: 160,
          height: 160,
          opacity: starry ? 0.92 : 0.6,
        }}
      >
        <UniversalSvg xml={MOON_HALO_SVG} width={160} height={160} />
      </View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: opA }]}>
        {starsA.map(s => (
          <View
            key={s.id}
            style={{
              position: 'absolute',
              left: `${s.leftPct}%`,
              top: `${s.topPct}%`,
              width: s.size,
              height: s.size,
              borderRadius: s.size / 2,
              backgroundColor: s.color,
            }}
          />
        ))}
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: opB }]}>
        {starsB.map(s => (
          <View
            key={s.id}
            style={{
              position: 'absolute',
              left: `${s.leftPct}%`,
              top: `${s.topPct}%`,
              width: s.size,
              height: s.size,
              borderRadius: s.size / 2,
              backgroundColor: s.color,
            }}
          />
        ))}
      </Animated.View>

      <ShootingStar topPct={12} leftPct={12} width={88} cycleMs={10_400} delayMs={1800} />
    </View>
  );
}

const CLOUD_EFFECTS: EffectType[] = ['partly', 'partly-night', 'cloudy', 'cloudy-night', 'rain', 'storm', 'drizzle', 'fog'];

const BackgroundEffects = React.memo(function BackgroundEffects({
  effectType,
  width,
  height,
}: {
  effectType: EffectType;
  width: number;
  height: number;
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {effectType === 'sunny' ? <SunnyAtmosphere height={height} intense /> : null}
      {effectType === 'partly' ? <SunnyAtmosphere height={height} intense={false} /> : null}
      {effectType === 'starry' || effectType === 'partly-night' ? (
        <NightAtmosphere starry={effectType === 'starry'} />
      ) : null}
      {CLOUD_EFFECTS.includes(effectType) && effectType !== 'fog' ? (
        <CloudDeck effectType={effectType} width={width} />
      ) : null}
      {effectType === 'rain' ? <RainAtmosphere height={height} storm={false} /> : null}
      {effectType === 'storm' ? <RainAtmosphere height={height} storm /> : null}
      {effectType === 'drizzle' ? <DrizzleAtmosphere height={height} /> : null}
      {effectType === 'snow' ? <SnowAtmosphere height={height} /> : null}
      {effectType === 'fog' ? <FogAtmosphere width={width} /> : null}
    </View>
  );
});

export function WeatherBackground({ weatherCode, isDay, paused = false, children }: WeatherBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const safeW = Math.round(Math.max(320, width));
  const safeH = Math.round(Math.max(640, height));
  const kind = getWeatherKind(weatherCode, isDay);
  const effectType = getEffectType(weatherCode, isDay);
  const bgSvg = useMemo(() => buildBackgroundSvg(kind), [kind]);

  const baseSvgLayer = useMemo(
    () => (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <UniversalSvg xml={bgSvg} width="100%" height="100%" resizeMode="stretch" />
      </View>
    ),
    [bgSvg],
  );

  return (
    <View style={styles.container}>
      {baseSvgLayer}

      {!paused ? (
        <BackgroundEffects effectType={effectType} width={safeW} height={safeH} />
      ) : CLOUD_EFFECTS.includes(effectType) ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <UniversalSvg xml={STATIC_CLOUD_SVG} width="100%" height="100%" resizeMode="stretch" />
        </View>
      ) : null}

      <LinearGradient
        colors={['rgba(0,0,0,0.14)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.32)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  content: {
    flex: 1,
  },
});
