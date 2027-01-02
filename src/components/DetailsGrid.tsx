import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { DailyData, HourlyData } from '../lib/types';
import {
  formatTemp,
  formatTime,
  getCloudCoverInfo,
  getMoonPhase,
  getPressureTrend,
  getSunArcProgress,
  getVisibilityInfo,
  uvDescription,
} from '../lib/utils';
import { Icon } from './Icon';
import { UniversalSvg } from './UniversalSvg';

type MetricType = 'sun' | 'visibility' | 'cloudiness' | 'humidity' | 'uv' | 'pressure';

interface DetailsGridProps {
  hourly: HourlyData;
  daily: DailyData;
  currentIdx: number;
  dailyIdx: number;
  utcOffsetSeconds: number;
  now?: number;
  /** Called with the opened bubble's vertical span relative to the grid root. */
  onBubbleLayout?: (rect: { top: number; bottom: number }) => void;
}

const ACCENTS: Record<MetricType, { color: string; border: string; badgeBg: string }> = {
  sun: { color: '#fbbf24', border: 'rgba(251,191,36,0.6)', badgeBg: 'rgba(251,191,36,0.15)' },
  visibility: { color: '#34d399', border: 'rgba(52,211,153,0.6)', badgeBg: 'rgba(52,211,153,0.15)' },
  cloudiness: { color: '#38bdf8', border: 'rgba(56,189,248,0.6)', badgeBg: 'rgba(56,189,248,0.15)' },
  humidity: { color: '#22d3ee', border: 'rgba(34,211,238,0.6)', badgeBg: 'rgba(34,211,238,0.15)' },
  uv: { color: '#facc15', border: 'rgba(250,204,21,0.6)', badgeBg: 'rgba(250,204,21,0.15)' },
  pressure: { color: '#c084fc', border: 'rgba(192,132,252,0.6)', badgeBg: 'rgba(192,132,252,0.15)' },
};

function TileHeader({
  icon,
  color,
  badgeBg,
  title,
  active,
  accentColor,
  compact = false,
}: {
  icon: string;
  color: string;
  badgeBg: string;
  title: string;
  active: boolean;
  accentColor: string;
  compact?: boolean;
}) {
  return (
    <View style={styles.tileHead}>
      <View style={[styles.tileHeadLeft, compact && styles.tileHeadLeftCompact]}>
        <View style={[styles.iconBadge, compact && styles.iconBadgeCompact, { backgroundColor: badgeBg }]}>
          <Icon name={icon} size={compact ? 11 : 13} color={color} strokeWidth={2.2} />
        </View>
        <Text style={[styles.tileTitle, compact && styles.tileTitleCompact]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <Icon
        name="chevron-right"
        size={compact ? 11 : 12}
        color={active ? accentColor : '#71717a'}
        strokeWidth={2.4}
        style={active ? { transform: [{ rotate: '90deg' }] } : undefined}
      />
    </View>
  );
}

function Bar({ pct, colors }: { pct: number; colors: [string, string, ...string[]] }) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <View style={styles.barTrack}>
      <LinearGradient
        colors={colors as unknown as readonly [string, string, ...string[]]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.barFill, { width: `${width}%` as `${number}%` }]}
      />
    </View>
  );
}

function BubbleBox({
  label,
  children,
  valueColor,
}: {
  label: string;
  children: React.ReactNode;
  valueColor?: string;
}) {
  return (
    <View style={styles.box}>
      <Text style={styles.boxLabel}>{label}</Text>
      <Text style={[styles.boxValue, valueColor ? { color: valueColor } : null]}>{children}</Text>
    </View>
  );
}

function BubbleRow({ label, children, valueColor }: { label: string; children: React.ReactNode; valueColor?: string }) {
  return (
    <View style={styles.rowBox}>
      <Text style={styles.rowBoxLabel}>{label}</Text>
      <Text style={[styles.rowBoxValue, valueColor ? { color: valueColor } : null]}>{children}</Text>
    </View>
  );
}

function Advice({ tint, border, children }: { tint: string; border: string; children: React.ReactNode }) {
  return (
    <Text style={[styles.advice, { backgroundColor: tint, borderColor: border }]}>{children}</Text>
  );
}

export const DetailsGrid = React.memo(function DetailsGrid({
  hourly,
  daily,
  currentIdx,
  dailyIdx,
  utcOffsetSeconds,
  now,
  onBubbleLayout,
}: DetailsGridProps) {
  const [selected, setSelected] = useState<MetricType | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < 345;
  const toggle = (m: MetricType) => setSelected(prev => (prev === m ? null : m));

  const sunrise = daily.sunrise?.[dailyIdx];
  const sunset = daily.sunset?.[dailyIdx];
  const sunArc = getSunArcProgress(sunrise, sunset, utcOffsetSeconds, now);
  const moon = getMoonPhase();

  const visibilityMeters = hourly.visibility?.[currentIdx] ?? null;
  const visibilityInfo = getVisibilityInfo(visibilityMeters);
  const visibilityText = visibilityMeters === null ? '—' : `${visibilityInfo.km} km`;

  const cloudCoverVal = hourly.cloudcover?.[currentIdx] ?? 0;
  const cloudCoverInfo = getCloudCoverInfo(cloudCoverVal);

  const temp = hourly.temperature_2m[currentIdx];
  const humidity = hourly.relativehumidity_2m[currentIdx] || 0;
  const dewPoint = temp == null ? null : temp - (100 - humidity) / 5;

  const uvIndex = hourly.uv_index?.[currentIdx] ?? null;
  const dailyUvMax = daily.uv_index_max?.[dailyIdx] ?? null;
  const uvLabel = uvIndex === null ? 'Brak danych' : uvDescription(uvIndex);

  const pressure = hourly.surface_pressure?.[currentIdx];
  const pressureText = pressure == null ? '—' : `${Math.round(pressure)} hPa`;
  const pressureTrend = getPressureTrend(hourly.surface_pressure, currentIdx);
  let pressureDesc = 'Brak danych';
  let pressureDescLong = 'Brak danych';
  if (pressure != null) {
    pressureDesc = 'W normie';
    pressureDescLong = 'W normie';
    if (pressure > 1020) {
      pressureDesc = 'Wysokie';
      pressureDescLong = 'Wysokie (Wyż)';
    } else if (pressure < 1005) {
      pressureDesc = 'Niskie';
      pressureDescLong = 'Niskie (Niż)';
    }
  }

  const sunX = 10 + sunArc.progress * 100;
  const sunY = 32 - Math.sin(sunArc.progress * Math.PI) * 24;
  const sunArcSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 34">
    <line x1="0" y1="30" x2="120" y2="30" stroke="rgba(255,255,255,0.15)" stroke-width="1" />
    <path d="M 10 30 Q 60 4 110 30" fill="none" stroke="rgba(251,191,36,0.3)" stroke-width="1.5" stroke-dasharray="3 3" />
    <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="4" fill="#fbbf24" />
  </svg>`;

  const isActive = (m: MetricType) => selected === m;
  const cardStyle = (m: MetricType) =>
    isActive(m)
      ? [styles.tile, compact && styles.tileCompact, { borderColor: ACCENTS[m].border, backgroundColor: 'rgba(24,24,27,0.78)' }]
      : [styles.tile, compact && styles.tileCompact];

  const spfInfo = (() => {
    if (uvIndex === null) return { spf: '—', advice: 'Brak danych o promieniowaniu UV.' };
    if (uvIndex >= 8)
      return {
        spf: 'SPF 50+',
        advice: 'Bardzo silne słońce. Chroń skórę i unikaj przebywania na słońcu w godzinach 11:00-15:00.',
      };
    if (uvIndex >= 6)
      return {
        spf: 'SPF 30-50',
        advice: 'Wysokie promieniowanie. Szukaj cienia w południe, załóż okulary przeciwsłoneczne.',
      };
    if (uvIndex >= 3)
      return { spf: 'SPF 15-30', advice: 'Umiarkowane promieniowanie. Zalecany krem ochronny przy dłuższym spacerze.' };
    return { spf: 'Brak / Niepotrzebny', advice: 'Ochrona nie jest wymagana. Możesz bezpiecznie przebywać na słońcu.' };
  })();

  const pressureAdvice =
    pressure == null
      ? 'Brak danych o ciśnieniu atmosferycznym.'
      : pressure > 1020
        ? 'Układ wyżowy. Sprzyja stabilnej, słonecznej aurze i dobrej koncentracji.'
        : pressure < 1005
          ? 'Układ niżowy. Meteopaci mogą odczuwać znużenie, senność lub bóle głowy.'
          : 'Ciśnienie w normie barycznej. Warunki obojętne dla samopoczucia.';

  const renderBubble = (type: MetricType) => {
    let icon = 'sparkles';
    let iconColor = '#60a5fa';
    let title = '';
    let badge = '';
    let content: React.ReactNode = null;

    if (type === 'sun') {
      icon = 'sun';
      iconColor = '#fbbf24';
      title = 'Słońce i Księżyc';
      badge = sunArc.isDay ? sunArc.countdown : 'Noc';
      content = (
        <>
          <View style={styles.boxRow}>
            <BubbleBox label="Wschód słońca">{formatTime(sunrise) || '—'}</BubbleBox>
            <BubbleBox label="Zachód słońca" valueColor="#fbbf24">
              {formatTime(sunset) || '—'}
            </BubbleBox>
          </View>
          <BubbleRow label="Długość dnia">{sunArc.daylightStr}</BubbleRow>
          <View style={styles.rowBox}>
            <View style={styles.rowBoxLeft}>
              <Icon name="moon" size={14} color="#818cf8" strokeWidth={2.2} />
              <Text style={styles.rowBoxLabel}>Faza księżyca</Text>
            </View>
            <Text style={[styles.rowBoxValue, { color: '#a5b4fc' }]}>
              {moon.name} ({moon.illumination}%)
            </Text>
          </View>
        </>
      );
    } else if (type === 'visibility') {
      icon = 'eye';
      iconColor = '#34d399';
      title = 'Widoczność pozioma';
      badge = visibilityText;
      content = (
        <>
          <View style={styles.boxRow}>
            <BubbleBox label="Zasięg widzenia">{visibilityText}</BubbleBox>
            <BubbleBox label="Warunki na drodze" valueColor={visibilityInfo.color}>
              {visibilityInfo.label}
            </BubbleBox>
          </View>
          <Advice tint="rgba(16,185,129,0.10)" border="rgba(52,211,153,0.20)">
            {visibilityInfo.advice}
          </Advice>
        </>
      );
    } else if (type === 'cloudiness') {
      icon = 'cloud';
      iconColor = '#38bdf8';
      title = 'Pokrycie nieba chmurami';
      badge = `${cloudCoverInfo.percent}%`;
      content = (
        <>
          <View style={styles.boxRow}>
            <BubbleBox label="Stopień pokrycia">{cloudCoverInfo.percent}%</BubbleBox>
            <BubbleBox label="Stan nieba" valueColor="#7dd3fc">
              {cloudCoverInfo.label}
            </BubbleBox>
          </View>
          <Advice tint="rgba(14,165,233,0.10)" border="rgba(56,189,248,0.20)">
            {cloudCoverInfo.desc} Wskaźnik ten określa, jaka część sklepienia niebieskiego jest przysłonięta przez chmury.
          </Advice>
        </>
      );
    } else if (type === 'humidity') {
      icon = 'droplets';
      iconColor = '#22d3ee';
      title = 'Wilgotność i punkt rosy';
      badge = `${Math.round(humidity)}%`;
      content = (
        <>
          <View style={styles.boxRow}>
            <BubbleBox label="Punkt rosy">{formatTemp(dewPoint)}</BubbleBox>
            <BubbleBox label="Komfort parności" valueColor="#67e8f9">
              {humidity > 70 ? 'Wilgotno' : 'Komfortowo'}
            </BubbleBox>
          </View>
          <Advice tint="rgba(6,182,212,0.10)" border="rgba(34,211,238,0.20)">
            Wilgotność w zakresie 40-60% jest optymalna dla dróg oddechowych i samopoczucia.
          </Advice>
        </>
      );
    } else if (type === 'uv') {
      icon = 'sun';
      iconColor = '#facc15';
      title = 'Promieniowanie UV';
      badge = uvIndex === null ? '—' : `${Math.round(uvIndex)} / 11`;
      content = (
        <>
          <BubbleRow label="Maksimum UV dziś" valueColor="#fde047">
            {dailyUvMax === null ? 'Brak danych' : Math.round(dailyUvMax)}
          </BubbleRow>
          <BubbleRow label="Zalecany filtr przeciwsłoneczny" valueColor="#fde047">
            {spfInfo.spf}
          </BubbleRow>
          <Advice tint="rgba(234,179,8,0.10)" border="rgba(250,204,21,0.20)">
            {spfInfo.advice}
          </Advice>
        </>
      );
    } else {
      icon = 'gauge';
      iconColor = '#c084fc';
      title = 'Ciśnienie atmosferyczne';
      badge = pressureText;
      content = (
        <>
          <BubbleRow label="Układ baryczny" valueColor="#d8b4fe">
            {pressureDescLong}
          </BubbleRow>
          {pressureTrend ? (
            <BubbleRow
              label="Trend (3 h)"
              valueColor={
                pressureTrend.direction === 'up'
                  ? '#34d399'
                  : pressureTrend.direction === 'down'
                    ? '#fb923c'
                    : '#e4e4e7'
              }
            >
              {pressureTrend.label} ({pressureTrend.delta > 0 ? `+${pressureTrend.delta}` : pressureTrend.delta} hPa)
            </BubbleRow>
          ) : null}
          <Advice tint="rgba(168,85,247,0.10)" border="rgba(192,132,252,0.20)">
            {pressureAdvice}
          </Advice>
        </>
      );
    }

    const isLeft = type === 'sun' || type === 'cloudiness' || type === 'uv';
    return (
      <View
        style={styles.bubbleWrap}
        onLayout={event => {
          const { y, height } = event.nativeEvent.layout;
          onBubbleLayout?.({ top: y, bottom: y + height });
        }}
      >
        <View style={[styles.bubblePointer, { left: isLeft ? '25%' : '75%' }]} />
        <View style={styles.bubble}>
          <View style={styles.bubbleHead}>
            <View style={styles.bubbleTitleRow}>
              <Icon name={icon} size={16} color={iconColor} strokeWidth={2.2} />
              <Text style={styles.bubbleTitle} numberOfLines={1}>
                {title}
              </Text>
              <View style={styles.bubbleBadge}>
                <Text style={styles.bubbleBadgeText} numberOfLines={1}>
                  {badge}
                </Text>
              </View>
            </View>
            <Pressable onPress={() => setSelected(null)} style={styles.bubbleClose} hitSlop={8} accessibilityLabel="Zamknij dymek">
              <Icon name="x" size={13} color="#d4d4d8" strokeWidth={2.4} />
            </Pressable>
          </View>
          {content}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.gridWrap}>
      <View style={styles.gridHeader}>
        <View style={styles.gridHeaderLeft}>
          <Icon name="compass" size={14} color="#60a5fa" strokeWidth={2.2} />
          <Text style={styles.gridHeaderTitle}>WSKAŹNIKI POGODOWE</Text>
        </View>
        <Text style={styles.gridHeaderHint}>Dotknij kafelek</Text>
      </View>

      {/* ROW 1: Sun/Moon + Visibility */}
      <View style={styles.row}>
        <Pressable
          onPress={() => toggle('sun')}
          style={cardStyle('sun')}
          accessibilityState={{ expanded: isActive('sun') }}
        >
          <TileHeader
            icon={sunArc.isDay ? 'sunrise' : 'moon'}
            color={sunArc.isDay ? '#fbbf24' : '#818cf8'}
            badgeBg={sunArc.isDay ? 'rgba(251,191,36,0.15)' : 'rgba(129,140,248,0.15)'}
            title={sunArc.isDay ? 'Słońce' : 'Księżyc'}
            active={isActive('sun')}
            accentColor={ACCENTS.sun.color}
            compact={compact}
          />
          {sunArc.isDay ? (
            <View>
              <Text style={styles.tileValue}>{formatTime(sunset) || '—'}</Text>
              <Text style={[styles.subLabel, { color: '#fcd34d' }]} numberOfLines={1}>
                {sunArc.countdown.replace(/^Zachód\s*/i, 'Zachód · ')}
              </Text>
              <View style={styles.sunArcWrap}>
                <UniversalSvg xml={sunArcSvg} width="100%" height={30} />
              </View>
              <View style={styles.sunFooter}>
                <Text style={styles.sunFooterText}>
                  {compact ? `Wschód ${formatTime(sunrise) || '—'}` : `Wsch. ${formatTime(sunrise) || '—'}`}
                </Text>
                {!compact ? (
                  <Text style={styles.daylightText} numberOfLines={1}>
                    {sunArc.daylightStr}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : (
            <View>
              <Text style={styles.moonName} numberOfLines={1}>
                {moon.name}
              </Text>
              <Text style={styles.moonIllum} numberOfLines={1}>
                {moon.illumination}% tarczy
              </Text>
              <Text style={styles.moonSunrise} numberOfLines={1}>
                Wschód {formatTime(sunrise) || '—'}
              </Text>
              <Bar pct={moon.illumination} colors={['#818cf8', '#a855f7']} />
            </View>
          )}
        </Pressable>

        <Pressable
          onPress={() => toggle('visibility')}
          style={cardStyle('visibility')}
          accessibilityState={{ expanded: isActive('visibility') }}
        >
          <TileHeader
            icon="eye"
            color="#34d399"
            badgeBg="rgba(52,211,153,0.15)"
            title="Widoczność"
            active={isActive('visibility')}
            accentColor={ACCENTS.visibility.color}
            compact={compact}
          />
          <View>
            <View style={styles.valueBaselineRow}>
              <Text style={styles.tileValue}>{visibilityInfo.km}</Text>
              {visibilityMeters !== null ? <Text style={styles.unitSmall}>km</Text> : null}
            </View>
            <Text style={[styles.subLabel, { color: visibilityInfo.color }]} numberOfLines={1}>
              {visibilityInfo.label}
            </Text>
          </View>
          <Bar
            pct={visibilityMeters === null ? 0 : Math.min(100, Math.max(15, (visibilityMeters / 10000) * 100))}
            colors={['#34d399', '#2dd4bf']}
          />
        </Pressable>
      </View>
      {selected === 'sun' || selected === 'visibility' ? renderBubble(selected) : null}

      {/* ROW 2: Cloudiness + Humidity */}
      <View style={styles.row}>
        <Pressable
          onPress={() => toggle('cloudiness')}
          style={cardStyle('cloudiness')}
          accessibilityState={{ expanded: isActive('cloudiness') }}
        >
          <TileHeader
            icon="cloud"
            color="#38bdf8"
            badgeBg="rgba(56,189,248,0.15)"
            title="Zachmurzenie"
            active={isActive('cloudiness')}
            accentColor={ACCENTS.cloudiness.color}
            compact={compact}
          />
          <View>
            <Text style={styles.tileValue}>{cloudCoverInfo.percent}%</Text>
            <Text style={[styles.subLabel, { color: '#d4d4d8' }]} numberOfLines={1}>
              {cloudCoverInfo.label}
            </Text>
          </View>
          <Bar pct={Math.min(100, Math.max(10, cloudCoverInfo.percent))} colors={['#38bdf8', '#818cf8']} />
        </Pressable>

        <Pressable
          onPress={() => toggle('humidity')}
          style={cardStyle('humidity')}
          accessibilityState={{ expanded: isActive('humidity') }}
        >
          <TileHeader
            icon="droplets"
            color="#22d3ee"
            badgeBg="rgba(34,211,238,0.15)"
            title="Wilgotność"
            active={isActive('humidity')}
            accentColor={ACCENTS.humidity.color}
            compact={compact}
          />
          <View>
            <Text style={styles.tileValue}>{Math.round(humidity)}%</Text>
            <Text style={[styles.subLabel, { color: '#a1a1aa' }]} numberOfLines={1}>
              Punkt rosy: {formatTemp(dewPoint)}
            </Text>
          </View>
          <Bar pct={humidity} colors={['#22d3ee', '#3b82f6']} />
        </Pressable>
      </View>
      {selected === 'cloudiness' || selected === 'humidity' ? renderBubble(selected) : null}

      {/* ROW 3: UV + Pressure */}
      <View style={styles.row}>
        <Pressable
          onPress={() => toggle('uv')}
          style={cardStyle('uv')}
          accessibilityState={{ expanded: isActive('uv') }}
        >
          <TileHeader
            icon="sun"
            color="#facc15"
            badgeBg="rgba(250,204,21,0.15)"
            title="Indeks UV"
            active={isActive('uv')}
            accentColor={ACCENTS.uv.color}
            compact={compact}
          />
          <View>
            <View style={styles.valueBaselineRow}>
              {uvIndex === null ? (
                <Text style={styles.tileValue}>—</Text>
              ) : (
                <>
                  <Text style={styles.tileValue}>{Math.round(uvIndex)}</Text>
                  <Text style={styles.unitSmall}>/ 11</Text>
                </>
              )}
            </View>
            <Text style={[styles.subLabel, { color: '#fde047' }]} numberOfLines={1}>
              {uvLabel}
            </Text>
          </View>
          <Bar
            pct={Math.min(100, Math.round(((uvIndex ?? 0) / 11) * 100))}
            colors={['#34d399', '#fbbf24', '#a855f7']}
          />
        </Pressable>

        <Pressable
          onPress={() => toggle('pressure')}
          style={cardStyle('pressure')}
          accessibilityState={{ expanded: isActive('pressure') }}
        >
          <TileHeader
            icon="gauge"
            color="#c084fc"
            badgeBg="rgba(192,132,252,0.15)"
            title="Ciśnienie"
            active={isActive('pressure')}
            accentColor={ACCENTS.pressure.color}
            compact={compact}
          />
          <View>
            <View style={styles.valueBaselineRow}>
              <Text style={styles.tileValue} numberOfLines={1}>
                {pressure == null ? '—' : Math.round(pressure)}
              </Text>
              {pressure != null ? <Text style={styles.unitSmall}>hPa</Text> : null}
              {pressureTrend ? (
                <Icon
                  name="arrow-right"
                  size={14}
                  strokeWidth={2.5}
                  color={
                    pressureTrend.direction === 'up'
                      ? '#34d399'
                      : pressureTrend.direction === 'down'
                        ? '#fb923c'
                        : '#a1a1aa'
                  }
                  style={
                    pressureTrend.direction === 'up'
                      ? { transform: [{ rotate: '-45deg' }] }
                      : pressureTrend.direction === 'down'
                        ? { transform: [{ rotate: '45deg' }] }
                        : undefined
                  }
                />
              ) : null}
            </View>
            <Text style={[styles.subLabel, { color: '#d8b4fe' }]} numberOfLines={1}>
              {pressureDesc}
              {pressureTrend ? ` · ${pressureTrend.label}` : ''}
            </Text>
          </View>
          <Bar
            pct={pressure == null ? 0 : Math.min(100, Math.max(10, ((pressure - 970) / 70) * 100))}
            colors={['#c084fc', '#6366f1']}
          />
        </Pressable>
      </View>
      {selected === 'uv' || selected === 'pressure' ? renderBubble(selected) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  gridWrap: {
    gap: 10,
  },
  gridHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  gridHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gridHeaderTitle: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: '#e4e4e7',
  },
  gridHeaderHint: {
    fontSize: 11,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(11,13,20,0.82)',
    paddingHorizontal: 13,
    paddingVertical: 14,
    justifyContent: 'space-between',
    gap: 6,
    boxShadow: '0px 6px 10px rgba(0, 0, 0, 0.25)',
  },
  tileCompact: {
    paddingHorizontal: 10,
  },
  tileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginBottom: 2,
  },
  tileHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  tileHeadLeftCompact: {
    gap: 4,
  },
  iconBadge: {
    width: 22,
    height: 22,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBadgeCompact: {
    width: 18,
    height: 18,
    borderRadius: 6,
  },
  tileTitle: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    color: '#d4d4d8',
    flexShrink: 1,
  },
  tileTitleCompact: {
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: -0.1,
  },
  tileValue: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  valueBaselineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  unitSmall: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '400',
    color: '#d4d4d8',
  },
  subLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    marginTop: 2,
  },
  sunArcWrap: {
    height: 30,
    marginTop: 2,
    width: '100%',
  },
  sunFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 4,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  sunFooterText: {
    fontSize: 11,
    lineHeight: 14,
    color: '#d4d4d8',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  daylightText: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '500',
    color: '#a1a1aa',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  moonName: {
    fontSize: 17,
    lineHeight: 21,
    fontWeight: '700',
    color: '#ffffff',
  },
  moonIllum: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: '#a5b4fc',
    marginTop: 2,
  },
  moonSunrise: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    color: '#fcd34d',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    width: '100%',
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
    marginTop: 6,
  },
  barFill: {
    height: 5,
    borderRadius: 2.5,
  },
  bubbleWrap: {
    position: 'relative',
    marginTop: 2,
    marginBottom: 2,
  },
  bubblePointer: {
    position: 'absolute',
    top: -6.5,
    width: 12,
    height: 12,
    marginLeft: -6,
    backgroundColor: 'rgba(13,13,18,0.96)',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    transform: [{ rotate: '45deg' }],
    zIndex: 20,
  },
  bubble: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(13,13,18,0.94)',
    padding: 16,
    gap: 12,
    boxShadow: '0px 14px 22px rgba(0, 0, 0, 0.65)',
  },
  bubbleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bubbleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  bubbleTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  bubbleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    flexShrink: 0,
  },
  bubbleBadgeText: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    color: '#e4e4e7',
    fontVariant: ['tabular-nums'],
  },
  bubbleClose: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  boxRow: {
    flexDirection: 'row',
    gap: 8,
  },
  box: {
    flex: 1,
    minWidth: 0,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  boxLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: '#a1a1aa',
    textTransform: 'uppercase',
  },
  boxValue: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    color: '#ffffff',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  rowBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  rowBoxLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  rowBoxLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    color: '#d4d4d8',
    flexShrink: 1,
  },
  rowBoxValue: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  advice: {
    fontSize: 13,
    lineHeight: 19,
    color: '#e4e4e7',
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    overflow: 'hidden',
  },
});
