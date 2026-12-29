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
  density?: 'full' | 'light';
}

interface RivuletSpec {
  id: number;
  xPct: number;
  size: number;
  cycleIdx: 0 | 1 | 2;
  /** Phase start within [0, 0.55] so droplets stagger across the same shared driver. */
  start: number;
  /** Slight horizontal wander (px) as the drop slips down the glass. */
  driftX: number;
  hasSplash: boolean;
}

function buildSpecs(intensity: RainIntensity, seed: number, density: 'full' | 'light'): RivuletSpec[] {
  const count =
    intensity === 'storm'
      ? density === 'full'
        ? 7
        : 4
      : intensity === 'rain'
        ? density === 'full'
          ? 5
          : 3
        : density === 'full'
          ? 3
          : 2;

  const list: RivuletSpec[] = [];
  for (let i = 0; i < count; i++) {
    const h = (i * 37 + seed * 53 + 17) % 100;
    // Spread cleanly across [10%, 90%] so drops stay clear of the rounded corners
    const slot = 10 + ((i + 0.5) / count) * 80;
    const jitter = ((h % 13) - 6) * 0.8;
    const xPct = Math.max(9, Math.min(91, slot + jitter));
    const baseSize = intensity === 'storm' ? 6.2 : intensity === 'rain' ? 5.6 : 4.2;
    const size = baseSize + (h % 3) * 0.8;
    const cycleIdx = ((i + seed) % 3) as 0 | 1 | 2;
    const start = ((i * 19 + seed * 11) % 36) / 100; // 0.00..0.35
    const driftX = ((h % 7) - 3) * 1.4;
    list.push({
      id: i,
      xPct,
      size,
      cycleIdx,
      start,
      driftX,
      hasSplash: intensity !== 'drizzle' || i % 2 === 0,
    });
  }
  return list;
}

/**
 * Realistic raindrops hitting the top glass rim of a tile, splashing micro-droplets,
 * beading along the wet edge, running down the glass face with stick-slip physics,
 * and dripping off the bottom edge. Uses only 3 shared native-driver loops per card.
 */
export const CardRainOverlay = React.memo(function CardRainOverlay({
  intensity,
  paused = false,
  seed = 1,
  borderRadius = 24,
  density = 'full',
}: CardRainOverlayProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [c0] = useState(() => new Animated.Value(0));
  const [c1] = useState(() => new Animated.Value(0));
  const [c2] = useState(() => new Animated.Value(0));

  const active = intensity !== 'none' && !paused;

  useEffect(() => {
    if (!active) {
      c0.stopAnimation();
      c1.stopAnimation();
      c2.stopAnimation();
      return;
    }
    const durations =
      intensity === 'storm'
        ? [2200, 2900, 3600]
        : intensity === 'rain'
          ? [2900, 3800, 4700]
          : [4600, 5900, 7200];

    const loops = [c0, c1, c2].map((val, idx) => {
      val.setValue((idx * 0.31 + (seed % 5) * 0.13) % 1);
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
  }, [active, intensity, seed, c0, c1, c2]);

  const specs = useMemo(
    () => (intensity === 'none' ? [] : buildSpecs(intensity, seed, density)),
    [intensity, seed, density],
  );

  // Stationary clinging micro-beads along the upper glass rim for wet-glass realism.
  const rimBeads = useMemo(() => {
    if (intensity === 'none') return [];
    const count = intensity === 'storm' ? 9 : intensity === 'rain' ? 7 : 5;
    return Array.from({ length: count }, (_, i) => {
      const h = (i * 41 + seed * 29 + 13) % 100;
      return {
        id: i,
        leftPct: 8 + ((i + 0.4) / count) * 84 + ((h % 7) - 3) * 0.7,
        top: 1 + (h % 6),
        r: 1.8 + (h % 3) * 0.7,
      };
    });
  }, [intensity, seed]);

  if (intensity === 'none') return null;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 2 || Math.abs(height - size.h) > 2) {
      setSize({ w: width, h: height });
    }
  };

  const cycles = [c0, c1, c2];
  const cardH = Math.max(80, size.h);
  const rimOpacity = intensity === 'storm' ? 0.62 : intensity === 'rain' ? 0.48 : 0.32;

  return (
    <View style={styles.overlayRoot} pointerEvents="none" onLayout={onLayout}>
      {/* Wet specular glass highlight along the top rim */}
      <LinearGradient
        colors={[
          'rgba(186,230,253,0)',
          `rgba(186,230,253,${rimOpacity})`,
          `rgba(224,242,254,${Math.min(0.85, rimOpacity + 0.16)})`,
          `rgba(186,230,253,${rimOpacity})`,
          'rgba(186,230,253,0)',
        ]}
        locations={[0, 0.2, 0.5, 0.8, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.wetTopRim, { left: Math.max(14, borderRadius * 0.7), right: Math.max(14, borderRadius * 0.7) }]}
      />

      {/* Clinging micro-beads along the top edge */}
      {rimBeads.map(bead => (
        <View
          key={`b-${bead.id}`}
          style={[
            styles.rimBead,
            {
              left: `${bead.leftPct}%`,
              top: bead.top,
              width: bead.r * 2,
              height: bead.r * 1.65,
              borderRadius: bead.r,
            },
          ]}
        >
          <View style={styles.beadGlint} />
        </View>
      ))}

      {/* Animated impacts, splashes, sliding rivulets, and bottom drips */}
      {active && size.w > 0 && size.h > 0
        ? specs.map(spec => {
            const driver = cycles[spec.cycleIdx];
            const s0 = spec.start;
            const span = 1 - s0;
            // Keyframes inside [s0, 1]
            const tImpact = s0 + span * 0.05;
            const tSplashEnd = s0 + span * 0.17;
            const tCling = s0 + span * 0.24;
            const tSlip1 = s0 + span * 0.48;
            const tPause = s0 + span * 0.58;
            const tEdge = s0 + span * 0.86;
            const tDripEnd = s0 + span * 0.99;

            const leftPx = (spec.xPct / 100) * size.w;
            const dropW = spec.size;
            const dropH = spec.size * 1.48;

            // Stick-slip slide down the glass face, then gravity drip off the bottom edge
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
              outputRange: [0, 0, 0.72, 0.92, 0.88, 0, 0],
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

            // Wet streak trailing behind the sliding droplet
            const trailOpacity = driver.interpolate({
              inputRange: [0, s0, tCling, tSlip1, tEdge, tDripEnd, 1],
              outputRange: [0, 0, 0.14, 0.32, 0.24, 0, 0],
              extrapolate: 'clamp',
            });
            const trailScaleY = driver.interpolate({
              inputRange: [0, s0, tCling, tSlip1, tEdge, tDripEnd, 1],
              outputRange: [0.05, 0.05, 0.18, 0.75, 1.0, 0.35, 0.05],
              extrapolate: 'clamp',
            });

            // Top-edge impact splash crown (left & right micro-droplets + flat ripple)
            const splashOpacity = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0, 0, 0.95, 0, 0],
              extrapolate: 'clamp',
            });
            const splashScale = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0.3, 0.3, 1.0, 2.2, 2.2],
              extrapolate: 'clamp',
            });
            const splashL_X = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0, 0, -3, -9, -9],
              extrapolate: 'clamp',
            });
            const splashR_X = driver.interpolate({
              inputRange: [0, s0, tImpact, tSplashEnd, 1],
              outputRange: [0, 0, 3, 9, 9],
              extrapolate: 'clamp',
            });
            const splashArcY = driver.interpolate({
              inputRange: [0, s0, tImpact, (tImpact + tSplashEnd) / 2, tSplashEnd, 1],
              outputRange: [0, 0, -2, -8, -1, -1],
              extrapolate: 'clamp',
            });

            // Incoming impact streak hitting the top rim right before splash
            const streakY = driver.interpolate({
              inputRange: [0, Math.max(0, s0 - 0.02), s0, tImpact, 1],
              outputRange: [-24, -24, -18, 2, 2],
              extrapolate: 'clamp',
            });
            const streakOp = driver.interpolate({
              inputRange: [0, Math.max(0, s0 - 0.02), s0, tImpact, tImpact + 0.02, 1],
              outputRange: [0, 0, 0.8, 0.9, 0, 0],
              extrapolate: 'clamp',
            });

            return (
              <React.Fragment key={spec.id}>
                {/* Incoming raindrop hitting the top rim */}
                {spec.hasSplash ? (
                  <>
                    <Animated.View
                      style={[
                        styles.incomingStreak,
                        {
                          left: leftPx,
                          opacity: streakOp,
                          transform: [{ translateY: streakY }, { rotate: intensity === 'storm' ? '12deg' : '8deg' }],
                        },
                      ]}
                    />
                    <Animated.View
                      style={[
                        styles.splashRing,
                        {
                          left: leftPx - 5,
                          opacity: splashOpacity,
                          transform: [{ scaleX: splashScale }, { scaleY: 0.45 }],
                        },
                      ]}
                    />
                    <Animated.View
                      style={[
                        styles.splashBead,
                        {
                          left: leftPx - 1,
                          opacity: splashOpacity,
                          transform: [{ translateX: splashL_X }, { translateY: splashArcY }],
                        },
                      ]}
                    />
                    <Animated.View
                      style={[
                        styles.splashBead,
                        {
                          left: leftPx - 1,
                          opacity: splashOpacity,
                          transform: [{ translateX: splashR_X }, { translateY: splashArcY }],
                        },
                      ]}
                    />
                  </>
                ) : null}

                {/* Subtle wet glass trail behind sliding drop */}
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

                {/* Glossy 3D water droplet sliding down the tile and dripping off the bottom */}
                <Animated.View
                  renderToHardwareTextureAndroid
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
    backgroundColor: 'rgba(125,211,252,0.18)',
    borderWidth: 0.6,
    borderColor: 'rgba(224,242,254,0.36)',
    overflow: 'hidden',
  },
  beadGlint: {
    position: 'absolute',
    top: 0.5,
    left: 0.8,
    width: 1.2,
    height: 1.1,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  incomingStreak: {
    position: 'absolute',
    top: 0,
    width: 1.3,
    height: 16,
    borderRadius: 1,
    backgroundColor: 'rgba(207,250,254,0.72)',
  },
  splashRing: {
    position: 'absolute',
    top: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(224,242,254,0.62)',
    backgroundColor: 'rgba(186,230,253,0.14)',
  },
  splashBead: {
    position: 'absolute',
    top: -1,
    width: 2.2,
    height: 2.2,
    borderRadius: 1.1,
    backgroundColor: 'rgba(236,254,255,0.82)',
  },
  wetTrail: {
    position: 'absolute',
    top: 0,
    width: 1.4,
    borderRadius: 1,
    backgroundColor: 'rgba(186,230,253,0.16)',
  },
  droplet: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(125,211,252,0.20)',
    borderWidth: 0.7,
    borderColor: 'rgba(224,242,254,0.46)',
    overflow: 'hidden',
    boxShadow: '0px 2px 3px rgba(0, 0, 0, 0.32)',
  },
  dropletHighlight: {
    position: 'absolute',
    top: 1.1,
    left: 1.0,
    width: 1.5,
    height: 2.2,
    borderRadius: 1.2,
    backgroundColor: 'rgba(255,255,255,0.84)',
  },
  dropletBottomRefraction: {
    position: 'absolute',
    bottom: 0.7,
    right: 0.8,
    width: 2.2,
    height: 1.4,
    borderRadius: 1,
    backgroundColor: 'rgba(186,230,253,0.48)',
  },
});
