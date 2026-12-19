import React, { useMemo } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { LUCIDE_ICONS } from '../icons/lucide-icons';
import { UniversalSvg } from './UniversalSvg';

export type IconName = keyof typeof LUCIDE_ICONS | string;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
  style?: StyleProp<ViewStyle>;
}

const cache = new Map<string, string>();

function buildIconXml(name: string, color: string, strokeWidth: number, fill: string): string {
  const key = `${name}|${color}|${strokeWidth}|${fill}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const nodes = LUCIDE_ICONS[name] ?? LUCIDE_ICONS['sparkles'];
  const body = nodes
    .map(([tag, attrs]) => {
      const parts = Object.entries(attrs)
        .filter(([k]) => k !== 'key')
        .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
        .join(' ');
      return `<${tag} ${parts} />`;
    })
    .join('');

  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${fill}" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  cache.set(key, xml);
  return xml;
}

/**
 * Lucide icons rendered from the exact same icon-node data as the Pogoda PWA.
 */
export function Icon({ name, size = 14, color = '#ffffff', strokeWidth = 2, fill = 'none', style }: IconProps) {
  const xml = useMemo(() => buildIconXml(name, color, strokeWidth, fill), [name, color, strokeWidth, fill]);
  return <UniversalSvg xml={xml} width={size} height={size} style={style} />;
}
