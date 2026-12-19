import React from 'react';
import { Image, Platform, StyleProp, ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

interface UniversalSvgProps {
  xml: string;
  width: number | string;
  height: number | string;
  style?: StyleProp<ViewStyle>;
  resizeMode?: 'contain' | 'cover' | 'stretch' | 'center';
}

/**
 * Renders full SVG markup identically on Android/iOS (native SvgXml) and Web (data URI image).
 */
export function UniversalSvg({ xml, width, height, style, resizeMode = 'contain' }: UniversalSvgProps) {
  if (Platform.OS === 'web') {
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    return (
      <Image
        source={{ uri }}
        resizeMode={resizeMode}
        style={[
          {
            width: typeof width === 'number' ? width : '100%',
            height: typeof height === 'number' ? height : '100%',
          } as never,
          style as never,
        ]}
      />
    );
  }
  return <SvgXml xml={xml} width={width} height={height} style={style} />;
}
