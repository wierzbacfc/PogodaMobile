import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import type { CommuteHours } from '../lib/cycling';
import type { SavedLocation, WeatherResult } from '../lib/types';
import {
  formatForecastDateTime,
  formatTemp,
  getCurrentHourIndex,
  getDailyIndexForDate,
  getDateKeyFromHour,
  getLastWeatherHourIndex,
} from '../lib/utils';
import { getRainIntensity } from './CardRainOverlay';
import { DailyForecastList } from './DailyForecastList';
import { DetailsGrid } from './DetailsGrid';
import { HeroCard } from './HeroCard';
import { HourlyStrip } from './HourlyStrip';
import { Icon } from './Icon';

interface CitySlideProps {
  cityKey: string;
  location: SavedLocation;
  weather?: WeatherResult;
  loading: boolean;
  failed: boolean;
  now: number;
  refreshing?: boolean;
  onRefresh: () => void;
  onOpenCities: () => void;
  onOpenLandscape: (cityKey: string, hourIso?: string | null) => void;
  showSecondWeek: boolean;
  onShowSecondWeekChange: (show: boolean) => void;
  commuteHours: CommuteHours;
  onChangeCommuteHours: (next: CommuteHours) => void;
  onHorizontalLock?: (locked: boolean) => void;
  animationsPaused?: boolean;
}

function lastHourIndexWithData(weather: WeatherResult): number {
  const { time, temperature_2m } = weather.hourly;
  const limit = Date.now() + 86400000;
  let best = -1;
  for (let i = 0; i < time.length; i++) {
    if (temperature_2m[i] != null && new Date(time[i]).getTime() <= limit) best = i;
  }
  return best;
}

function SkeletonBlock({ style }: { style: object }) {
  const [v] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.45, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v]);
  return <Animated.View style={[style, { opacity: v }]} />;
}

function WeatherSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={styles.skeletonHero}>
        <View style={styles.skeletonRow}>
          <SkeletonBlock style={[styles.bar, { width: 128, height: 20 }]} />
          <SkeletonBlock style={[styles.bar, { width: 32, height: 32, borderRadius: 16 }]} />
        </View>
        <SkeletonBlock style={[styles.bar, { width: 176, height: 80, borderRadius: 16 }]} />
        <View style={styles.skeletonRow}>
          <SkeletonBlock style={[styles.bar, { width: 112, height: 16 }]} />
          <SkeletonBlock style={[styles.bar, { width: 80, height: 16 }]} />
        </View>
      </View>
      <View style={styles.skeletonCard}>
        <SkeletonBlock style={[styles.bar, { width: 112, height: 12 }]} />
        <View style={styles.skeletonRow}>
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} style={styles.hourPill} />
          ))}
        </View>
      </View>
      <View style={styles.skeletonCard}>
        <SkeletonBlock style={[styles.bar, { width: 96, height: 12 }]} />
        {Array.from({ length: 5 }).map((_, i) => (
          <View key={i} style={styles.skeletonRow}>
            <SkeletonBlock style={[styles.bar, { width: 48, height: 16 }]} />
            <SkeletonBlock style={[styles.bar, { width: 20, height: 20, borderRadius: 10 }]} />
            <SkeletonBlock style={[styles.bar, { flex: 1, height: 8, borderRadius: 4 }]} />
            <SkeletonBlock style={[styles.bar, { width: 48, height: 16 }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

export const CitySlide = React.memo(function CitySlide({
  cityKey,
  location,
  weather,
  loading,
  failed,
  now,
  refreshing = false,
  onRefresh,
  onOpenCities,
  onOpenLandscape,
  showSecondWeek,
  onShowSecondWeekChange,
  commuteHours,
  onChangeCommuteHours,
  onHorizontalLock,
  animationsPaused = false,
}: CitySlideProps) {
  const currentIdx = useMemo(
    () => (weather ? getCurrentHourIndex(weather.hourly.time, weather.timezone, new Date(now)) : -1),
    [weather, now],
  );
  const hasWeather = !!weather && currentIdx >= 0;
  const historicalIdx =
    !hasWeather && weather
      ? (() => {
          const lastIdx = getLastWeatherHourIndex(weather.hourly.time, weather.timezone, new Date(now));
          return lastIdx >= 0 ? lastIdx : lastHourIndexWithData(weather);
        })()
      : -1;
  const historicalTime = historicalIdx >= 0 ? weather?.hourly.time[historicalIdx] : undefined;
  const historicalTemp = historicalIdx >= 0 ? weather?.hourly.temperature_2m[historicalIdx] : null;

  const todayDateKey = hasWeather ? getDateKeyFromHour(weather!.hourly.time[currentIdx]) : '';
  const dailyIdx = hasWeather ? getDailyIndexForDate(weather!.daily, todayDateKey) : 0;
  const currentCode = hasWeather ? (weather!.hourly.weathercode[currentIdx] ?? 0) : 0;
  const rainIntensity = hasWeather ? getRainIntensity(currentCode) : 'none';

  // Keep an opened metric bubble clear of the floating bottom dock: the tile grid sits at the
  // bottom of the feed, so without this the bubble opens underneath the toolbar.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollYRef = useRef(0);
  const viewportHRef = useRef(0);
  const gridTopRef = useRef(0);
  const DOCK_RESERVE = 92;
  const TOP_MARGIN = 10;

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  const handleScrollLayout = useCallback((event: LayoutChangeEvent) => {
    viewportHRef.current = event.nativeEvent.layout.height;
  }, []);

  const handleGridLayout = useCallback((event: LayoutChangeEvent) => {
    gridTopRef.current = event.nativeEvent.layout.y;
  }, []);

  const handleBubbleLayout = useCallback((rect: { top: number; bottom: number }) => {
    const viewportH = viewportHRef.current;
    if (viewportH <= 0) return;
    const current = scrollYRef.current;
    const top = gridTopRef.current + rect.top;
    const bottom = gridTopRef.current + rect.bottom;
    const visibleTop = current + TOP_MARGIN;
    const visibleBottom = current + viewportH - DOCK_RESERVE;
    let target = current;
    if (bottom > visibleBottom) target = current + (bottom - visibleBottom);
    if (top < visibleTop) target = Math.min(target, current - (visibleTop - top));
    target = Math.max(0, target);
    if (Math.abs(target - current) > 2) {
      scrollRef.current?.scrollTo({ y: target, animated: true });
    }
  }, []);

  return (
    <ScrollView
      ref={scrollRef}
      nestedScrollEnabled
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
      onScroll={handleScroll}
      onScrollBeginDrag={() => onHorizontalLock?.(false)}
      scrollEventThrottle={16}
      onLayout={handleScrollLayout}
      refreshControl={
        <RefreshControl refreshing={refreshing} tintColor="#60a5fa" colors={['#3b82f6']} onRefresh={onRefresh} progressBackgroundColor="#18181b" />
      }
    >
      {!hasWeather ? (
        (failed || weather) && (!loading || historicalTime) ? (
          <View style={styles.errorCard}>
            <View style={styles.errorIcon}>
              <Icon name="circle-alert" size={24} color="#f87171" strokeWidth={2} />
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={styles.errorTitle}>{location.name}</Text>
              <Text style={styles.errorSub}>Brak aktualnej prognozy</Text>
              {historicalTime ? (
                <Text style={styles.errorSaved}>
                  Ostatni zapis · {formatForecastDateTime(historicalTime)}
                  {historicalTemp != null ? ` · ${formatTemp(historicalTemp)}` : ''}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={onRefresh} disabled={loading} style={[styles.retryBtn, loading && { opacity: 0.6 }]}>
              <Icon name="refresh-cw" size={14} color="#93c5fd" strokeWidth={2.2} />
              <Text style={styles.retryText}>{loading ? 'Odświeżam…' : 'Spróbuj ponownie'}</Text>
            </Pressable>
          </View>
        ) : (
          <WeatherSkeleton />
        )
      ) : (
        <>
          <HeroCard
            location={location}
            hourly={weather!.hourly}
            daily={weather!.daily}
            currentIdx={currentIdx}
            dailyIdx={dailyIdx}
            airQuality={weather!.airQuality}
            lastUpdated={weather!.meta.fetchedAt}
            isFromCache={weather!.meta.fromCache}
            isFallback={weather!.meta.isFallback || failed}
            isRefreshing={loading}
            onRefresh={onRefresh}
            onOpenCities={onOpenCities}
            commuteHours={commuteHours}
            onChangeCommuteHours={onChangeCommuteHours}
            now={now}
            rainIntensity={rainIntensity}
            rainPaused={animationsPaused}
          />
          <HourlyStrip
            hourly={weather!.hourly}
            currentIdx={currentIdx}
            onOpenLandscape={hourIso => onOpenLandscape(cityKey, hourIso ?? null)}
            onHorizontalLock={onHorizontalLock}
            rainIntensity={rainIntensity}
            rainPaused={animationsPaused}
          />
          <DailyForecastList
            daily={weather!.daily}
            hourly={weather!.hourly}
            todayDateKey={todayDateKey}
            currentIdx={currentIdx}
            dailyStartIdx={dailyIdx}
            isExpanded={showSecondWeek}
            onExpandedChange={onShowSecondWeekChange}
            onHorizontalLock={onHorizontalLock}
            rainIntensity={rainIntensity}
            rainPaused={animationsPaused}
          />
          <View onLayout={handleGridLayout}>
            <DetailsGrid
              hourly={weather!.hourly}
              daily={weather!.daily}
              currentIdx={currentIdx}
              dailyIdx={dailyIdx}
              utcOffsetSeconds={weather!.utc_offset_seconds}
              now={now}
              onBubbleLayout={handleBubbleLayout}
              rainIntensity={rainIntensity}
              rainPaused={animationsPaused}
            />
          </View>
        </>
      )}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 28,
    paddingBottom: 110,
    gap: 14,
  },
  skeletonWrap: {
    gap: 16,
  },
  skeletonHero: {
    gap: 16,
    padding: 24,
    borderRadius: 24,
    backgroundColor: 'rgba(24,24,27,0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  skeletonCard: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(24,24,27,0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  bar: {
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  hourPill: {
    width: 56,
    height: 92,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  errorCard: {
    marginTop: 48,
    padding: 24,
    alignItems: 'center',
    gap: 16,
    borderRadius: 24,
    backgroundColor: 'rgba(24,24,27,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.20)',
  },
  errorIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.20)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 4,
  },
  errorSub: {
    fontSize: 12,
    color: '#d4d4d8',
  },
  errorSaved: {
    marginTop: 8,
    fontSize: 12,
    color: '#fde68a',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(37,99,235,0.30)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.30)',
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#93c5fd',
  },
});
