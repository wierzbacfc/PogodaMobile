import React, { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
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
    cx: '85%',
    cy: '12%',
    r: '100%',
    stops: [
      ['0%', '#ffe082'],
      ['18%', '#ffb300'],
      ['50%', '#1e88e5'],
      ['78%', '#1565c0'],
      ['100%', '#0d47a1'],
    ],
  },
  'clear-night': {
    cx: '80%',
    cy: '15%',
    r: '100%',
    stops: [
      ['0%', '#283593'],
      ['30%', '#1a237e'],
      ['65%', '#0d133a'],
      ['100%', '#050819'],
    ],
  },
  partly: {
    cx: '80%',
    cy: '12%',
    r: '100%',
    stops: [
      ['0%', '#ffd54f'],
      ['16%', '#ffa726'],
      ['45%', '#29b6f6'],
      ['75%', '#0288d1'],
      ['100%', '#01579b'],
    ],
  },
  'partly-night': {
    cx: '75%',
    cy: '18%',
    r: '100%',
    stops: [
      ['0%', '#3949ab'],
      ['35%', '#1e2560'],
      ['70%', '#0f1433'],
      ['100%', '#070919'],
    ],
  },
  cloudy: {
    cx: '50%',
    cy: '15%',
    r: '100%',
    stops: [
      ['0%', '#5d7b89'],
      ['34%', '#455a64'],
      ['68%', '#33444d'],
      ['100%', '#1f2b31'],
    ],
  },
  'cloudy-night': {
    cx: '50%',
    cy: '20%',
    r: '100%',
    stops: [
      ['0%', '#2b3944'],
      ['42%', '#1b242c'],
      ['100%', '#0e141a'],
    ],
  },
  drizzle: {
    cx: '65%',
    cy: '15%',
    r: '100%',
    stops: [
      ['0%', '#3896b3'],
      ['35%', '#246b82'],
      ['70%', '#184b5e'],
      ['100%', '#0d2d3a'],
    ],
  },
  rain: {
    cx: '70%',
    cy: '18%',
    r: '100%',
    stops: [
      ['0%', '#1f679c'],
      ['35%', '#154470'],
      ['70%', '#0d2a48'],
      ['100%', '#071628'],
    ],
  },
  storm: {
    cx: '50%',
    cy: '12%',
    r: '100%',
    stops: [
      ['0%', '#6638bd'],
      ['30%', '#3c1e74'],
      ['65%', '#211145'],
      ['100%', '#0e0720'],
    ],
  },
  snow: {
    cx: '60%',
    cy: '12%',
    r: '100%',
    stops: [
      ['0%', '#6ec1f8'],
      ['26%', '#42a5f5'],
      ['60%', '#1e88e5'],
      ['85%', '#1565c0'],
      ['100%', '#0c3d8a'],
    ],
  },
  fog: {
    cx: '50%',
    cy: '20%',
    r: '100%',
    stops: [
      ['0%', '#829aa6'],
      ['35%', '#607d8b'],
      ['70%', '#425660'],
      ['100%', '#233037'],
    ],
  },
};

function buildBackgroundSvg(kind: string): string {
  const g = STOPS[kind] ?? STOPS.cloudy;
  const stops = g.stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}" />`).join('');
  const glow = (id: string, cx: string, cy: string, r: string, inner: string, mid: string) =>
    `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">
      <stop offset="0%" stop-color="${inner}" />
      <stop offset="48%" stop-color="${mid}" />
      <stop offset="100%" stop-color="${mid}" stop-opacity="0" />
    </radialGradient>`;

  let extras = '';
  if (kind === 'sunny') {
    extras =
      `<defs>${glow('g1', '90%', '7%', '46%', 'rgba(253,224,71,0.52)', 'rgba(245,158,11,0.16)')}${glow('g2', '20%', '55%', '52%', 'rgba(96,165,250,0.22)', 'rgba(56,189,248,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'partly') {
    extras =
      `<defs>${glow('g1', '86%', '8%', '42%', 'rgba(251,191,36,0.46)', 'rgba(245,158,11,0.13)')}${glow('g2', '18%', '46%', '50%', 'rgba(56,189,248,0.20)', 'rgba(14,165,233,0.04)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'partly-night' || kind === 'clear-night') {
    extras =
      `<defs>${glow('g1', '84%', '18%', '48%', 'rgba(99,102,241,0.28)', 'rgba(99,102,241,0.07)')}${glow('g2', '10%', '56%', '52%', 'rgba(37,99,235,0.24)', 'rgba(37,99,235,0.06)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'drizzle') {
    extras =
      `<defs>${glow('g1', '50%', '30%', '58%', 'rgba(34,211,238,0.20)', 'rgba(34,211,238,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'rain' || kind === 'storm') {
    extras =
      `<defs>${glow('g1', '50%', '34%', '60%', 'rgba(59,130,246,0.26)', 'rgba(59,130,246,0.06)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
    if (kind === 'storm') {
      extras +=
        `<defs>${glow('g2', '50%', '16%', '54%', 'rgba(168,85,247,0.36)', 'rgba(147,51,234,0.08)')}</defs>` +
        `<rect width="100%" height="100%" fill="url(#g2)" />`;
    }
  } else if (kind === 'snow') {
    extras =
      `<defs>${glow('g1', '85%', '22%', '46%', 'rgba(186,230,253,0.32)', 'rgba(125,211,252,0.08)')}${glow('g2', '10%', '58%', '48%', 'rgba(96,165,250,0.24)', 'rgba(96,165,250,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'cloudy') {
    extras =
      `<defs>${glow('g1', '75%', '12%', '48%', 'rgba(226,232,240,0.20)', 'rgba(148,163,184,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'cloudy-night') {
    extras =
      `<defs>${glow('g1', '78%', '16%', '46%', 'rgba(129,140,248,0.18)', 'rgba(71,85,105,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="none">
    <defs><radialGradient id="bg" cx="${g.cx}" cy="${g.cy}" r="${g.r}">${stops}</radialGradient></defs>
    <rect width="390" height="844" fill="url(#bg)" />
    ${extras}
  </svg>`;
}

/* ───────────── Animation Hook Primitives (few shared drivers = low battery cost) ───────────── */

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

function usePingPong(durationMs: number, delayMs = 0) {
  const [val] = useState(() => new Animated.Value(0));
  useEffect(() => {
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
  }, [val, durationMs, delayMs]);
  return val;
}

/* ───────────── Seamless Parallax Particle Sheet (1 Animated.View per depth plane) ───────────── */

interface ParallaxSheetProps {
  tileSvg: string;
  viewportW: number;
  sheetW: number;
  tileH: number;
  durationMs: number;
  direction?: 'down' | 'up';
  rotateDeg?: number;
  swayPx?: number;
  swayDurationMs?: number;
}

function ParallaxSheet({
  tileSvg,
  viewportW,
  sheetW,
  tileH,
  durationMs,
  direction = 'down',
  rotateDeg = 0,
  swayPx = 0,
  swayDurationMs = 4800,
}: ParallaxSheetProps) {
  const progress = useLinearCycle(durationMs);
  const sway = usePingPong(swayDurationMs, 0);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: direction === 'down' ? [-tileH, 0] : [0, -tileH],
  });
  const translateX = swayPx
    ? sway.interpolate({ inputRange: [0, 1], outputRange: [-swayPx, swayPx] })
    : 0;

  const transform: Record<string, unknown>[] = [];
  if (rotateDeg) transform.push({ rotate: `${rotateDeg}deg` });
  transform.push({ translateY });
  if (swayPx) transform.push({ translateX });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -40,
        left: -(sheetW - viewportW) / 2,
        width: sheetW,
        height: tileH * 2,
        transform: transform as never,
      }}
    >
      <View style={{ width: sheetW, height: tileH }}>
        <UniversalSvg xml={tileSvg} width={sheetW} height={tileH} />
      </View>
      <View style={{ width: sheetW, height: tileH }}>
        <UniversalSvg xml={tileSvg} width={sheetW} height={tileH} />
      </View>
    </Animated.View>
  );
}

/* ───────────── Procedural SVG Generators for Rich Particle & Atmospheric Sheets ───────────── */

function buildRainSheetSvg(
  width: number,
  height: number,
  count: number,
  seed: number,
  minLen: number,
  maxLen: number,
  strokeW: number,
  colorTop: string,
  colorBot: string,
): string {
  const gid = `rg${seed}`;
  let lines = '';
  for (let i = 0; i < count; i++) {
    const x = ((i * 67 + seed * 31 + (i % 5) * 19) % Math.max(100, width - 20)) + 10;
    const y = ((i * 113 + seed * 47 + (i % 7) * 29) % Math.max(120, height - maxLen)) + 4;
    const len = minLen + ((i * 17 + seed * 7) % Math.max(4, maxLen - minLen));
    const op = (0.48 + ((i * 13) % 5) * 0.12).toFixed(2);
    lines += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="url(#${gid})" stroke-width="${strokeW}" stroke-linecap="round" opacity="${op}" />`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="${gid}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${colorTop}" stop-opacity="0.05" />
        <stop offset="55%" stop-color="${colorBot}" stop-opacity="0.85" />
        <stop offset="100%" stop-color="${colorBot}" stop-opacity="1" />
      </linearGradient>
    </defs>
    ${lines}
  </svg>`;
}

function buildSnowSheetSvg(
  width: number,
  height: number,
  count: number,
  seed: number,
  minR: number,
  maxR: number,
  bokeh: boolean,
): string {
  const gid = `sg${seed}`;
  let shapes = '';
  for (let i = 0; i < count; i++) {
    const cx = ((i * 73 + seed * 41 + (i % 6) * 23) % Math.max(100, width - 24)) + 12;
    const cy = ((i * 97 + seed * 53 + (i % 5) * 31) % Math.max(120, height - 24)) + 12;
    const r = minR + (((i * 11 + seed * 3) % 10) / 10) * (maxR - minR);
    const op = (bokeh ? 0.32 + (i % 4) * 0.1 : 0.7 + (i % 3) * 0.1).toFixed(2);
    if (bokeh) {
      shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 1.5).toFixed(1)}" fill="url(#${gid})" opacity="${op}" />`;
    } else {
      shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#ffffff" opacity="${op}" />`;
      if (i % 4 === 0 && r >= 2.2) {
        const arm = (r * 1.65).toFixed(1);
        shapes += `<path d="M ${cx.toFixed(1)} ${(cy - Number(arm)).toFixed(1)} L ${cx.toFixed(1)} ${(cy + Number(arm)).toFixed(1)} M ${(cx - Number(arm)).toFixed(1)} ${cy.toFixed(1)} L ${(cx + Number(arm)).toFixed(1)} ${cy.toFixed(1)}" stroke="#e0f2fe" stroke-width="0.7" opacity="0.65" />`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="${gid}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9" />
        <stop offset="55%" stop-color="#e0f2fe" stop-opacity="0.38" />
        <stop offset="100%" stop-color="#bae6fd" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${shapes}
  </svg>`;
}

function buildSunMotesSheetSvg(width: number, height: number, count: number, seed: number): string {
  const gid = `mg${seed}`;
  let dots = '';
  for (let i = 0; i < count; i++) {
    const cx = width * 0.25 + ((i * 59 + seed * 37) % Math.max(80, Math.round(width * 0.7)));
    const cy = ((i * 89 + seed * 43) % Math.max(120, height - 30)) + 15;
    const r = 2 + (i % 4) * 1.3;
    const op = (0.35 + (i % 4) * 0.14).toFixed(2);
    dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 2.4).toFixed(1)}" fill="url(#${gid})" opacity="${op}" />`;
    dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.55).toFixed(1)}" fill="#fffbeb" opacity="${Math.min(1, Number(op) + 0.25).toFixed(2)}" />`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="${gid}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95" />
        <stop offset="45%" stop-color="#fbbf24" stop-opacity="0.35" />
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${dots}
  </svg>`;
}

function buildStarfieldSvg(width: number, height: number, count: number, seed: number, withSparkles: boolean): string {
  let stars = '';
  const skyH = Math.round(height * 0.68);
  for (let i = 0; i < count; i++) {
    const cx = ((i * 61 + seed * 37 + (i % 5) * 17) % Math.max(100, width - 16)) + 8;
    const cy = ((i * 47 + seed * 29 + (i % 7) * 13) % Math.max(100, skyH)) + 10;
    const isHero = withSparkles && i % 5 === 0;
    const r = isHero ? 1.9 : i % 2 === 0 ? 1.25 : 0.85;
    const color = i % 7 === 0 ? '#bae6fd' : i % 9 === 0 ? '#fde68a' : '#ffffff';
    const op = (isHero ? 0.96 : 0.65 + (i % 3) * 0.1).toFixed(2);
    if (isHero) {
      const arm = 6.5;
      stars += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="rgba(191,219,254,0.22)" />`;
      stars += `<path d="M ${cx.toFixed(1)} ${(cy - arm).toFixed(1)} L ${cx.toFixed(1)} ${(cy + arm).toFixed(1)} M ${(cx - arm).toFixed(1)} ${cy.toFixed(1)} L ${(cx + arm).toFixed(1)} ${cy.toFixed(1)}" stroke="${color}" stroke-width="0.85" stroke-linecap="round" opacity="0.78" />`;
    }
    stars += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${color}" opacity="${op}" />`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${skyH + 20}" viewBox="0 0 ${width} ${skyH + 20}">${stars}</svg>`;
}

const SUN_CORONA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
  <defs>
    <radialGradient id="sc1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.72" />
      <stop offset="28%" stop-color="#fde047" stop-opacity="0.44" />
      <stop offset="58%" stop-color="#f59e0b" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="160" cy="160" r="160" fill="url(#sc1)" />
</svg>`;

const SUN_BEAMS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 420">
  <defs>
    <linearGradient id="beam" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.34" />
      <stop offset="45%" stop-color="#fbbf24" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </linearGradient>
  </defs>
  <polygon points="390,10 130,395 215,415 410,35" fill="url(#beam)" />
  <polygon points="395,15 20,250 75,315 410,35" fill="url(#beam)" opacity="0.78" />
  <polygon points="400,20 275,415 355,415 415,40" fill="url(#beam)" opacity="0.65" />
</svg>`;

const AURORA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 320" preserveAspectRatio="none">
  <defs>
    <radialGradient id="au1" cx="35%" cy="42%" r="52%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28" />
      <stop offset="52%" stop-color="#6366f1" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#312e81" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="au2" cx="72%" cy="38%" r="48%">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.26" />
      <stop offset="55%" stop-color="#4f46e5" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#1e1b4b" stop-opacity="0" />
    </radialGradient>
  </defs>
  <ellipse cx="165" cy="135" rx="190" ry="110" fill="url(#au1)" />
  <ellipse cx="320" cy="125" rx="175" ry="102" fill="url(#au2)" />
</svg>`;

const LIGHTNING_BOLT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 340">
  <path d="M 122 0 L 94 78 L 126 88 L 76 184 L 106 192 L 58 295" fill="none" stroke="rgba(196,181,253,0.45)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 122 0 L 94 78 L 126 88 L 76 184 L 106 192 L 58 295" fill="none" stroke="#eef2ff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 94 78 L 62 126 L 76 134 L 46 176" fill="none" stroke="rgba(224,231,255,0.75)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 106 192 L 138 232 L 128 242 L 154 274" fill="none" stroke="rgba(224,231,255,0.68)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

function buildCloudBankSvg(primary: string, rim: string, opacityMain: number, opacityRim: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 200" preserveAspectRatio="none">
    <defs>
      <radialGradient id="cb1" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${primary}" stop-opacity="${opacityMain}" />
        <stop offset="56%" stop-color="${primary}" stop-opacity="${(opacityMain * 0.36).toFixed(2)}" />
        <stop offset="100%" stop-color="${primary}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="cb2" cx="50%" cy="42%" r="50%">
        <stop offset="0%" stop-color="${rim}" stop-opacity="${opacityRim}" />
        <stop offset="55%" stop-color="${rim}" stop-opacity="${(opacityRim * 0.3).toFixed(2)}" />
        <stop offset="100%" stop-color="${rim}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="145" cy="105" rx="145" ry="66" fill="url(#cb1)" />
    <ellipse cx="265" cy="82" rx="168" ry="74" fill="url(#cb2)" />
    <ellipse cx="385" cy="112" rx="138" ry="62" fill="url(#cb1)" />
  </svg>`;
}

/* ───────────── Thematic Atmospheric Effect Components ───────────── */

function DriftingCloudLayer({
  topPct,
  height,
  svg,
  durationMs,
  delayMs = 0,
  rangeX,
}: {
  topPct: number;
  height: number;
  svg: string;
  durationMs: number;
  delayMs?: number;
  rangeX: [number, number];
}) {
  const t = usePingPong(durationMs, delayMs);
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: rangeX });
  const translateY = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -7, 0] });
  const opacity = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.82, 1, 0.82] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: `${topPct}%`,
        left: '-18%',
        right: '-18%',
        height,
        opacity,
        transform: [{ translateX }, { translateY }],
      }}
    >
      <UniversalSvg xml={svg} width="100%" height="100%" resizeMode="stretch" />
    </Animated.View>
  );
}

function CloudDeck({ effectType }: { effectType: EffectType }) {
  const { primary, rim, mainOp, rimOp } = useMemo(() => {
    if (effectType === 'partly') return { primary: '#ffffff', rim: '#fef3c7', mainOp: 0.24, rimOp: 0.22 };
    if (effectType === 'cloudy') return { primary: '#e2e8f0', rim: '#cbd5e1', mainOp: 0.22, rimOp: 0.18 };
    if (effectType === 'cloudy-night' || effectType === 'partly-night') {
      return { primary: '#94a3b8', rim: '#a5b4fc', mainOp: 0.17, rimOp: 0.15 };
    }
    if (effectType === 'storm') return { primary: '#c4b5fd', rim: '#64748b', mainOp: 0.18, rimOp: 0.22 };
    return { primary: '#bae6fd', rim: '#94a3b8', mainOp: 0.18, rimOp: 0.16 };
  }, [effectType]);

  const topSvg = useMemo(() => buildCloudBankSvg(primary, rim, mainOp, rimOp), [primary, rim, mainOp, rimOp]);
  const midSvg = useMemo(
    () => buildCloudBankSvg(rim, primary, mainOp * 0.85, rimOp * 0.8),
    [primary, rim, mainOp, rimOp],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <DriftingCloudLayer topPct={2} height={190} svg={topSvg} durationMs={13_000} rangeX={[-34, 34]} />
      <DriftingCloudLayer topPct={19} height={175} svg={midSvg} durationMs={17_500} delayMs={600} rangeX={[38, -32]} />
      <DriftingCloudLayer topPct={40} height={160} svg={topSvg} durationMs={22_000} delayMs={1400} rangeX={[-26, 28]} />
    </View>
  );
}

function SunnyAtmosphere({ width, height, intense }: { width: number; height: number; intense: boolean }) {
  const pulseA = usePingPong(3400, 0);
  const pulseB = usePingPong(4700, 900);
  const beamPulse = usePingPong(5200, 300);

  const scaleA = pulseA.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.18] });
  const opacityA = pulseA.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.62 : 0.44, intense ? 0.98 : 0.72] });
  const scaleB = pulseB.interpolate({ inputRange: [0, 1], outputRange: [1.08, 0.92] });
  const opacityB = pulseB.interpolate({ inputRange: [0, 1], outputRange: [0.32, intense ? 0.72 : 0.52] });
  const beamRotate = beamPulse.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] });
  const beamOpacity = beamPulse.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.45 : 0.28, intense ? 0.88 : 0.56] });

  const tileH = Math.max(520, Math.round(height));
  const motesNear = useMemo(() => buildSunMotesSheetSvg(Math.max(360, width), tileH, intense ? 18 : 10, 1), [width, tileH, intense]);
  const motesFar = useMemo(() => buildSunMotesSheetSvg(Math.max(360, width), tileH, intense ? 14 : 8, 2), [width, tileH, intense]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Sweeping volumetric sunbeams */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -30,
          right: -30,
          width: Math.max(360, width * 1.05),
          height: Math.max(360, width * 1.05),
          opacity: beamOpacity,
          transform: [{ rotate: beamRotate }],
        }}
      >
        <UniversalSvg xml={SUN_BEAMS_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Primary pulsing solar corona */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -110,
          right: -110,
          width: 340,
          height: 340,
          opacity: opacityA,
          transform: [{ scale: scaleA }],
        }}
      >
        <UniversalSvg xml={SUN_CORONA_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Secondary warm halo breathing out of phase */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -20,
          right: -35,
          width: 240,
          height: 240,
          opacity: opacityB,
          transform: [{ scale: scaleB }],
        }}
      >
        <UniversalSvg xml={SUN_CORONA_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Floating luminous golden motes */}
      <ParallaxSheet
        tileSvg={motesNear}
        viewportW={width}
        sheetW={Math.max(390, width)}
        tileH={tileH}
        durationMs={12_000}
        direction="up"
        swayPx={14}
        swayDurationMs={4600}
      />
      <ParallaxSheet
        tileSvg={motesFar}
        viewportW={width}
        sheetW={Math.max(390, width)}
        tileH={tileH}
        durationMs={18_000}
        direction="up"
        swayPx={10}
        swayDurationMs={6200}
      />
    </View>
  );
}

function ShootingStar({
  topPct,
  leftPct,
  width,
  cycleMs,
  delayMs,
}: {
  topPct: number;
  leftPct: number;
  width: number;
  cycleMs: number;
  delayMs: number;
}) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    t.setValue(0);
    const streakMs = 900;
    const waitMs = Math.max(2500, cycleMs - streakMs);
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

  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-20, 175] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-12, 112] });
  const opacity = t.interpolate({ inputRange: [0, 0.14, 0.65, 1], outputRange: [0, 1, 0.72, 0] });
  const scaleX = t.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.2, 1, 0.35] });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: `${topPct}%`,
        left: `${leftPct}%`,
        width,
        height: 2.2,
        opacity,
        transform: [{ translateX }, { translateY }, { rotate: '32deg' }, { scaleX }],
      }}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(165,243,252,0.85)', '#ffffff']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ flex: 1, borderRadius: 2 }}
      />
    </Animated.View>
  );
}

function NightAtmosphere({ width, height, starry }: { width: number; height: number; starry: boolean }) {
  const twinkleA = usePingPong(2400, 0);
  const twinkleB = usePingPong(3300, 1100);
  const aurora = usePingPong(6800, 0);

  const opA = twinkleA.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1] });
  const opB = twinkleB.interpolate({ inputRange: [0, 1], outputRange: [1, 0.36] });
  const auroraX = aurora.interpolate({ inputRange: [0, 1], outputRange: [-24, 24] });
  const auroraOp = aurora.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.95] });

  const sheetW = Math.max(360, Math.round(width));
  const sheetH = Math.max(560, Math.round(height));
  const starsA = useMemo(() => buildStarfieldSvg(sheetW, sheetH, starry ? 30 : 18, 11, true), [sheetW, sheetH, starry]);
  const starsB = useMemo(() => buildStarfieldSvg(sheetW, sheetH, starry ? 28 : 16, 23, false), [sheetW, sheetH, starry]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Breathing cosmic aurora wash */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: '6%',
          left: '-12%',
          right: '-12%',
          height: 320,
          opacity: auroraOp,
          transform: [{ translateX: auroraX }],
        }}
      >
        <UniversalSvg xml={AURORA_SVG} width="100%" height="100%" resizeMode="stretch" />
      </Animated.View>

      {/* Two out-of-phase twinkling star layers */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: opA }]}>
        <UniversalSvg xml={starsA} width="100%" height={Math.round(sheetH * 0.68) + 20} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: opB }]}>
        <UniversalSvg xml={starsB} width="100%" height={Math.round(sheetH * 0.68) + 20} />
      </Animated.View>

      {/* Periodic shooting stars */}
      <ShootingStar topPct={12} leftPct={14} width={96} cycleMs={9500} delayMs={1800} />
      <ShootingStar topPct={28} leftPct={48} width={72} cycleMs={14_000} delayMs={6200} />
    </View>
  );
}

function StormLightning() {
  const [flash] = useState(() => new Animated.Value(0));
  const [bolt] = useState(() => new Animated.Value(0));

  useEffect(() => {
    flash.setValue(0);
    bolt.setValue(0);
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(3400),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.34, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(bolt, { toValue: 0.95, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.06, duration: 90, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(bolt, { toValue: 0.18, duration: 90, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.52, duration: 80, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(bolt, { toValue: 1, duration: 80, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(bolt, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(2400),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [flash, bolt]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: '#e0e7ff', opacity: flash },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          right: '14%',
          width: 170,
          height: 270,
          opacity: bolt,
        }}
      >
        <UniversalSvg xml={LIGHTNING_BOLT_SVG} width="100%" height="100%" />
      </Animated.View>
    </View>
  );
}

function RainAtmosphere({ width, height, storm }: { width: number; height: number; storm: boolean }) {
  const sheetW = Math.max(460, Math.round(width + 130));
  const tileH = Math.max(540, Math.round(height));
  const tilt = storm ? 14 : 10;

  const farSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 26 : 22, 1, 14, 24, 1.0, '#93c5fd', '#bfdbfe'),
    [sheetW, tileH, storm],
  );
  const midSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 24 : 20, 2, 22, 36, 1.4, '#60a5fa', '#bae6fd'),
    [sheetW, tileH, storm],
  );
  const nearSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 18 : 14, 3, 32, 52, 2.0, '#67e8f9', '#ecfeff'),
    [sheetW, tileH, storm],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 920 : 1150} rotateDeg={tilt} />
      <ParallaxSheet tileSvg={midSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 650 : 790} rotateDeg={tilt} />
      <ParallaxSheet tileSvg={nearSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 450 : 560} rotateDeg={tilt} />
      {storm ? <StormLightning /> : null}
    </View>
  );
}

function DrizzleAtmosphere({ width, height }: { width: number; height: number }) {
  const sheetW = Math.max(440, Math.round(width + 90));
  const tileH = Math.max(540, Math.round(height));

  const farSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, 24, 5, 9, 16, 1.0, '#67e8f9', '#cffafe'),
    [sheetW, tileH],
  );
  const nearSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, 20, 6, 12, 22, 1.35, '#a5f3fc', '#ecfeff'),
    [sheetW, tileH],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={2000} rotateDeg={6} />
      <ParallaxSheet tileSvg={nearSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={1350} rotateDeg={6} />
    </View>
  );
}

function SnowAtmosphere({ width, height }: { width: number; height: number }) {
  const sheetW = Math.max(440, Math.round(width + 90));
  const tileH = Math.max(540, Math.round(height));

  const farSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 24, 1, 1.4, 2.5, false), [sheetW, tileH]);
  const midSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 20, 2, 2.4, 4.0, false), [sheetW, tileH]);
  const bokehSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 14, 3, 4.5, 8.2, true), [sheetW, tileH]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={9600} swayPx={12} swayDurationMs={5400} />
      <ParallaxSheet tileSvg={midSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={6600} swayPx={20} swayDurationMs={4200} />
      <ParallaxSheet tileSvg={bokehSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={4800} swayPx={28} swayDurationMs={3600} />
    </View>
  );
}

function FogBand({
  topPct,
  height,
  durationMs,
  delayMs,
  reverse,
  peakOpacity,
}: {
  topPct: number;
  height: number;
  durationMs: number;
  delayMs: number;
  reverse?: boolean;
  peakOpacity: number;
}) {
  const t = usePingPong(durationMs, delayMs);
  const translateX = t.interpolate({
    inputRange: [0, 1],
    outputRange: reverse ? [36, -36] : [-36, 36],
  });
  const opacity = t.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [peakOpacity * 0.55, peakOpacity, peakOpacity * 0.55],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: '-14%',
        right: '-14%',
        top: `${topPct}%`,
        height,
        opacity,
        transform: [{ translateX }],
      }}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(241,245,249,0.22)', 'rgba(226,232,240,0.14)', 'rgba(255,255,255,0)']}
        locations={[0, 0.35, 0.68, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ flex: 1 }}
      />
    </Animated.View>
  );
}

function FogAtmosphere() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <FogBand topPct={8} height={150} durationMs={7200} delayMs={0} peakOpacity={0.9} />
      <FogBand topPct={28} height={190} durationMs={9800} delayMs={700} reverse peakOpacity={0.95} />
      <FogBand topPct={52} height={180} durationMs={12_000} delayMs={1500} peakOpacity={0.85} />
      <FogBand topPct={72} height={170} durationMs={8600} delayMs={400} reverse peakOpacity={0.78} />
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
      {effectType === 'sunny' ? <SunnyAtmosphere width={width} height={height} intense /> : null}
      {effectType === 'partly' ? <SunnyAtmosphere width={width} height={height} intense={false} /> : null}
      {effectType === 'starry' || effectType === 'partly-night' ? (
        <NightAtmosphere width={width} height={height} starry={effectType === 'starry'} />
      ) : null}
      {CLOUD_EFFECTS.includes(effectType) ? <CloudDeck effectType={effectType} /> : null}
      {effectType === 'rain' ? <RainAtmosphere width={width} height={height} storm={false} /> : null}
      {effectType === 'storm' ? <RainAtmosphere width={width} height={height} storm /> : null}
      {effectType === 'drizzle' ? <DrizzleAtmosphere width={width} height={height} /> : null}
      {effectType === 'snow' ? <SnowAtmosphere width={width} height={height} /> : null}
      {effectType === 'fog' ? <FogAtmosphere /> : null}
    </View>
  );
});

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

export function WeatherBackground({ weatherCode, isDay, paused = false, children }: WeatherBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const kind = getWeatherKind(weatherCode, isDay);
  const effectType = getEffectType(weatherCode, isDay);
  const bgSvg = useMemo(() => buildBackgroundSvg(kind), [kind]);
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) setReducedMotion(enabled);
      })
      .catch(() => undefined);
    const motionSub = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      setReducedMotion(enabled);
    });
    const appSub = AppState.addEventListener('change', next => {
      setAppActive(next === 'active');
    });
    let webMedia: MediaQueryList | null = null;
    const onWebMotion = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      webMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
      webMedia.addEventListener?.('change', onWebMotion);
    }
    return () => {
      mounted = false;
      motionSub.remove();
      appSub.remove();
      webMedia?.removeEventListener?.('change', onWebMotion);
    };
  }, []);

  const shouldAnimate = !paused && !reducedMotion && appActive;

  // Keep the base SVG layer stable while the weather kind stays the same.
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

      {/* Vivid grouped parallax effects (paused under overlays, backgrounded app, or Reduce Motion) */}
      {shouldAnimate ? (
        <BackgroundEffects effectType={effectType} width={Math.max(320, width)} height={Math.max(640, height)} />
      ) : CLOUD_EFFECTS.includes(effectType) ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <UniversalSvg xml={STATIC_CLOUD_SVG} width="100%" height="100%" resizeMode="stretch" />
        </View>
      ) : null}

      {/* Atmospheric vignette keeping the status bar and dock legible while colors radiate */}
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
