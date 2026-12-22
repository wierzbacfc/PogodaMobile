import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { getWeatherKind } from '../lib/weather-codes';
import { UniversalSvg } from './UniversalSvg';

interface WeatherBackgroundProps {
  weatherCode: number;
  isDay: boolean;
  children: React.ReactNode;
}

type EffectType = 'sunny' | 'partly' | 'cloudy' | 'starry' | 'partly-night' | 'drizzle' | 'rain' | 'storm' | 'snow' | 'fog' | 'none';

function getEffectType(code: number, isDay: boolean): EffectType {
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle';
  if ([95, 96, 99].includes(code)) return 'storm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([45, 48].includes(code)) return 'fog';
  if (code === 0 || code === 1) return isDay ? 'sunny' : 'starry';
  if (code === 2) return isDay ? 'partly' : 'partly-night';
  if (code === 3) return 'cloudy';
  return 'none';
}

const STOPS: Record<string, { cx: string; cy: string; r: string; stops: [string, string][] }> = {
  sunny: { cx: '85%', cy: '12%', r: '100%', stops: [['0%', '#ffe082'], ['18%', '#ffb300'], ['52%', '#1e88e5'], ['80%', '#1565c0'], ['100%', '#0d47a1']] },
  'clear-night': { cx: '80%', cy: '15%', r: '100%', stops: [['0%', '#283593'], ['30%', '#1a237e'], ['65%', '#0d133a'], ['100%', '#050819']] },
  partly: { cx: '80%', cy: '12%', r: '100%', stops: [['0%', '#ffd54f'], ['16%', '#ffa726'], ['45%', '#29b6f6'], ['75%', '#0288d1'], ['100%', '#01579b']] },
  'partly-night': { cx: '75%', cy: '18%', r: '100%', stops: [['0%', '#3949ab'], ['35%', '#1e2560'], ['70%', '#0f1433'], ['100%', '#070919']] },
  cloudy: { cx: '50%', cy: '15%', r: '100%', stops: [['0%', '#546e7a'], ['35%', '#455a64'], ['70%', '#37474f'], ['100%', '#263238']] },
  'cloudy-night': { cx: '50%', cy: '20%', r: '100%', stops: [['0%', '#263238'], ['45%', '#1b2327'], ['100%', '#10161a']] },
  drizzle: { cx: '65%', cy: '15%', r: '100%', stops: [['0%', '#378da8'], ['35%', '#266b82'], ['70%', '#1b4f62'], ['100%', '#103340']] },
  rain: { cx: '70%', cy: '18%', r: '100%', stops: [['0%', '#1e6091'], ['35%', '#16426d'], ['70%', '#0e2a47'], ['100%', '#08182b']] },
  storm: { cx: '50%', cy: '12%', r: '100%', stops: [['0%', '#5e35b1'], ['30%', '#391e6d'], ['65%', '#211242'], ['100%', '#0f0821']] },
  snow: { cx: '60%', cy: '12%', r: '100%', stops: [['0%', '#64b5f6'], ['25%', '#42a5f5'], ['60%', '#1e88e5'], ['85%', '#1565c0'], ['100%', '#0d47a1']] },
  fog: { cx: '50%', cy: '20%', r: '100%', stops: [['0%', '#78909c'], ['35%', '#607d8b'], ['70%', '#455a64'], ['100%', '#263238']] },
};

function buildBackgroundSvg(kind: string): string {
  const g = STOPS[kind] ?? STOPS.cloudy;
  const stops = g.stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}" />`).join('');
  const glow = (id: string, cx: string, cy: string, r: string, inner: string, mid: string) =>
    `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">
      <stop offset="0%" stop-color="${inner}" />
      <stop offset="45%" stop-color="${mid}" />
      <stop offset="100%" stop-color="${mid}" stop-opacity="0" />
    </radialGradient>`;

  let extras = '';
  if (kind === 'sunny') {
    extras =
      `<defs>${glow('g1', '92%', '6%', '42%', 'rgba(251,191,36,0.45)', 'rgba(245,158,11,0.12)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'partly') {
    extras =
      `<defs>${glow('g1', '88%', '8%', '40%', 'rgba(251,191,36,0.4)', 'rgba(245,158,11,0.10)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'partly-night' || kind === 'clear-night') {
    extras =
      `<defs>${glow('g1', '85%', '20%', '45%', 'rgba(99,102,241,0.24)', 'rgba(99,102,241,0.06)')}${glow('g2', '8%', '58%', '48%', 'rgba(37,99,235,0.20)', 'rgba(37,99,235,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  } else if (kind === 'drizzle') {
    extras = `<defs>${glow('g1', '50%', '32%', '55%', 'rgba(34,211,238,0.16)', 'rgba(34,211,238,0.04)')}</defs><rect width="100%" height="100%" fill="url(#g1)" />`;
  } else if (kind === 'rain' || kind === 'storm') {
    extras =
      `<defs>${glow('g1', '50%', '34%', '58%', 'rgba(59,130,246,0.22)', 'rgba(59,130,246,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />`;
    if (kind === 'storm') {
      extras += `<defs>${glow('g2', '50%', '18%', '50%', 'rgba(147,51,234,0.32)', 'rgba(147,51,234,0.06)')}</defs><rect width="100%" height="100%" fill="url(#g2)" />`;
    }
  } else if (kind === 'snow') {
    extras =
      `<defs>${glow('g1', '85%', '24%', '42%', 'rgba(125,211,252,0.26)', 'rgba(125,211,252,0.06)')}${glow('g2', '10%', '58%', '45%', 'rgba(96,165,250,0.22)', 'rgba(96,165,250,0.05)')}</defs>` +
      `<rect width="100%" height="100%" fill="url(#g1)" />` +
      `<rect width="100%" height="100%" fill="url(#g2)" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="none">
    <defs><radialGradient id="bg" cx="${g.cx}" cy="${g.cy}" r="${g.r}">${stops}</radialGradient></defs>
    <rect width="390" height="844" fill="url(#bg)" />
    ${extras}
  </svg>`;
}

const SCREEN_H = Math.max(Dimensions.get('window').height, 640);
const SCREEN_W = Math.max(Dimensions.get('window').width, 320);

function useLoop(duration: number, delay: number, easing = Easing.linear) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [value, duration, delay, easing]);
  return value;
}

function Streak({ left, height, width, color, duration, delay, drift }: { left: number; height: number; width: number; color: string; duration: number; delay: number; drift: number }) {
  const t = useLoop(duration, delay);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-60, SCREEN_H + 60] });
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, drift] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: `${left}%`,
        width,
        height,
        borderRadius: width,
        backgroundColor: color,
        opacity: 0.55,
        transform: [{ translateY }, { translateX }, { rotate: '10deg' }],
      }}
    />
  );
}

function Flake({ left, size, duration, delay, bokeh }: { left: number; size: number; duration: number; delay: number; bokeh: boolean }) {
  const t = useLoop(duration, delay, Easing.inOut(Easing.ease));
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-40, SCREEN_H + 40] });
  const translateX = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, bokeh ? 22 : 14, -8] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: `${left}%`,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bokeh ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.92)',
        transform: [{ translateY }, { translateX }],
      }}
    />
  );
}

function TwinkleStar({ left, top, size, duration, delay, bright }: { left: number; top: number; size: number; duration: number; delay: number; bright: boolean }) {
  const [v] = useState(() => new Animated.Value(0.35));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: duration * 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.35, duration: duration * 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v, duration, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: `${top}%`,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bright ? 'rgba(255,255,255,0.95)' : 'rgba(226,238,255,0.8)',
        opacity: v,
      }}
    />
  );
}

function FloatingMote({ left, top, size, duration, delay }: { left: number; top: number; size: number; duration: number; delay: number }) {
  const t = useLoop(duration, delay, Easing.inOut(Easing.ease));
  const translateY = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [10, -14, 10] });
  const opacity = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.15, 0.7, 0.15] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: `${top}%`,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#fef3c7',
        opacity,
        transform: [{ translateY }],
      }}
    />
  );
}

function FogBand({ top, height, delay, reverse }: { top: string; height: number; delay: number; reverse?: boolean }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v, delay]);
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: reverse ? [24, -24] : [-24, 24] });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: '-10%', right: '-10%', top: top as never, height, transform: [{ translateX }] }]}>
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.11)', 'rgba(255,255,255,0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ flex: 1 }}
      />
    </Animated.View>
  );
}

const BackgroundEffects = React.memo(function BackgroundEffects({ effectType }: { effectType: EffectType }) {
  if (effectType === 'rain' || effectType === 'storm') {
    const count = effectType === 'storm' ? 22 : 20;
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: count }).map((_, i) => (
          <Streak
            key={i}
            left={(i * 4.7 + 1.3) % 98}
            height={i % 3 === 0 ? 26 + ((i * 5) % 16) : 16 + ((i * 4) % 12)}
            width={i % 3 === 0 ? 1.6 : 1.1}
            color={i % 3 === 0 ? 'rgba(207,250,254,0.75)' : 'rgba(147,197,253,0.55)'}
            duration={i % 3 === 0 ? 0.62 + ((i * 3) % 4) * 0.08 : 0.85 + ((i * 2) % 4) * 0.1}
            delay={((i * 11) % 16) * 90}
            drift={-SCREEN_W * 0.08}
          />
        ))}
      </View>
    );
  }
  if (effectType === 'drizzle') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: 18 }).map((_, i) => (
          <Streak
            key={i}
            left={(i * 5.3 + 1.5) % 98}
            height={8 + ((i * 5) % 8)}
            width={1.1}
            color="rgba(165,243,252,0.7)"
            duration={1.25 + ((i * 3) % 5) * 0.14}
            delay={((i * 9) % 20) * 100}
            drift={-SCREEN_W * 0.03}
          />
        ))}
      </View>
    );
  }
  if (effectType === 'snow') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: 22 }).map((_, i) => (
          <Flake
            key={i}
            left={(i * 4.4 + 1.8) % 98}
            size={i % 4 === 0 ? 6 + ((i * 2) % 4) : 2.5 + ((i * 3) % 3.5)}
            duration={i % 4 === 0 ? 5.5 + ((i * 3) % 3) : 4.4 + ((i * 5) % 4)}
            delay={((i * 7) % 22) * 120}
            bokeh={i % 4 === 0}
          />
        ))}
      </View>
    );
  }
  if (effectType === 'starry' || effectType === 'partly-night') {
    const count = effectType === 'starry' ? 34 : 20;
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: count }).map((_, i) => (
          <TwinkleStar
            key={i}
            left={(i * 2.9 + 1.2) % 98}
            top={((i * 6.5) % 62) + 2}
            size={i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1.4}
            duration={1.8 + ((i * 2) % 3)}
            delay={((i * 5) % 18) * 120}
            bright={i % 5 === 0}
          />
        ))}
      </View>
    );
  }
  if (effectType === 'sunny') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: 10 }).map((_, i) => (
          <FloatingMote
            key={i}
            left={38 + ((i * 5.6) % 56)}
            top={10 + ((i * 7.4) % 46)}
            size={2 + ((i % 3) * 1.6)}
            duration={4 + ((i * 2) % 4)}
            delay={((i * 7) % 14) * 250}
          />
        ))}
      </View>
    );
  }
  if (effectType === 'fog') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <FogBand top="16%" height={120} delay={0} />
        <FogBand top="42%" height={150} delay={900} reverse />
        <FogBand top="66%" height={140} delay={1800} />
      </View>
    );
  }
  return null;
});

const CLOUD_LAYERS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="none">
  <defs>
    <radialGradient id="c1" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.10" /><stop offset="50%" stop-color="#ffffff" stop-opacity="0.03" /><stop offset="75%" stop-color="#ffffff" stop-opacity="0" /></radialGradient>
    <radialGradient id="c2" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#bfdbfe" stop-opacity="0.08" /><stop offset="50%" stop-color="#bfdbfe" stop-opacity="0.02" /><stop offset="75%" stop-color="#bfdbfe" stop-opacity="0" /></radialGradient>
    <radialGradient id="c3" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.06" /><stop offset="70%" stop-color="#cbd5e1" stop-opacity="0" /></radialGradient>
  </defs>
  <ellipse cx="138" cy="144" rx="234" ry="112" fill="url(#c1)" />
  <ellipse cx="255" cy="248" rx="214" ry="104" fill="url(#c2)" />
  <ellipse cx="128" cy="384" rx="192" ry="96" fill="url(#c3)" />
</svg>`;

const CLOUD_EFFECTS: EffectType[] = ['partly', 'partly-night', 'cloudy', 'storm', 'drizzle', 'fog'];

export function WeatherBackground({ weatherCode, isDay, children }: WeatherBackgroundProps) {
  const kind = getWeatherKind(weatherCode, isDay);
  const effectType = getEffectType(weatherCode, isDay);
  const bgSvg = useMemo(() => buildBackgroundSvg(kind), [kind]);

  // Keep the SVG layers as the same elements while the weather kind stays the same so
  // unrelated state updates (quiet city refreshes, pager index) skip re-parsing them.
  const svgLayers = useMemo(
    () => (
      <>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <UniversalSvg xml={bgSvg} width="100%" height="100%" resizeMode="stretch" />
        </View>
        {CLOUD_EFFECTS.includes(effectType) ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <UniversalSvg xml={CLOUD_LAYERS_SVG} width="100%" height="100%" resizeMode="stretch" />
          </View>
        ) : null}
      </>
    ),
    [bgSvg, effectType],
  );

  return (
    <View style={styles.container}>
      {svgLayers}

      {/* Soft ambient particles */}
      <BackgroundEffects effectType={effectType} />

      {/* Atmospheric vignette keeping the status bar and dock legible while colors radiate */}
      <LinearGradient
        colors={['rgba(0,0,0,0.16)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.34)']}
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
