import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, View } from 'react-native';
import { getWeatherInfo, type WeatherIconType } from '../lib/weather-codes';

const ICON_MAP: Record<WeatherIconType, ImageSourcePropType> = {
  Sun: require('../../assets/weather-3d/sun.png'),
  Moon: require('../../assets/weather-3d/crescent_moon.png'),
  CloudSun: require('../../assets/weather-3d/sun_cloud.png'),
  CloudMoon: require('../../assets/weather-3d/moon_cloud.png'),
  Cloud: require('../../assets/weather-3d/cloud.png'),
  CloudDrizzle: require('../../assets/weather-3d/sun_rain.png'),
  CloudRain: require('../../assets/weather-3d/cloud_rain.png'),
  CloudLightning: require('../../assets/weather-3d/cloud_storm.png'),
  Snowflake: require('../../assets/weather-3d/cloud_snow.png'),
  CloudFog: require('../../assets/weather-3d/fog.png'),
};

interface Weather3DIconProps {
  code: number;
  isDay?: boolean;
  size?: number;
}

/**
 * Renders the exact 3D Fluent Volumetric weather icons from the Pogoda PWA.
 */
export function Weather3DIcon({ code, isDay = true, size = 32 }: Weather3DIconProps) {
  const { iconType } = getWeatherInfo(code, isDay);
  const src = ICON_MAP[iconType] ?? ICON_MAP.CloudSun;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Image source={src} style={{ width: size, height: size }} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
