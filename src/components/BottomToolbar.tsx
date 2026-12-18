import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface BottomToolbarProps {
  cityCount: number;
  activeCityIndex: number;
  onSelectCityIndex: (index: number) => void;
  onOpenLandscape: () => void;
  onOpenWidgets: () => void;
  onOpenCities: () => void;
}

/**
 * Floating dark glass bottom dock mirroring the Pogoda PWA BottomToolbar:
 * Left: Landscape Chart | Center: City pagination dots | Right: Widgets + City List.
 */
export function BottomToolbar({
  cityCount,
  activeCityIndex,
  onSelectCityIndex,
  onOpenLandscape,
  onOpenWidgets,
  onOpenCities,
}: BottomToolbarProps) {
  const count = Math.max(1, cityCount);

  return (
    <View style={styles.outer} pointerEvents="box-none">
      <View style={styles.dock}>
        {/* Left: Landscape Chart */}
        <Pressable
          onPress={onOpenLandscape}
          style={styles.iconBtn}
          accessibilityLabel="Pełny wykres poziomy"
        >
          <Text style={styles.chartIcon}>📊</Text>
        </Pressable>

        {/* Center: City pagination dots */}
        <View style={styles.dotsWrap}>
          {Array.from({ length: count }).map((_, idx) => {
            const isActive = idx === activeCityIndex;
            const isGps = idx === 0;
            return (
              <Pressable
                key={idx}
                onPress={() => onSelectCityIndex(idx)}
                style={styles.dotHit}
                accessibilityLabel={`Miasto ${idx + 1}`}
              >
                {isGps ? (
                  <Text style={[styles.gpsDot, isActive && styles.gpsDotActive]}>➤</Text>
                ) : (
                  <View style={[styles.dot, isActive && styles.dotActive]} />
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Right: Widgets + Cities Menu */}
        <View style={styles.rightGroup}>
          <Pressable
            onPress={onOpenWidgets}
            style={[styles.iconBtn, styles.widgetBtn]}
            accessibilityLabel="Podgląd widżetów"
          >
            <Text style={styles.widgetIcon}>⊞</Text>
          </Pressable>

          <Pressable
            onPress={onOpenCities}
            style={styles.iconBtn}
            accessibilityLabel="Lista miast"
          >
            <Text style={styles.menuIcon}>☰</Text>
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
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(9,11,18,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetBtn: {
    backgroundColor: 'rgba(56,189,248,0.16)',
    borderColor: 'rgba(56,189,248,0.38)',
  },
  chartIcon: {
    fontSize: 15,
  },
  widgetIcon: {
    fontSize: 17,
    color: '#7dd3fc',
    fontWeight: '700',
  },
  menuIcon: {
    fontSize: 16,
    color: '#ffffff',
    fontWeight: '700',
  },
  dotsWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dotHit: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsDot: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
  },
  gpsDotActive: {
    color: '#60a5fa',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
  dotActive: {
    width: 16,
    backgroundColor: '#ffffff',
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
