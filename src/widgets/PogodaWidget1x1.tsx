import React from 'react';
import { FlexWidget, SvgWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from '../lib/types';
import { buildWidget1x1Svg } from './widget-svg';

interface PogodaWidget1x1Props {
  snapshot: WidgetSnapshot;
}

export function PogodaWidget1x1({ snapshot }: PogodaWidget1x1Props) {
  const svg = buildWidget1x1Svg(snapshot);
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        justifyContent: 'center',
        alignItems: 'center',
      }}
      clickAction="OPEN_APP"
      accessibilityLabel={`Pogoda ${snapshot.currentTemp ?? ''} stopni`}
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
