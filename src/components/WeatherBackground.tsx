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

/* ───────────── Animation Primitives (native-driver only, zero idle loops) ───────────── */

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

/* ───────────── Seamless Vertical & Horizontal Parallax Sheets ───────────── */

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
  const sway = usePingPong(swayDurationMs, 0, swayPx > 0);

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
      renderToHardwareTextureAndroid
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

/** Seamless horizontal wind-drift sheet (continuous motion instead of back-and-forth bounce). */
function HorizontalParallaxSheet({
  tileSvg,
  topPct,
  tileW,
  height,
  durationMs,
  reverse = false,
  opacity = 1,
}: {
  tileSvg: string;
  topPct: number;
  tileW: number;
  height: number;
  durationMs: number;
  reverse?: boolean;
  opacity?: number;
}) {
  const progress = useLinearCycle(durationMs);
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: reverse ? [-tileW, 0] : [0, -tileW],
  });

  return (
    <Animated.View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      style={{
        position: 'absolute',
        top: `${topPct}%`,
        left: 0,
        width: tileW * 2,
        height,
        flexDirection: 'row',
        opacity,
        transform: [{ translateX }],
      }}
    >
      <View style={{ width: tileW, height }}>
        <UniversalSvg xml={tileSvg} width={tileW} height={height} resizeMode="stretch" />
      </View>
      <View style={{ width: tileW, height }}>
        <UniversalSvg xml={tileSvg} width={tileW} height={height} resizeMode="stretch" />
      </View>
    </Animated.View>
  );
}

/* ───────────── Procedural Realistic Atmospheric SVG Generators ───────────── */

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
  withDropletTips: boolean,
): string {
  const gid = `rg${seed}`;
  let shapes = '';
  for (let i = 0; i < count; i++) {
    const x = ((i * 71 + seed * 37 + (i % 5) * 19) % Math.max(100, width - 20)) + 10;
    const y = ((i * 117 + seed * 53 + (i % 7) * 29) % Math.max(120, height - maxLen - 6)) + 4;
    const len = minLen + ((i * 19 + seed * 11) % Math.max(4, maxLen - minLen));
    const op = (0.42 + ((i * 13 + seed) % 5) * 0.13).toFixed(2);
    const w = (strokeW * (0.85 + (i % 3) * 0.15)).toFixed(2);
    shapes += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="url(#${gid})" stroke-width="${w}" stroke-linecap="round" opacity="${op}" />`;
    if (withDropletTips && i % 2 === 0) {
      shapes += `<ellipse cx="${x.toFixed(1)}" cy="${(y + len).toFixed(1)}" rx="${(strokeW * 0.72).toFixed(2)}" ry="${(strokeW * 1.15).toFixed(2)}" fill="${colorBot}" opacity="${Math.min(1, Number(op) + 0.15).toFixed(2)}" />`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="${gid}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${colorTop}" stop-opacity="0" />
        <stop offset="48%" stop-color="${colorTop}" stop-opacity="0.55" />
        <stop offset="88%" stop-color="${colorBot}" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="1" />
      </linearGradient>
    </defs>
    ${shapes}
  </svg>`;
}

function buildSnowSheetSvg(
  width: number,
  height: number,
  count: number,
  seed: number,
  minR: number,
  maxR: number,
  mode: 'powder' | 'crystal' | 'bokeh',
): string {
  const gid = `sg${seed}`;
  let shapes = '';
  for (let i = 0; i < count; i++) {
    const cx = ((i * 73 + seed * 41 + (i % 6) * 23) % Math.max(100, width - 24)) + 12;
    const cy = ((i * 97 + seed * 53 + (i % 5) * 31) % Math.max(120, height - 24)) + 12;
    const r = minR + (((i * 11 + seed * 3) % 10) / 10) * (maxR - minR);
    if (mode === 'bokeh') {
      const op = (0.28 + (i % 4) * 0.1).toFixed(2);
      shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 1.65).toFixed(1)}" fill="url(#${gid})" opacity="${op}" />`;
    } else if (mode === 'crystal') {
      const op = (0.68 + (i % 3) * 0.1).toFixed(2);
      shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.85).toFixed(1)}" fill="#ffffff" opacity="${op}" />`;
      const arm = r * 1.75;
      const dx = arm * 0.866;
      const dy = arm * 0.5;
      shapes += `<path d="M ${cx.toFixed(1)} ${(cy - arm).toFixed(1)} L ${cx.toFixed(1)} ${(cy + arm).toFixed(1)} M ${(cx - dx).toFixed(1)} ${(cy - dy).toFixed(1)} L ${(cx + dx).toFixed(1)} ${(cy + dy).toFixed(1)} M ${(cx - dx).toFixed(1)} ${(cy + dy).toFixed(1)} L ${(cx + dx).toFixed(1)} ${(cy - dy).toFixed(1)}" stroke="#e0f2fe" stroke-width="0.8" stroke-linecap="round" opacity="${op}" />`;
    } else {
      const op = (0.55 + (i % 4) * 0.11).toFixed(2);
      shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#f0f9ff" opacity="${op}" />`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="${gid}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92" />
        <stop offset="50%" stop-color="#e0f2fe" stop-opacity="0.42" />
        <stop offset="100%" stop-color="#bae6fd" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${shapes}
  </svg>`;
}

/** Realistic multi-lobe volumetric cumulus cloud tile that wraps seamlessly horizontally. */
function buildVolumetricCloudTileSvg(
  litColor: string,
  midColor: string,
  shadowColor: string,
  peakOp: number,
  seed: number,
): string {
  const uid = `vc${seed}`;
  // Wrap-safe puffs placed so edges at x=0 and x=640 match seamlessly
  const puffs: [number, number, number, number, 'lit' | 'mid' | 'sh'][] =
    seed % 2 === 0
      ? [
          [75, 118, 92, 46, 'sh'],
          [145, 92, 98, 54, 'mid'],
          [190, 74, 72, 46, 'lit'],
          [258, 108, 106, 48, 'sh'],
          [340, 126, 86, 42, 'mid'],
          [442, 96, 114, 56, 'mid'],
          [488, 76, 80, 46, 'lit'],
          [556, 114, 96, 46, 'sh'],
          [640, 118, 92, 46, 'sh'],
          [0, 118, 92, 46, 'sh'],
        ]
      : [
          [110, 110, 108, 50, 'mid'],
          [156, 86, 76, 44, 'lit'],
          [225, 124, 96, 44, 'sh'],
          [356, 98, 118, 54, 'mid'],
          [402, 76, 82, 46, 'lit'],
          [476, 118, 102, 48, 'sh'],
          [590, 106, 96, 46, 'mid'],
          [640, 106, 78, 42, 'sh'],
          [0, 106, 78, 42, 'sh'],
        ];

  const ellipses = puffs
    .map(
      ([cx, cy, rx, ry, g]) =>
        `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${uid}_${g})" />`,
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" preserveAspectRatio="none">
    <defs>
      <radialGradient id="${uid}_lit" cx="50%" cy="34%" r="55%">
        <stop offset="0%" stop-color="${litColor}" stop-opacity="${(peakOp * 1.15).toFixed(2)}" />
        <stop offset="52%" stop-color="${litColor}" stop-opacity="${(peakOp * 0.48).toFixed(2)}" />
        <stop offset="100%" stop-color="${litColor}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="${uid}_mid" cx="50%" cy="46%" r="54%">
        <stop offset="0%" stop-color="${midColor}" stop-opacity="${peakOp.toFixed(2)}" />
        <stop offset="56%" stop-color="${midColor}" stop-opacity="${(peakOp * 0.36).toFixed(2)}" />
        <stop offset="100%" stop-color="${midColor}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="${uid}_sh" cx="50%" cy="62%" r="54%">
        <stop offset="0%" stop-color="${shadowColor}" stop-opacity="${(peakOp * 0.92).toFixed(2)}" />
        <stop offset="58%" stop-color="${shadowColor}" stop-opacity="${(peakOp * 0.30).toFixed(2)}" />
        <stop offset="100%" stop-color="${shadowColor}" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${ellipses}
  </svg>`;
}

function buildFogBankTileSvg(opacity: number, seed: number): string {
  const uid = `fg${seed}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 180" preserveAspectRatio="none">
    <defs>
      <radialGradient id="${uid}a" cx="50%" cy="55%" r="52%">
        <stop offset="0%" stop-color="#f1f5f9" stop-opacity="${opacity.toFixed(2)}" />
        <stop offset="54%" stop-color="#cbd5e1" stop-opacity="${(opacity * 0.42).toFixed(2)}" />
        <stop offset="100%" stop-color="#cbd5e1" stop-opacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="0" cy="96" rx="150" ry="62" fill="url(#${uid}a)" />
    <ellipse cx="180" cy="84" rx="195" ry="70" fill="url(#${uid}a)" />
    <ellipse cx="420" cy="102" rx="210" ry="68" fill="url(#${uid}a)" />
    <ellipse cx="640" cy="96" rx="150" ry="62" fill="url(#${uid}a)" />
  </svg>`;
}

function buildSunMotesSheetSvg(width: number, height: number, count: number, seed: number): string {
  const gid = `mg${seed}`;
  let dots = '';
  for (let i = 0; i < count; i++) {
    const cx = width * 0.2 + ((i * 59 + seed * 37) % Math.max(80, Math.round(width * 0.76)));
    const cy = ((i * 89 + seed * 43) % Math.max(120, height - 30)) + 15;
    const r = 1.6 + (i % 4) * 1.15;
    const op = (0.3 + (i % 4) * 0.14).toFixed(2);
    dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 2.5).toFixed(1)}" fill="url(#${gid})" opacity="${op}" />`;
    dots += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.5).toFixed(1)}" fill="#fffbeb" opacity="${Math.min(1, Number(op) + 0.28).toFixed(2)}" />`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="${gid}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95" />
        <stop offset="45%" stop-color="#fbbf24" stop-opacity="0.34" />
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
      </radialGradient>
    </defs>
    ${dots}
  </svg>`;
}

function buildStarfieldSvg(width: number, height: number, count: number, seed: number, withSparkles: boolean): string {
  let stars = '';
  const skyH = Math.round(height * 0.7);
  for (let i = 0; i < count; i++) {
    const cx = ((i * 61 + seed * 37 + (i % 5) * 17) % Math.max(100, width - 16)) + 8;
    const cy = ((i * 47 + seed * 29 + (i % 7) * 13) % Math.max(100, skyH)) + 10;
    const isHero = withSparkles && i % 5 === 0;
    const r = isHero ? 1.85 : i % 2 === 0 ? 1.2 : 0.75;
    const color = i % 7 === 0 ? '#bae6fd' : i % 9 === 0 ? '#fde68a' : i % 11 === 0 ? '#ddd6fe' : '#ffffff';
    const op = (isHero ? 0.96 : 0.58 + (i % 4) * 0.1).toFixed(2);
    if (isHero) {
      const arm = 7.2;
      stars += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.8" fill="rgba(191,219,254,0.22)" />`;
      stars += `<path d="M ${cx.toFixed(1)} ${(cy - arm).toFixed(1)} L ${cx.toFixed(1)} ${(cy + arm).toFixed(1)} M ${(cx - arm).toFixed(1)} ${cy.toFixed(1)} L ${(cx + arm).toFixed(1)} ${cy.toFixed(1)}" stroke="${color}" stroke-width="0.8" stroke-linecap="round" opacity="0.8" />`;
    }
    stars += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${color}" opacity="${op}" />`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${skyH + 20}" viewBox="0 0 ${width} ${skyH + 20}">${stars}</svg>`;
}

const SUN_CORONA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360">
  <defs>
    <radialGradient id="sc1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.88" />
      <stop offset="16%" stop-color="#fef9c3" stop-opacity="0.68" />
      <stop offset="36%" stop-color="#fde047" stop-opacity="0.34" />
      <stop offset="65%" stop-color="#f59e0b" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="180" cy="180" r="180" fill="url(#sc1)" />
</svg>`;

const SUN_BEAMS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 460">
  <defs>
    <linearGradient id="beam" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.32" />
      <stop offset="38%" stop-color="#fde047" stop-opacity="0.14" />
      <stop offset="76%" stop-color="#f59e0b" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
    </linearGradient>
  </defs>
  <polygon points="435,8 125,440 218,455 452,32" fill="url(#beam)" />
  <polygon points="440,14 14,270 72,336 452,32" fill="url(#beam)" opacity="0.82" />
  <polygon points="444,18 296,455 376,455 456,38" fill="url(#beam)" opacity="0.66" />
  <polygon points="438,10 68,148 106,196 450,26" fill="url(#beam)" opacity="0.54" />
</svg>`;

const LENS_FLARE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360">
  <defs>
    <radialGradient id="lf1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.22" />
      <stop offset="68%" stop-color="#fbbf24" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#fbbf24" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="lf2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.16" />
      <stop offset="75%" stop-color="#38bdf8" stop-opacity="0.05" />
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="240" cy="118" r="34" fill="url(#lf1)" />
  <circle cx="176" cy="186" r="18" fill="url(#lf2)" />
  <circle cx="116" cy="248" r="46" fill="url(#lf1)" opacity="0.7" />
</svg>`;

const MOON_HALO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220">
  <defs>
    <radialGradient id="mh1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#e0e7ff" stop-opacity="0.46" />
      <stop offset="28%" stop-color="#a5b4fc" stop-opacity="0.22" />
      <stop offset="62%" stop-color="#6366f1" stop-opacity="0.07" />
      <stop offset="100%" stop-color="#312e81" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="110" cy="110" r="108" fill="url(#mh1)" />
  <circle cx="110" cy="110" r="19" fill="#eef2ff" opacity="0.82" />
  <circle cx="118" cy="105" r="17" fill="#1b2363" opacity="0.86" />
</svg>`;

const MILKY_WAY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 360" preserveAspectRatio="none">
  <defs>
    <radialGradient id="au1" cx="35%" cy="42%" r="54%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22" />
      <stop offset="52%" stop-color="#6366f1" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#312e81" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="au2" cx="72%" cy="38%" r="50%">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.22" />
      <stop offset="55%" stop-color="#4f46e5" stop-opacity="0.10" />
      <stop offset="100%" stop-color="#1e1b4b" stop-opacity="0" />
    </radialGradient>
  </defs>
  <ellipse cx="165" cy="145" rx="200" ry="105" transform="rotate(-14 165 145)" fill="url(#au1)" />
  <ellipse cx="315" cy="128" rx="185" ry="96" transform="rotate(-14 315 128)" fill="url(#au2)" />
</svg>`;

const LIGHTNING_BOLT_A_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 340">
  <path d="M 122 0 L 94 78 L 126 88 L 76 184 L 106 192 L 58 295" fill="none" stroke="rgba(196,181,253,0.48)" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 122 0 L 94 78 L 126 88 L 76 184 L 106 192 L 58 295" fill="none" stroke="#f5f3ff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 94 78 L 62 126 L 76 134 L 46 176" fill="none" stroke="rgba(224,231,255,0.78)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 106 192 L 138 232 L 128 242 L 154 274" fill="none" stroke="rgba(224,231,255,0.68)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

const LIGHTNING_BOLT_B_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 320">
  <path d="M 86 0 L 114 72 L 90 86 L 136 168 L 108 178 L 146 270" fill="none" stroke="rgba(165,180,252,0.44)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 86 0 L 114 72 L 90 86 L 136 168 L 108 178 L 146 270" fill="none" stroke="#eef2ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 114 72 L 148 118 L 134 128 L 166 162" fill="none" stroke="rgba(224,231,255,0.74)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

const SHEET_LIGHTNING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 220" preserveAspectRatio="none">
  <defs>
    <radialGradient id="sl1" cx="56%" cy="32%" r="54%">
      <stop offset="0%" stop-color="#ede9fe" stop-opacity="0.72" />
      <stop offset="42%" stop-color="#a78bfa" stop-opacity="0.32" />
      <stop offset="100%" stop-color="#4c1d95" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="420" height="220" fill="url(#sl1)" />
</svg>`;

/* ───────────── Thematic Realistic Atmospheric Components ───────────── */

function CloudDeck({ effectType, width }: { effectType: EffectType; width: number }) {
  const palette = useMemo(() => {
    if (effectType === 'partly') {
      return { lit: '#fffbeb', mid: '#f1f5f9', sh: '#94a3b8', op: 0.28, speed: 1 };
    }
    if (effectType === 'cloudy') {
      return { lit: '#f1f5f9', mid: '#cbd5e1', sh: '#475569', op: 0.26, speed: 0.95 };
    }
    if (effectType === 'cloudy-night' || effectType === 'partly-night') {
      return { lit: '#cbd5e1', mid: '#64748b', sh: '#1e293b', op: 0.22, speed: 0.8 };
    }
    if (effectType === 'storm') {
      return { lit: '#a5b4fc', mid: '#475569', sh: '#0f172a', op: 0.34, speed: 1.45 };
    }
    if (effectType === 'rain' || effectType === 'drizzle') {
      return { lit: '#bae6fd', mid: '#475569', sh: '#1e293b', op: 0.28, speed: 1.25 };
    }
    return { lit: '#e2e8f0', mid: '#94a3b8', sh: '#475569', op: 0.22, speed: 0.85 };
  }, [effectType]);

  const tileW = Math.max(540, Math.round(width * 1.55));
  const farSvg = useMemo(
    () => buildVolumetricCloudTileSvg(palette.lit, palette.mid, palette.sh, palette.op * 0.78, 1),
    [palette],
  );
  const midSvg = useMemo(
    () => buildVolumetricCloudTileSvg(palette.lit, palette.mid, palette.sh, palette.op, 2),
    [palette],
  );
  const lowSvg = useMemo(
    () => buildVolumetricCloudTileSvg(palette.mid, palette.sh, palette.sh, palette.op * 0.86, 3),
    [palette],
  );

  const s = palette.speed;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <HorizontalParallaxSheet tileSvg={farSvg} topPct={-2} tileW={tileW} height={195} durationMs={Math.round(44_000 / s)} />
      <HorizontalParallaxSheet tileSvg={midSvg} topPct={12} tileW={tileW} height={185} durationMs={Math.round(31_000 / s)} />
      <HorizontalParallaxSheet tileSvg={lowSvg} topPct={30} tileW={tileW} height={165} durationMs={Math.round(23_000 / s)} />
    </View>
  );
}

function SunnyAtmosphere({ width, height, intense }: { width: number; height: number; intense: boolean }) {
  const pulseA = usePingPong(3800, 0);
  const pulseB = usePingPong(5400, 900);
  const beamPulse = usePingPong(6200, 300);

  const scaleA = pulseA.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.15] });
  const opacityA = pulseA.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.68 : 0.46, intense ? 1 : 0.74] });
  const scaleB = pulseB.interpolate({ inputRange: [0, 1], outputRange: [1.08, 0.92] });
  const opacityB = pulseB.interpolate({ inputRange: [0, 1], outputRange: [0.34, intense ? 0.76 : 0.54] });
  const beamRotate = beamPulse.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] });
  const beamOpacity = beamPulse.interpolate({ inputRange: [0, 1], outputRange: [intense ? 0.48 : 0.28, intense ? 0.9 : 0.58] });
  const flareShift = beamPulse.interpolate({ inputRange: [0, 1], outputRange: [-10, 12] });

  const tileH = Math.max(520, Math.round(height));
  const motesNear = useMemo(() => buildSunMotesSheetSvg(Math.max(360, width), tileH, intense ? 16 : 9, 1), [width, tileH, intense]);
  const motesFar = useMemo(() => buildSunMotesSheetSvg(Math.max(360, width), tileH, intense ? 12 : 7, 2), [width, tileH, intense]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Crepuscular volumetric sunbeams */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: -32,
          right: -32,
          width: Math.max(380, width * 1.12),
          height: Math.max(380, width * 1.12),
          opacity: beamOpacity,
          transform: [{ rotate: beamRotate }],
        }}
      >
        <UniversalSvg xml={SUN_BEAMS_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Subtle optical lens flare rings */}
      {intense ? (
        <Animated.View
          pointerEvents="none"
          renderToHardwareTextureAndroid
          style={{
            position: 'absolute',
            top: 20,
            right: 10,
            width: Math.min(340, width),
            height: Math.min(340, width),
            opacity: opacityB,
            transform: [{ translateX: flareShift }, { translateY: flareShift }],
          }}
        >
          <UniversalSvg xml={LENS_FLARE_SVG} width="100%" height="100%" />
        </Animated.View>
      ) : null}

      {/* Primary pulsing solar corona */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: -125,
          right: -125,
          width: 370,
          height: 370,
          opacity: opacityA,
          transform: [{ scale: scaleA }],
        }}
      >
        <UniversalSvg xml={SUN_CORONA_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Secondary warm Mie halo */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: -28,
          right: -42,
          width: 250,
          height: 250,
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
        durationMs={13_500}
        direction="up"
        swayPx={14}
        swayDurationMs={4800}
      />
      <ParallaxSheet
        tileSvg={motesFar}
        viewportW={width}
        sheetW={Math.max(390, width)}
        tileH={tileH}
        durationMs={19_500}
        direction="up"
        swayPx={10}
        swayDurationMs={6400}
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
        height: 2.2,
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

function NightAtmosphere({ width, height, starry }: { width: number; height: number; starry: boolean }) {
  const twinkleA = usePingPong(2400, 0);
  const twinkleB = usePingPong(3400, 1100);
  const aurora = usePingPong(7200, 0);

  const opA = twinkleA.interpolate({ inputRange: [0, 1], outputRange: [0.38, 1] });
  const opB = twinkleB.interpolate({ inputRange: [0, 1], outputRange: [1, 0.34] });
  const auroraX = aurora.interpolate({ inputRange: [0, 1], outputRange: [-22, 22] });
  const auroraOp = aurora.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.92] });
  const moonScale = aurora.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.05] });

  const sheetW = Math.max(360, Math.round(width));
  const sheetH = Math.max(560, Math.round(height));
  const starsA = useMemo(() => buildStarfieldSvg(sheetW, sheetH, starry ? 34 : 20, 11, true), [sheetW, sheetH, starry]);
  const starsB = useMemo(() => buildStarfieldSvg(sheetW, sheetH, starry ? 30 : 18, 23, false), [sheetW, sheetH, starry]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Subtle Milky Way / night sky nebula glow */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: '4%',
          left: '-12%',
          right: '-12%',
          height: 350,
          opacity: auroraOp,
          transform: [{ translateX: auroraX }],
        }}
      >
        <UniversalSvg xml={MILKY_WAY_SVG} width="100%" height="100%" resizeMode="stretch" />
      </Animated.View>

      {/* Soft glowing crescent moon & atmospheric lunar halo */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: -16,
          right: -12,
          width: 210,
          height: 210,
          opacity: starry ? 0.92 : 0.58,
          transform: [{ scale: moonScale }],
        }}
      >
        <UniversalSvg xml={MOON_HALO_SVG} width="100%" height="100%" />
      </Animated.View>

      {/* Two out-of-phase twinkling star layers */}
      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { opacity: opA }]}>
        <UniversalSvg xml={starsA} width="100%" height={Math.round(sheetH * 0.7) + 20} />
      </Animated.View>
      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { opacity: opB }]}>
        <UniversalSvg xml={starsB} width="100%" height={Math.round(sheetH * 0.7) + 20} />
      </Animated.View>

      {/* Periodic meteors / shooting stars */}
      <ShootingStar topPct={11} leftPct={12} width={96} cycleMs={9800} delayMs={1600} />
      <ShootingStar topPct={27} leftPct={44} width={74} cycleMs={14_500} delayMs={6400} />
    </View>
  );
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
        Animated.delay(2800),
        // Distant cloud-to-cloud sheet rumble
        Animated.timing(sheet, { toValue: 0.75, duration: 90, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(sheet, { toValue: 0.12, duration: 140, useNativeDriver: USE_NATIVE_DRIVER }),
        // Primary double-flicker strike (right bolt)
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.3, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 1, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0.96, duration: 65, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.05, duration: 85, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0.2, duration: 85, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.48, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 1, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0, duration: 460, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltA, { toValue: 0, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(3600),
        // Secondary strike (left-center bolt)
        Animated.parallel([
          Animated.timing(flash, { toValue: 0.38, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0.88, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltB, { toValue: 0.95, duration: 70, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.parallel([
          Animated.timing(flash, { toValue: 0, duration: 360, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sheet, { toValue: 0, duration: 390, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(boltB, { toValue: 0, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(1800),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [flash, sheet, boltA, boltB]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Cloud underside sheet illumination */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 230,
          opacity: sheet,
        }}
      >
        <UniversalSvg xml={SHEET_LIGHTNING_SVG} width="100%" height="100%" resizeMode="stretch" />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: '#e0e7ff', opacity: flash }]}
      />
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{ position: 'absolute', top: 0, right: '12%', width: 175, height: 275, opacity: boltA }}
      >
        <UniversalSvg xml={LIGHTNING_BOLT_A_SVG} width="100%" height="100%" />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        style={{ position: 'absolute', top: 0, left: '10%', width: 165, height: 255, opacity: boltB }}
      >
        <UniversalSvg xml={LIGHTNING_BOLT_B_SVG} width="100%" height="100%" />
      </Animated.View>
    </View>
  );
}

function RainAtmosphere({ width, height, storm }: { width: number; height: number; storm: boolean }) {
  const sheetW = Math.max(460, Math.round(width + 140));
  const tileH = Math.max(540, Math.round(height));
  const tilt = storm ? 14 : 10;

  const farSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 30 : 24, 1, 14, 24, 0.95, '#93c5fd', '#bfdbfe', false),
    [sheetW, tileH, storm],
  );
  const midSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 26 : 22, 2, 22, 38, 1.35, '#60a5fa', '#bae6fd', true),
    [sheetW, tileH, storm],
  );
  const nearSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, storm ? 20 : 16, 3, 34, 56, 1.9, '#67e8f9', '#ecfeff', true),
    [sheetW, tileH, storm],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 920 : 1180} rotateDeg={tilt} />
      <ParallaxSheet tileSvg={midSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 640 : 790} rotateDeg={tilt} />
      <ParallaxSheet tileSvg={nearSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={storm ? 440 : 560} rotateDeg={tilt} />
      {/* Atmospheric rain mist near lower viewport */}
      <LinearGradient
        colors={['rgba(186,230,253,0)', 'rgba(186,230,253,0.06)', 'rgba(14,116,144,0.14)']}
        locations={[0, 0.65, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.round(height * 0.34) }}
        pointerEvents="none"
      />
      {storm ? <StormLightning /> : null}
    </View>
  );
}

function DrizzleAtmosphere({ width, height }: { width: number; height: number }) {
  const sheetW = Math.max(440, Math.round(width + 90));
  const tileH = Math.max(540, Math.round(height));

  const farSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, 26, 5, 9, 16, 0.9, '#67e8f9', '#cffafe', false),
    [sheetW, tileH],
  );
  const nearSvg = useMemo(
    () => buildRainSheetSvg(sheetW, tileH, 20, 6, 13, 24, 1.3, '#a5f3fc', '#ecfeff', true),
    [sheetW, tileH],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={2050} rotateDeg={6} />
      <ParallaxSheet tileSvg={nearSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={1350} rotateDeg={6} />
    </View>
  );
}

function SnowAtmosphere({ width, height }: { width: number; height: number }) {
  const sheetW = Math.max(440, Math.round(width + 90));
  const tileH = Math.max(540, Math.round(height));

  const farSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 28, 1, 1.2, 2.2, 'powder'), [sheetW, tileH]);
  const midSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 18, 2, 2.2, 3.6, 'crystal'), [sheetW, tileH]);
  const bokehSvg = useMemo(() => buildSnowSheetSvg(sheetW, tileH, 14, 3, 4.6, 8.4, 'bokeh'), [sheetW, tileH]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ParallaxSheet tileSvg={farSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={9800} swayPx={12} swayDurationMs={5400} />
      <ParallaxSheet tileSvg={midSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={6600} swayPx={20} swayDurationMs={4200} />
      <ParallaxSheet tileSvg={bokehSvg} viewportW={width} sheetW={sheetW} tileH={tileH} durationMs={4800} swayPx={28} swayDurationMs={3600} />
    </View>
  );
}

function FogAtmosphere({ width }: { width: number }) {
  const tileW = Math.max(560, Math.round(width * 1.6));
  const topSvg = useMemo(() => buildFogBankTileSvg(0.24, 1), []);
  const midSvg = useMemo(() => buildFogBankTileSvg(0.28, 2), []);
  const lowSvg = useMemo(() => buildFogBankTileSvg(0.22, 3), []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <HorizontalParallaxSheet tileSvg={topSvg} topPct={6} tileW={tileW} height={190} durationMs={26_000} />
      <HorizontalParallaxSheet tileSvg={midSvg} topPct={30} tileW={tileW} height={210} durationMs={34_000} reverse />
      <HorizontalParallaxSheet tileSvg={lowSvg} topPct={58} tileW={tileW} height={200} durationMs={22_000} />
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
      {CLOUD_EFFECTS.includes(effectType) ? <CloudDeck effectType={effectType} width={width} /> : null}
      {effectType === 'rain' ? <RainAtmosphere width={width} height={height} storm={false} /> : null}
      {effectType === 'storm' ? <RainAtmosphere width={width} height={height} storm /> : null}
      {effectType === 'drizzle' ? <DrizzleAtmosphere width={width} height={height} /> : null}
      {effectType === 'snow' ? <SnowAtmosphere width={width} height={height} /> : null}
      {effectType === 'fog' ? <FogAtmosphere width={width} /> : null}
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

      {/* Vivid hardware-cached atmospheric effects (paused under overlays, backgrounded app, or Reduce Motion) */}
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
