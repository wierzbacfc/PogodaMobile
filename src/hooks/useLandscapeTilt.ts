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

// Wąskie okno aktywacji wykresu poziomego: trzeba wyraźnie przechylić telefon
// w bok (min. 58°), a położenie prawie do góry nogami (≥ 122°) już nie włącza
// wykresu. Wyjście następuje dopiero poniżej 40° lub po przekroczeniu 140°,
// więc wciąż jest zapas histerezy, ale przypadkowe drgnięcie ręki nie otwiera
// wykresu. v0.3.4 (40/24/130/148) robiło to zbyt łatwo.
const ENTER_DEG = 58;
const EXIT_DEG = 40;
const MAX_ENTER_DEG = 122;
const UPSIDE_DOWN_DEG = 140;
const CONFIRM_SAMPLES = 2;
const SMOOTHING = 0.6;
const SENSOR_INTERVAL_MS = 100;

/**
 * Detects a physical sideways tilt from the accelerometer without rotating the
 * Android Activity. The chart is rotated in JS instead, so opening it is instant
 * and can be animated smoothly in both directions.
 */
export function useLandscapeTilt(onChange?: TiltListener, enabled = true): LandscapeTiltState {
  const [state, setState] = useState<LandscapeTiltState>({ landscape: false, rotation: 0 });
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!enabled) return;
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
          // Require three consecutive samples (~100 ms) so a brief tilt or a
          // single accelerometer spike cannot pop the chart open.
          confirmCount += 1;
          if (confirmCount >= CONFIRM_SAMPLES) {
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
      if (typeof window === 'undefined') return;

      // Over plain HTTP (the LAN preview on a phone) browsers hide DeviceMotionEvent,
      // so the tilt sensor cannot be read at all. Fall back to viewport orientation:
      // when a phone turns sideways, the page becomes wider than tall.
      if (typeof DeviceMotionEvent === 'undefined') {
        let exitTimer: ReturnType<typeof setTimeout> | null = null;
        let firstCheck: ReturnType<typeof setTimeout> | undefined;
        let secondCheck: ReturnType<typeof setTimeout> | undefined;

        const isPhoneLandscape = () => {
          if (typeof window.matchMedia !== 'function') return false;
          const screenMin = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0);
          const coarse = window.matchMedia('(any-pointer: coarse)').matches;
          return coarse && screenMin > 0 && screenMin < 600 && window.innerWidth > window.innerHeight;
        };

        const update = () => {
          if (isPhoneLandscape()) {
            if (exitTimer) {
              clearTimeout(exitTimer);
              exitTimer = null;
            }
            // The viewport is already landscape, so the chart needs no extra rotation.
            publish(true, 90);
          } else if (!exitTimer) {
            // Short debounce so the browser settling after a turn does not close the chart.
            exitTimer = setTimeout(() => {
              exitTimer = null;
              if (!isPhoneLandscape()) publish(false, 0);
            }, 120);
          }
        };

        const handleOrientation = () => {
          update();
          if (firstCheck) clearTimeout(firstCheck);
          if (secondCheck) clearTimeout(secondCheck);
          firstCheck = setTimeout(update, 60);
          secondCheck = setTimeout(update, 200);
        };

        update();
        window.addEventListener('resize', handleOrientation);
        window.addEventListener('orientationchange', handleOrientation);
        const screenOrientation = window.screen?.orientation;
        screenOrientation?.addEventListener?.('change', handleOrientation);
        let mql: MediaQueryList | null = null;
        try {
          mql = window.matchMedia('(orientation: landscape)');
          mql.addEventListener?.('change', handleOrientation);
        } catch {
          // matchMedia unavailable: resize/orientationchange are enough.
        }
        return () => {
          if (exitTimer) clearTimeout(exitTimer);
          if (firstCheck) clearTimeout(firstCheck);
          if (secondCheck) clearTimeout(secondCheck);
          window.removeEventListener('resize', handleOrientation);
          window.removeEventListener('orientationchange', handleOrientation);
          screenOrientation?.removeEventListener?.('change', handleOrientation);
          mql?.removeEventListener?.('change', handleOrientation);
        };
      }

      window.addEventListener('devicemotion', onWebMotion);
      return () => window.removeEventListener('devicemotion', onWebMotion);
    }

    (async () => {
      try {
        const available = await Accelerometer.isAvailableAsync();
        if (!available || cancelled) return;
        Accelerometer.setUpdateInterval(SENSOR_INTERVAL_MS);
        subscription = Accelerometer.addListener(onReading);
      } catch {
        // Sensor unavailable: the chart button still works as a manual fallback.
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [enabled]);

  return state;
}
