import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Weather3DIcon } from '../icons/Weather3DIcon';
import { cityKey } from '../lib/storage';
import type { SavedLocation, WeatherResult } from '../lib/types';
import { getCurrentHourIndex } from '../lib/utils';
import { Icon } from './Icon';

export const SCRUBBER_ITEM_WIDTH = 124;
const CAPSULE_WIDTH = 296;

interface CityScrubberHUDProps {
  visible: boolean;
  cities: SavedLocation[];
  initialIndex: number;
  dragDeltaX: number;
  weatherMap?: Record<string, WeatherResult | undefined>;
}

/**
 * Floating fluid city roller above BottomToolbar (1:1 port of PWA CityScrubberHUD).
 * Appears while dragging sideways across the pagination dots.
 */
export function CityScrubberHUD({
  visible,
  cities,
  initialIndex,
  dragDeltaX,
  weatherMap,
}: CityScrubberHUDProps) {
  if (!visible || cities.length <= 1) return null;

  const centerPos = CAPSULE_WIDTH / 2;
  const rawVirtualIndex = initialIndex - dragDeltaX / SCRUBBER_ITEM_WIDTH;
  let effectiveDeltaX = dragDeltaX;

  // Rubber-band resistance when dragging past either end
  if (rawVirtualIndex < 0) {
    const overshoot = -rawVirtualIndex * SCRUBBER_ITEM_WIDTH;
    effectiveDeltaX = dragDeltaX - overshoot * 0.75;
  } else if (rawVirtualIndex > cities.length - 1) {
    const overshoot = (rawVirtualIndex - (cities.length - 1)) * SCRUBBER_ITEM_WIDTH;
    effectiveDeltaX = dragDeltaX + overshoot * 0.75;
  }

  const trackX = centerPos - (initialIndex * SCRUBBER_ITEM_WIDTH + SCRUBBER_ITEM_WIDTH / 2) + effectiveDeltaX;
  const currentVirtualIndex = (centerPos - trackX - SCRUBBER_ITEM_WIDTH / 2) / SCRUBBER_ITEM_WIDTH;

  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={styles.capsule}>
        {/* Fixed center reticle lens */}
        <View style={styles.reticle} />

        {/* Fluid city tape */}
        <View style={[styles.tape, { transform: [{ translateX: trackX }] }]}>
          {cities.map((city, idx) => {
            const diff = Math.abs(currentVirtualIndex - idx);
            const weight = Math.max(0, 1 - diff);
            const scale = 0.88 + 0.14 * weight;
            const opacity = 0.34 + 0.66 * weight;
            const isCenter = diff < 0.45;
            const isGps = city.source === 'gps' || city.source === 'last' || city.source === 'default';

            const weather = weatherMap?.[cityKey(city)];
            const curIdx = weather ? getCurrentHourIndex(weather.hourly.time, weather.timezone) : -1;
            const tempRaw = weather && curIdx >= 0 ? weather.hourly.temperature_2m[curIdx] : null;
            const temp = tempRaw == null ? null : Math.round(tempRaw);
            const code = weather && curIdx >= 0 ? weather.hourly.weathercode[curIdx] : undefined;
            const isDay = weather && curIdx >= 0 ? weather.hourly.is_day[curIdx] === 1 : true;

            return (
              <View
                key={`${cityKey(city)}-${idx}`}
                style={[styles.slot, { opacity, transform: [{ scale }] }]}
              >
                {isGps ? (
                  <Icon
                    name="navigation-2"
                    size={13}
                    color={isCenter ? '#60a5fa' : '#71717a'}
                    fill={isCenter ? 'rgba(96,165,250,0.4)' : 'none'}
                    strokeWidth={2.2}
                  />
                ) : code !== undefined ? (
                  <Weather3DIcon code={code} isDay={isDay} size={18} />
                ) : null}

                <Text
                  style={[styles.name, isCenter ? styles.nameActive : styles.nameMuted]}
                  numberOfLines={1}
                >
                  {city.name}
                </Text>

                {temp !== null ? (
                  <Text style={[styles.temp, isCenter ? styles.tempActive : styles.tempMuted]}>
                    {temp}°
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>

        {/* Left & right soft vignette fades */}
        <LinearGradient
          colors={['rgba(9,9,11,1)', 'rgba(9,9,11,0.78)', 'rgba(9,9,11,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.fadeLeft}
          pointerEvents="none"
        />
        <LinearGradient
          colors={['rgba(9,9,11,0)', 'rgba(9,9,11,0.78)', 'rgba(9,9,11,1)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.fadeRight}
          pointerEvents="none"
        />
      </View>

      {/* Downward notch pointing to the toolbar */}
      <View style={styles.notch} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 66,
    alignSelf: 'center',
    alignItems: 'center',
    zIndex: 50,
  },
  capsule: {
    width: CAPSULE_WIDTH,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: 'rgba(9,9,11,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
    justifyContent: 'center',
    boxShadow: '0px 12px 24px rgba(0, 0, 0, 0.85)',
  },
  reticle: {
    position: 'absolute',
    left: (CAPSULE_WIDTH - 120) / 2,
    top: 7,
    width: 120,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.45)',
    backgroundColor: 'rgba(59,130,246,0.16)',
    zIndex: 1,
  },
  tape: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  slot: {
    width: SCRUBBER_ITEM_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  name: {
    fontSize: 12,
    letterSpacing: -0.2,
    maxWidth: 72,
  },
  nameActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  nameMuted: {
    color: '#a1a1aa',
    fontWeight: '500',
  },
  temp: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  tempActive: {
    color: '#93c5fd',
    fontWeight: '600',
  },
  tempMuted: {
    color: '#71717a',
    fontWeight: '400',
  },
  fadeLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 44,
    zIndex: 3,
  },
  fadeRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 44,
    zIndex: 3,
  },
  notch: {
    width: 10,
    height: 10,
    marginTop: -5,
    backgroundColor: 'rgba(9,9,11,0.95)',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
    transform: [{ rotate: '45deg' }],
  },
});
