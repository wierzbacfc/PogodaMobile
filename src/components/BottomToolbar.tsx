import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SavedLocation, WeatherResult } from '../lib/types';
import { CityScrubberHUD, SCRUBBER_ITEM_WIDTH } from './CityScrubberHUD';
import { Icon } from './Icon';

interface DotTier {
  gap: number;
  gpsPad: number;
  dotPad: number;
  activeWidth: number;
  moreWidth: number;
}

// Normal spacing matches the PWA dots; compact is only for 8 cities on narrow phones.
const DOT_TIERS: DotTier[] = [
  { gap: 3, gpsPad: 4, dotPad: 5, activeWidth: 18, moreWidth: 20 },
  { gap: 0, gpsPad: 2, dotPad: 1, activeWidth: 12, moreWidth: 15 },
];

interface BottomToolbarProps {
  cities?: SavedLocation[];
  weatherMap?: Record<string, WeatherResult | undefined>;
  cityCount: number;
  activeCityIndex: number;
  onSelectCityIndex: (index: number) => void;
  onOpenLandscape: () => void;
  onOpenRadar: () => void;
  onOpenSolar: () => void;
  onOpenCities: () => void;
}

/**
 * Floating dark glass bottom dock mirroring the Pogoda PWA BottomToolbar + CityDots + CityScrubberHUD:
 * Left: Landscape Chart | Center: City dots with drag scrubbing | Right: Radar + Sun + City list.
 */
export const BottomToolbar = React.memo(function BottomToolbar({
  cities = [],
  weatherMap,
  cityCount,
  activeCityIndex,
  onSelectCityIndex,
  onOpenLandscape,
  onOpenRadar,
  onOpenSolar,
  onOpenCities,
}: BottomToolbarProps) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const compact = winW < 350;
  const count = Math.max(1, cities.length || cityCount);
  const maxDots = Math.min(count, 8);
  const [dotsWidth, setDotsWidth] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [dragDeltaX, setDragDeltaX] = useState(0);
  const [scrubIndex, setScrubIndex] = useState(activeCityIndex);
  const [scrubInitialIndex, setScrubInitialIndex] = useState(activeCityIndex);

  const activeIndexRef = useRef(activeCityIndex);
  const countRef = useRef(count);
  const scrubStartIdxRef = useRef(activeCityIndex);
  const scrubIdxRef = useRef(activeCityIndex);
  const onSelectRef = useRef(onSelectCityIndex);

  useEffect(() => {
    activeIndexRef.current = activeCityIndex;
    countRef.current = count;
    onSelectRef.current = onSelectCityIndex;
    if (!isScrubbing) {
      setScrubIndex(activeCityIndex);
      scrubIdxRef.current = activeCityIndex;
    }
  }, [activeCityIndex, count, onSelectCityIndex, isScrubbing]);

  const scrubResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          countRef.current > 1 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          const startIdx = activeIndexRef.current;
          scrubStartIdxRef.current = startIdx;
          scrubIdxRef.current = startIdx;
          setScrubInitialIndex(startIdx);
          setScrubIndex(startIdx);
          setDragDeltaX(0);
          setIsScrubbing(true);
        },
        onPanResponderMove: (_evt, g) => {
          setDragDeltaX(g.dx);
          const nearest = Math.max(
            0,
            Math.min(countRef.current - 1, Math.round(scrubStartIdxRef.current - g.dx / SCRUBBER_ITEM_WIDTH)),
          );
          if (nearest !== scrubIdxRef.current) {
            scrubIdxRef.current = nearest;
            setScrubIndex(nearest);
            if (Platform.OS === 'android') {
              try {
                Vibration.vibrate(10);
              } catch {
                // ignore
              }
            }
          }
        },
        onPanResponderRelease: () => {
          const finalIndex = scrubIdxRef.current;
          setIsScrubbing(false);
          setDragDeltaX(0);
          if (finalIndex !== activeIndexRef.current) {
            onSelectRef.current(finalIndex);
          }
        },
        onPanResponderTerminate: () => {
          setIsScrubbing(false);
          setDragDeltaX(0);
        },
      }),
    [],
  );

  const displayedActiveIndex = isScrubbing ? scrubIndex : activeCityIndex;

  const neededWidth = (dots: number, tier: DotTier, withMore: boolean) => {
    let total = 12 + tier.gpsPad * 2;
    for (let idx = 1; idx < dots; idx++) {
      total += (idx === displayedActiveIndex ? tier.activeWidth : 6) + tier.dotPad * 2;
    }
    total += tier.gap * Math.max(0, dots - 1);
    if (withMore) total += tier.moreWidth;
    return total;
  };

  // Use the roomiest density that fits the middle slot between the buttons.
  let tier = DOT_TIERS[0];
  let showDots = maxDots;
  if (dotsWidth > 0) {
    const roomy = DOT_TIERS.find(t => neededWidth(maxDots, t, count > maxDots) <= dotsWidth);
    if (roomy) {
      tier = roomy;
    } else {
      tier = DOT_TIERS[DOT_TIERS.length - 1];
      while (showDots > 1 && neededWidth(showDots, tier, count > showDots) > dotsWidth) showDots--;
    }
  }
  const compactDots = tier !== DOT_TIERS[0];
  const showMore = count > showDots;

  return (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(7,10,18,0)', 'rgba(7,10,18,0.78)', 'rgba(7,10,18,0.97)']}
        locations={[0, 0.55, 1]}
        style={[styles.bottomFade, { height: 104 + Math.max(0, insets.bottom) }]}
      />
      <View style={[styles.outer, { bottom: 12 + Math.max(0, insets.bottom) }]} pointerEvents="box-none">
        <CityScrubberHUD
          visible={isScrubbing}
          cities={cities}
          initialIndex={scrubInitialIndex}
          dragDeltaX={dragDeltaX}
          weatherMap={weatherMap}
        />

        <View style={[styles.dock, compact && styles.dockCompact, isScrubbing && styles.dockScrubbing]}>
          {/* Left: Landscape Chart */}
          <Pressable
            onPress={onOpenLandscape}
            style={[styles.iconBtn, compact && styles.iconBtnCompact]}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Pełny wykres poziomy"
            accessibilityHint="Otwiera pełnoekranowy wykres temperatury, wiatru i zachmurzenia"
          >
            <Icon name="chart-column-big" size={17} color="#93c5fd" strokeWidth={2.2} />
            <Text style={[styles.btnLabel, compact && styles.btnLabelCompact]} numberOfLines={1}>
              Wykres
            </Text>
          </Pressable>

          {/* Center: City pagination dots & drag scrubbing zone */}
          <View
            {...scrubResponder.panHandlers}
            style={[styles.dotsWrap, compactDots && { gap: tier.gap }]}
            onLayout={(e: LayoutChangeEvent) => {
              const width = Math.round(e.nativeEvent.layout.width);
              setDotsWidth(prev => (Math.abs(prev - width) > 1 ? width : prev));
            }}
          >
            {count > 1
              ? Array.from({ length: showDots }).map((_, idx) => {
                  const isActive = idx === displayedActiveIndex;
                  const isGps = idx === 0;
                  if (isGps) {
                    return (
                      <Pressable
                        key={idx}
                        onPress={() => onSelectCityIndex(idx)}
                        style={[styles.gpsHit, compactDots && { padding: tier.gpsPad }]}
                        accessibilityLabel="Twoja lokalizacja"
                      >
                        <Icon
                          name="navigation-2"
                          size={12}
                          color={isActive ? '#60a5fa' : '#71717a'}
                          fill={isActive ? '#60a5fa' : 'none'}
                          strokeWidth={2.2}
                          style={isActive ? styles.gpsActive : undefined}
                        />
                      </Pressable>
                    );
                  }
                  return (
                    <Pressable
                      key={idx}
                      onPress={() => onSelectCityIndex(idx)}
                      style={[styles.dotHit, compactDots && { paddingHorizontal: tier.dotPad }]}
                      accessibilityLabel={`Miasto ${idx + 1}`}
                    >
                      <View
                        style={[
                          styles.dot,
                          isActive && styles.dotActive,
                          isActive && compactDots && { width: tier.activeWidth },
                        ]}
                      />
                    </Pressable>
                  );
                })
              : null}
            {showMore ? <Text style={[styles.moreDots, compactDots && { marginLeft: 0 }]}>...</Text> : null}
          </View>

          {/* Right: Radar + Nasłonecznienie + Cities Menu */}
          <View style={[styles.rightGroup, compact && styles.rightGroupCompact]}>
            <Pressable
              onPress={onOpenRadar}
              style={[styles.iconBtn, compact && styles.iconBtnCompact, styles.radarBtn]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Radar opadów"
            >
              <Icon name="radar" size={17} color="#7dd3fc" strokeWidth={2.2} />
              <Text style={[styles.btnLabel, compact && styles.btnLabelCompact, { color: '#bae6fd' }]} numberOfLines={1}>
                Radar
              </Text>
            </Pressable>

            <Pressable
              onPress={onOpenSolar}
              style={[styles.iconBtn, compact && styles.iconBtnCompact, styles.solarBtn]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Nasłonecznienie"
            >
              <Icon name="sun" size={17} color="#fbbf24" strokeWidth={2.3} />
              <Text style={[styles.btnLabel, compact && styles.btnLabelCompact, { color: '#fde68a' }]} numberOfLines={1}>
                Słońce
              </Text>
            </Pressable>

            <Pressable
              onPress={onOpenCities}
              style={[styles.iconBtn, compact && styles.iconBtnCompact]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Lista miast"
            >
              <Icon name="menu" size={17} color="#ffffff" strokeWidth={2.2} />
              <Text style={[styles.btnLabel, compact && styles.btnLabelCompact]} numberOfLines={1}>
                Miasta
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  bottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  outer: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 12,
    alignItems: 'center',
  },
  dock: {
    width: '100%',
    maxWidth: 390,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 24,
    backgroundColor: 'rgba(10,12,18,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    boxShadow: '0px 10px 18px rgba(0, 0, 0, 0.7)',
  },
  dockCompact: {
    paddingHorizontal: 8,
  },
  dockScrubbing: {
    borderColor: 'rgba(96,165,250,0.55)',
    boxShadow: '0px 10px 24px rgba(59, 130, 246, 0.35)',
  },
  iconBtn: {
    minWidth: 48,
    height: 44,
    borderRadius: 16,
    paddingHorizontal: 4,
    gap: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    boxShadow: '0px 3px 6px rgba(0, 0, 0, 0.35)',
  },
  iconBtnCompact: {
    minWidth: 44,
    paddingHorizontal: 3,
  },
  btnLabel: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: '600',
    color: '#e4e4e7',
  },
  btnLabelCompact: {
    fontSize: 9,
  },
  radarBtn: {
    backgroundColor: 'rgba(14,165,233,0.15)',
    borderColor: 'rgba(56,189,248,0.35)',
  },
  solarBtn: {
    backgroundColor: 'rgba(245,158,11,0.15)',
    borderColor: 'rgba(251,191,36,0.35)',
    boxShadow: '0px 0px 7px rgba(251, 191, 36, 0.25)',
  },
  dotsWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  gpsHit: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsActive: {
    transform: [{ scale: 1.12 }],
    boxShadow: '0px 0px 6px rgba(96, 165, 250, 0.85)',
  },
  dotHit: {
    paddingHorizontal: 5,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  dotActive: {
    width: 18,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
    boxShadow: '0px 0px 5px rgba(255, 255, 255, 0.7)',
  },
  moreDots: {
    fontSize: 12,
    lineHeight: 12,
    letterSpacing: 2,
    color: '#71717a',
    marginLeft: 2,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rightGroupCompact: {
    gap: 4,
  },
});
