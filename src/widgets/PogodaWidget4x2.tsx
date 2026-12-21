import React from 'react';
import { FlexWidget, SvgWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../lib/types';
import { buildWidget4x2Svg } from './widget-svg';

interface PogodaWidget4x2Props {
  snapshot: WidgetSnapshot;
  /** Real launcher slot size in dp (from WidgetInfo) so the SVG fills the whole field. */
  width?: number;
  height?: number;
}

export function PogodaWidget4x2({ snapshot, width, height }: PogodaWidget4x2Props) {
  const svg = buildWidget4x2Svg(snapshot, width, height);
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        justifyContent: 'center',
        alignItems: 'center',
      }}
      clickAction="OPEN_APP"
      accessibilityLabel={`Pogoda ${snapshot.cityName}`}
    >
      <SvgWidget
        svg={svg}
        style={{
          width: 'match_parent',
          height: 'match_parent',
        }}
        clickAction="OPEN_APP"
      />
    </FlexWidget>
  );
}
