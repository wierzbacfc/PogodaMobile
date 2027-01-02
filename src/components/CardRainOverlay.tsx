import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export type RainIntensity = 'none' | 'drizzle' | 'rain' | 'storm';

export function getRainIntensity(weatherCode: number): RainIntensity {
  if ([95, 96, 99].includes(weatherCode)) return 'storm';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(weatherCode)) return 'rain';
  if ([51, 53, 55, 56, 57].includes(weatherCode)) return 'drizzle';
  return 'none';
}

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface CardRainOverlayProps {
  intensity: RainIntensity;
  paused?: boolean;
  seed?: number;
  borderRadius?: number;
  density?: 'hero' | 'card';
}

interface RivuletSpec {
  id: number;
  xPct: number;
  size: number;
  cycleIdx: 0 | 1;
  /** Phase start strictly in [0.04, 0.36] so interpolations stay strictly monotonic. */
  start: number;
  driftX: number;
}

function buildSpecs(intensity: RainIntensity, seed: number, density: 'hero' | 'card'): RivuletSpec[] {
  const count =
    intensity === 'storm'
      ? density === 'hero'
        ? 5
        : 4
      : intensity === 'rain'
        ? density === 'hero'
          ? 4
          : 3
        : 2;

  const list: RivuletSpec[] = [];
  for (let i = 0; i < count; i++) {
    const h = (i * 37 + seed * 53 + 17) % 100;
    const slot = 12 + ((i + 0.5) / count) * 76;
    const jitter = ((h % 11) - 5) * 0.8;
    const xPct = Math.max(10, Math.min(90, slot + jitter));
    const baseSize = intensity === 'storm' ? 6.2 : intensity === 'rain' ? 5.6 : 4.4;
    const size = baseSize + (h % 3) * 0.8;
    const cycleIdx = ((i + seed) % 2) as 0 | 1;
    const start = 0.04 + (((i * 19 + seed * 11) % 32) / 100); // 0.04..0.35
    const driftX = ((h % 7) - 3) * 1.3;
    list.push({ id: i, xPct, size, cycleIdx, start, driftX });
  }
  return list;
}

/**
 * Lightweight realistic raindrops hitting a card's top glass rim, splashing,
 * sliding down the face with stick-slip physics, and dripping off the bottom.
 * Uses only 2 shared native-driver loops and 3 Animated.Views per rivulet.
 */
export const CardRainOverlay = React.memo(function CardRainOverlay({
  intensity,
  paused = false,
  seed = 1,
  borderRadius = 24,
  density = 'card',
}: CardRainOverlayProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [c0] = useState(() => new Animated.Value(0));
  const [c1] = useState(() => new Animated.Value(0));

  const active = intensity !== 'none' && !paused;

  useEffect(() => {
    if (!active) {
      c0.stopAnimation();
      c1.stopAnimation();
      return;
    }
    const durations =
      intensity === 'storm'
        ? [2300, 3200]
        : intensity === 'rain'
          ? [3000, 4100]
          : [4800, 6200];

    const loops = [c0, c1].map((val, idx) => {
      val.setValue((idx * 0.37 + (seed % 5) * 0.13) % 1);
      const loop = Animated.loop(
        Animated.timing(val, {
          toValue: 1,
          duration: durations[idx],
          easing: Easing.linear,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      );
      loop.start();
      return loop;
    });

    return () => {
      loops.forEach(l => l.stop());
    };
  }, [active, intensity, seed, c0, c1]);

  const specs = useMemo(
    () => (intensity === 'none' ? [] : buildSpecs(intensity, seed, density)),
    [intensity, seed, density],
  );

  const rimBeads = useMemo(() => {
    if (intensity === 'none') return [];
    const count = intensity === 'storm' ? 5 : 4;
    return Array.from({ length: count }, (_, i) => {
      const h = (i * 41 + seed * 29 + 13) % 100;
      return {
        id: i,
        leftPct: 10 + ((i + 0.45) / count) * 80 + ((h % 5) - 2) * 0.7,
        top: 1 + (h % 5),
        r: 1.9 + (h % 3) * 0.65,
      };
    });
  }, [intensity, seed]);

  if (intensity === 'none' || paused) return null;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 2 || Math.abs(height - size.h) > 2) {
      setSize({ w: width, h: height });
    }
  };

  const cycles = [c0, c1];
  const cardH = Math.max(80, size.h);
  const rimOpacity = intensity === 'storm' ? 0.6 : intensity === 'rain' ? 0.46 : 0.3;

  return (
    <View style={styles.overlayRoot} pointerEvents="none" onLayout={onLayout}>
      <LinearGradient
        colors={[
          'rgba(186,230,253,0)',
          `rgba(186,230,253,${rimOpacity})`,
          `rgba(224,242,254,${Math.min(0.84, rimOpacity + 0.16)})`,
          `rgba(186,230,253,${rimOpacity})`,
          'rgba(186,230,253,0)',
        ]}
        locations={[0, 0.2, 0.5, 0.8, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[
          styles.wetTopRim,
          { left: Math.max(14, borderRadius * 0.7), right: Math.max(14, borderRadius * 0.7) },
        ]}
      />

      {rimBeads.map(bead => (
        <View
          key={`b-${bead.id}`}
          style={[
            styles.rimBead,
            {
              left: `${bead.leftPct}%`,
              top: bead.top,
              width: bead.r * 2,
              height: bead.r * 1.6,
              borderRadius: bead.r,
            },
          ]}
        />
      ))}

      {size.w > 0 && size.h > 0
        ? specs.map(spec => {
            const driver = cycles[spec.cycleIdx];
            const s0 = spec.start;
            const span = 1 - s0;
            const tImpact = s0 + span * 0.05;
            const tSplashEnd = s0 + span * 0.17;
            const tCling = s0 + span * 0.24;
            const tSlip1 = s0 + span * 0.48;
            const tPause = s0 + span * 0.58;
            const tEdge = s0 + span * 0.86;
            const tDripEnd = s0 + span * 0.985;

            const leftPx = (spec.xPct / 100) * size.w;
            const dropW = spec.size;
            const dropH = spec.size * 1.48;

            const dropY = driver.interpolate({
              inputRange: [0, s0, tImpact, tCling, tSlip1, tPause, tEdge, tDripEnd, 1],
              outputRange: [
                -2,
                -2,
                1,
                5,
                cardH * 0.36,
                cardH * 0.42,
                cardH - dropH * 0.65,
                cardH + 22,
                cardH + 22,
              ],
              extrapolate: 'clamp',
            });
            const dropX = driver.interpolate({
              inputRange: [0, s0, tCling, tSlip1, tPause, tEdge, 1],
              outputRange: [0, 0, 0, spec.driftX, spec.driftX * 0.7, spec.driftX * 1.25, spec.driftX * 1.25],
              extrapolate: 'clamp',
            });
            const dropOpacity = driver.interpolate({
              inputRange: [0, s0, tImpact, tCling, tEdge, tDripEnd, 1],
              outputRange: [0, 0, 0.74, 0.92, 0.88, 0, 0],
              extrapolate: 'clamp',
            });
            const dropScaleX = driver.interpolate({
              inputRange: [0, s0, tImpact, tCling, tEdge, tDripEnd, 1],
              outputRange: [0.4, 0.4, 1.15, 0.95, 1.08, 0.72, 0.72],
              extrapolate: 'clamp',
            });
            const dropScaleY = driver.interpolate({
              inputRange: [0, s0, tImpact, tCling, tEdge, tDripEnd, 1],
              outputRange: [0.4, 0.4, 0.75, 1.0, 1.15, 1.65, 1.65],
              extrapolate: 'clamp',
            });

            const trailOpacity = driver.interpolate({
              inputRange: [0, s0, tCling, tSlip1, tEdge, tDripEnd, 1],
              outputRange: [0, 0, 0.14, 0.3, 0.22, 0, 0],
              extrapolate: 'clamp',
            });
            const trailScaleY = driver.interpolate({
              inputRange: [0, s0, tCling, tSlip1, tEdge, tDripEnd, 1],
              outputRange: [0.05, 0.05, 0.18, 0.75, 1.0, 0.35, 0.05],
              extrapolate: 'clamp',
            });

            const splashOpacity = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0, 0, 0.92, 0, 0],
              extrapolate: 'clamp',
            });
            const splashScale = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0.3, 0.3, 1.0, 2.15, 2.15],
              extrapolate: 'clamp',
            });

            return (
              <React.Fragment key={spec.id}>
                <Animated.View
                  style={[
                    styles.splashRing,
                    {
                      left: leftPx - 5,
                      opacity: splashOpacity,
                      transform: [{ scaleX: splashScale }, { scaleY: 0.48 }],
                    },
                  ]}
                />

                <Animated.View
                  style={[
                    styles.wetTrail,
                    {
                      left: leftPx - 0.8,
                      height: Math.min(34, cardH * 0.24),
                      opacity: trailOpacity,
                      transform: [{ translateX: dropX }, { translateY: dropY }, { translateY: -18 }, { scaleY: trailScaleY }],
                    },
                  ]}
                />

                <Animated.View
                  style={[
                    styles.droplet,
                    {
                      left: leftPx - dropW / 2,
                      width: dropW,
                      height: dropH,
                      borderRadius: dropW,
                      opacity: dropOpacity,
                      transform: [
                        { translateX: dropX },
                        { translateY: dropY },
                        { scaleX: dropScaleX },
                        { scaleY: dropScaleY },
                      ],
                    },
                  ]}
                >
                  <View style={styles.dropletHighlight} />
                  <View style={styles.dropletBottomRefraction} />
                </Animated.View>
              </React.Fragment>
            );
          })
        : null}
    </View>
  );
});

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 8,
    overflow: 'visible',
  },
  wetTopRim: {
    position: 'absolute',
    top: 0,
    height: 2,
    borderRadius: 2,
  },
  rimBead: {
    position: 'absolute',
    backgroundColor: 'rgba(186,230,253,0.28)',
    borderWidth: 0.6,
    borderColor: 'rgba(224,242,254,0.48)',
  },
  splashRing: {
    position: 'absolute',
    top: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(224,242,254,0.68)',
    backgroundColor: 'rgba(186,230,253,0.16)',
  },
  wetTrail: {
    position: 'absolute',
    top: 0,
    width: 1.4,
    borderRadius: 1,
    backgroundColor: 'rgba(186,230,253,0.18)',
  },
  droplet: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(125,211,252,0.22)',
    borderWidth: 0.75,
    borderColor: 'rgba(224,242,254,0.52)',
    overflow: 'hidden',
  },
  dropletHighlight: {
    position: 'absolute',
    top: 1.1,
    left: 1.0,
    width: 1.5,
    height: 2.2,
    borderRadius: 1.2,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  dropletBottomRefraction: {
    position: 'absolute',
    bottom: 0.7,
    right: 0.8,
    width: 2.2,
    height: 1.4,
    borderRadius: 1,
    backgroundColor: 'rgba(186,230,253,0.52)',
  },
});
