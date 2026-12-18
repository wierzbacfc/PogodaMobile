import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { getWeatherPalette } from '../lib/weather-codes';

interface WeatherBackgroundProps {
  weatherCode: number;
  isDay: boolean;
  children: React.ReactNode;
}

export function WeatherBackground({ weatherCode, isDay, children }: WeatherBackgroundProps) {
  const palette = getWeatherPalette(weatherCode, isDay);
  return (
    <LinearGradient
      colors={palette.appGradient}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={styles.container}
    >
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
