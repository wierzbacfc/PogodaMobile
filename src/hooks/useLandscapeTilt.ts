import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Accelerometer } from 'expo-sensors';

export interface LandscapeTiltState {
  /** True while the phone is held sideways beyond the hysteresis thresholds. */
  landscape: boolean;
  /** Content rotation that keeps the landscape chart upright: +90 or -90. */
  rotation: 90 | -90 | 0;
}

type TiltListener = (landscape: boolean, rotation: 90 | -90 | 0) => void;

const ENTER_DEG = 52;
const EXIT_DEG = 34;
const MAX_ENTER_DEG = 128;
const UPSIDE_DOWN_DEG = 145;
const SMOOTHING = 0.28;

/**
 * Detects a physical sideways tilt from the accelerometer without rotating the
 * Android Activity. The chart is rotated in JS instead, so opening it is instant
 * and can be animated smoothly in both directions.
 */
export function useLandscapeTilt(onChange?: TiltListener): LandscapeTiltState {
  const [state, setState] = useState<LandscapeTiltState>({ landscape: false, rotation: 0 });
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let subscription: { remove: () => void } | undefined;
    let cancelled = false;
    let filteredX: number | null = null;
    let filteredY: number | null = null;
    let landscape = false;
    let rotation: 90 | -90 | 0 = 0;
    let confirmCount = 0;

    const publish = (nextLandscape: boolean, nextRotation: 90 | -90 | 0) => {
      if (landscape === nextLandscape && rotation === nextRotation) return;
      landscape = nextLandscape;
      rotation = nextRotation;
      setState({ landscape, rotation });
      onChangeRef.current?.(nextLandscape, nextRotation);
    };

    const onReading = ({ x, y, z = 0 }: { x: number; y: number; z?: number }) => {
      // expo-sensors reports g-force on Android/iOS, while the web preview's
      // devicemotion is in m/s². Compare against the vector magnitude so both
      // scales behave the same; atan2(x, y) is scale independent as well.
      const planar = Math.hypot(x, y);
      const magnitude = Math.hypot(x, y, z);
      if (magnitude < 0.05 || planar / magnitude < 0.12) {
        // Phone lying flat: treat as neutral/portrait so the chart can close.
        filteredX = 0;
        filteredY = 1;
      } else if (filteredX === null || filteredY === null) {
        filteredX = x;
        filteredY = y;
      } else {
        filteredX += (x - filteredX) * SMOOTHING;
        filteredY += (y - filteredY) * SMOOTHING;
      }

      const roll = (Math.atan2(filteredX, filteredY) * 180) / Math.PI;
      const absRoll = Math.abs(roll);
      if (!landscape) {
        if (absRoll >= ENTER_DEG && absRoll <= MAX_ENTER_DEG) {
          // Require two consecutive samples (~120 ms) so a single noisy
          // accelerometer spike cannot pop the chart open.
          confirmCount += 1;
          if (confirmCount >= 2) {
            confirmCount = 0;
            publish(true, roll > 0 ? 90 : -90);
          }
        } else {
          confirmCount = 0;
        }
      } else if (absRoll <= EXIT_DEG || absRoll >= UPSIDE_DOWN_DEG) {
        confirmCount = 0;
        publish(false, 0);
      }
    };

    const onWebMotion = (event: DeviceMotionEvent) => {
      const gravity = event.accelerationIncludingGravity;
      if (!gravity || gravity.x === null || gravity.y === null) return;
      onReading({ x: gravity.x, y: gravity.y, z: gravity.z ?? undefined });
    };

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') return;
      window.addEventListener('devicemotion', onWebMotion);
      return () => window.removeEventListener('devicemotion', onWebMotion);
    }

    (async () => {
      try {
        const available = await Accelerometer.isAvailableAsync();
        if (!available || cancelled) return;
        Accelerometer.setUpdateInterval(60);
        subscription = Accelerometer.addListener(onReading);
      } catch {
        // Sensor unavailable: the chart button still works as a manual fallback.
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  return state;
}
