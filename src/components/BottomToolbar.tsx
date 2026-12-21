import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  cityCount: number;
  activeCityIndex: number;
  onSelectCityIndex: (index: number) => void;
  onOpenLandscape: () => void;
  onOpenRadar: () => void;
  onOpenSolar: () => void;
  onOpenCities: () => void;
}

/**
 * Floating dark glass bottom dock mirroring the Pogoda PWA BottomToolbar + CityDots:
 * Left: Landscape Chart | Center: City dots (GPS Navigation2 + pills) | Right: Radar + Sun + City list.
 */
export function BottomToolbar({
  cityCount,
  activeCityIndex,
  onSelectCityIndex,
  onOpenLandscape,
  onOpenRadar,
  onOpenSolar,
  onOpenCities,
}: BottomToolbarProps) {
  const insets = useSafeAreaInsets();
  const count = Math.max(1, cityCount);
  const maxDots = Math.min(count, 8);
  const [dotsWidth, setDotsWidth] = useState(0);

  const neededWidth = (dots: number, tier: DotTier, withMore: boolean) => {
    let total = 12 + tier.gpsPad * 2;
    for (let idx = 1; idx < dots; idx++) {
      total += (idx === activeCityIndex ? tier.activeWidth : 6) + tier.dotPad * 2;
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
    <View style={[styles.outer, { bottom: 14 + Math.max(0, insets.bottom) }]} pointerEvents="box-none">
      <View style={styles.dock}>
        {/* Left: Landscape Chart */}
        <Pressable
          onPress={onOpenLandscape}
          style={styles.iconBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Pełny wykres poziomy"
          accessibilityHint="Otwiera pełnoekranowy wykres temperatury, wiatru i zachmurzenia"
        >
          <Icon name="chart-column-big" size={18} color="#93c5fd" strokeWidth={2.2} />
        </Pressable>

        {/* Center: City pagination dots */}
        <View
          style={[styles.dotsWrap, compactDots && { gap: tier.gap }]}
          onLayout={(e: LayoutChangeEvent) => {
            const width = Math.round(e.nativeEvent.layout.width);
            setDotsWidth(prev => (Math.abs(prev - width) > 1 ? width : prev));
          }}
        >
          {count > 1
            ? Array.from({ length: showDots }).map((_, idx) => {
                const isActive = idx === activeCityIndex;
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
        <View style={styles.rightGroup}>
          <Pressable
            onPress={onOpenRadar}
            style={[styles.iconBtn, styles.radarBtn]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Radar opadów"
          >
            <Icon name="radar" size={18} color="#7dd3fc" strokeWidth={2.2} />
          </Pressable>

          <Pressable
            onPress={onOpenSolar}
            style={[styles.iconBtn, styles.solarBtn]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Nasłonecznienie"
          >
            <Icon name="sun" size={18} color="#fbbf24" strokeWidth={2.3} />
          </Pressable>

          <Pressable
            onPress={onOpenCities}
            style={styles.iconBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Lista miast"
          >
            <Icon name="menu" size={18} color="#ffffff" strokeWidth={2.2} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
    alignItems: 'center',
  },
  dock: {
    width: '100%',
    maxWidth: 390,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(9,9,11,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    shadowColor: '#000000',
    shadowOpacity: 0.7,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  radarBtn: {
    backgroundColor: 'rgba(14,165,233,0.15)',
    borderColor: 'rgba(56,189,248,0.35)',
  },
  solarBtn: {
    backgroundColor: 'rgba(245,158,11,0.15)',
    borderColor: 'rgba(251,191,36,0.35)',
    shadowColor: '#fbbf24',
    shadowOpacity: 0.25,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 0 },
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
    shadowColor: '#60a5fa',
    shadowOpacity: 0.85,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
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
    shadowColor: '#ffffff',
    shadowOpacity: 0.7,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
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
    gap: 6,
  },
});
