import React, { useMemo } from 'react';
import { getWeatherInfo, type WeatherIconType } from '../lib/weather-codes';
import { UniversalSvg } from '../components/UniversalSvg';

/**
 * Modern frosted-glass (glassmorphic) SVG weather icons designed in a 64x64 coordinate space.
 * Pure standard SVG primitives (radialGradient, linearGradient, paths, circles) so they render
 * crisply both inside Android AppWidgets (SvgWidget) and inside the React Native app.
 */
export function buildGlassIconSvgInner(iconType: WeatherIconType, prefix = 'g'): string {
  const id = (name: string) => `${prefix}_${name}`;

  const sharedDefs = `
    <radialGradient id="${id('sunCore')}" cx="36%" cy="32%" r="68%">
      <stop offset="0%" stop-color="#fffde7" />
      <stop offset="38%" stop-color="#fde047" />
      <stop offset="76%" stop-color="#f59e0b" />
      <stop offset="100%" stop-color="#ea580c" />
    </radialGradient>
    <radialGradient id="${id('sunHalo')}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fde047" stop-opacity="0.58" />
      <stop offset="65%" stop-color="#fbbf24" stop-opacity="0.18" />
      <stop offset="100%" stop-color="#fbbf24" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="${id('glassCloud')}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.94" />
      <stop offset="52%" stop-color="#e2f1ff" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.46" />
    </linearGradient>
    <linearGradient id="${id('glassCloudBack')}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.58" />
      <stop offset="100%" stop-color="#64748b" stop-opacity="0.34" />
    </linearGradient>
    <linearGradient id="${id('glassRim')}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.18" />
    </linearGradient>
    <linearGradient id="${id('glassShine')}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="${id('dropGrad')}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#0284c7" stop-opacity="0.88" />
    </linearGradient>
    <linearGradient id="${id('moonGrad')}" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.96" />
      <stop offset="55%" stop-color="#c7d2fe" stop-opacity="0.84" />
      <stop offset="100%" stop-color="#818cf8" stop-opacity="0.62" />
    </linearGradient>
    <linearGradient id="${id('fogBar1')}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.86" />
      <stop offset="100%" stop-color="#cbd5e1" stop-opacity="0.45" />
    </linearGradient>
    <linearGradient id="${id('fogBar2')}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#94a3b8" stop-opacity="0.34" />
    </linearGradient>
    <linearGradient id="${id('boltGrad')}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" />
      <stop offset="100%" stop-color="#f59e0b" />
    </linearGradient>
  `;

  switch (iconType) {
    case 'Sun':
      return `<defs>${sharedDefs}</defs>
        <circle cx="32" cy="32" r="28" fill="url(#${id('sunHalo')})" />
        <circle cx="32" cy="32" r="18" fill="url(#${id('sunCore')})" stroke="rgba(255,255,255,0.55)" stroke-width="1.3" />
        <path d="M21 24 A14 14 0 0 1 39 18 A12 12 0 0 0 21 24 Z" fill="url(#${id('glassShine')})" />
        <circle cx="32" cy="32" r="22" fill="none" stroke="rgba(255,248,220,0.34)" stroke-width="1.4" stroke-dasharray="3 5" />`;

    case 'Moon':
      return `<defs>${sharedDefs}</defs>
        <circle cx="32" cy="32" r="25" fill="rgba(129,140,248,0.16)" />
        <path d="M44 39.2 A17.5 17.5 0 0 1 24.8 14 A17.5 17.5 0 1 0 44 39.2 Z" fill="url(#${id('moonGrad')})" stroke="url(#${id('glassRim')})" stroke-width="1.4" />
        <circle cx="44" cy="18" r="2.2" fill="#ffffff" opacity="0.9" />
        <circle cx="49" cy="26" r="1.4" fill="#c7d2fe" opacity="0.8" />
        <circle cx="37" cy="13" r="1.2" fill="#e0e7ff" opacity="0.7" />`;

    case 'CloudSun':
      return `<defs>${sharedDefs}</defs>
        <circle cx="42" cy="22" r="18" fill="url(#${id('sunHalo')})" />
        <circle cx="42" cy="22" r="12.5" fill="url(#${id('sunCore')})" stroke="rgba(255,255,255,0.5)" stroke-width="1" />
        <path d="M18 48 H46 A10.5 10.5 0 0 0 47.4 27.1 A14.5 14.5 0 0 0 20.5 23.8 A11.5 11.5 0 0 0 18 48 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <path d="M22 30 A10 10 0 0 1 38 24" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="2.2" stroke-linecap="round" />`;

    case 'CloudMoon':
      return `<defs>${sharedDefs}</defs>
        <path d="M48 29 A12 12 0 0 1 35 12 A12 12 0 1 0 48 29 Z" fill="url(#${id('moonGrad')})" stroke="rgba(255,255,255,0.55)" stroke-width="1" />
        <circle cx="49" cy="14" r="1.6" fill="#ffffff" opacity="0.85" />
        <path d="M16 49 H44 A10 10 0 0 0 45.2 29.1 A14 14 0 0 0 19.2 26 A11 11 0 0 0 16 49 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <path d="M20 32 A9.5 9.5 0 0 1 35 27" fill="none" stroke="rgba(255,255,255,0.68)" stroke-width="2" stroke-linecap="round" />`;

    case 'Cloud':
      return `<defs>${sharedDefs}</defs>
        <path d="M24 41 H49 A8.5 8.5 0 0 0 50 24.2 A11.5 11.5 0 0 0 28.5 21.5 A9 9 0 0 0 24 41 Z"
          fill="url(#${id('glassCloudBack')})" stroke="rgba(255,255,255,0.28)" stroke-width="1" />
        <path d="M15 48 H44 A10 10 0 0 0 45.2 28.2 A14 14 0 0 0 18.8 25 A11 11 0 0 0 15 48 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <path d="M20 31 A9.5 9.5 0 0 1 35 26" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="2.1" stroke-linecap="round" />`;

    case 'CloudDrizzle':
      return `<defs>${sharedDefs}</defs>
        <path d="M15 40 H45 A9.5 9.5 0 0 0 46 21.2 A13.5 13.5 0 0 0 20 18 A10.5 10.5 0 0 0 15 40 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <path d="M23 45 C23 45 19.5 50.5 22 52.5 C24.5 54 26 51 23 45 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.5)" stroke-width="0.7" />
        <path d="M34 47 C34 47 30.5 52.5 33 54.5 C35.5 56 37 53 34 47 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.5)" stroke-width="0.7" />
        <path d="M44 44 C44 44 40.5 49.5 43 51.5 C45.5 53 47 50 44 44 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.5)" stroke-width="0.7" />`;

    case 'CloudRain':
      return `<defs>${sharedDefs}</defs>
        <path d="M14 39 H46 A9.5 9.5 0 0 0 47.2 20.1 A13.5 13.5 0 0 0 20 17 A10.5 10.5 0 0 0 14 39 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <path d="M19 23 A9 9 0 0 1 34 18.5" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="2" stroke-linecap="round" />
        <path d="M21 43 C21 43 16.8 50.5 20 53 C23 55 25 51 21 43 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.55)" stroke-width="0.8" />
        <path d="M32 45 C32 45 27.8 52.5 31 55 C34 57 36 53 32 45 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.55)" stroke-width="0.8" />
        <path d="M43 43 C43 43 38.8 50.5 42 53 C45 55 47 51 43 43 Z" fill="url(#${id('dropGrad')})" stroke="rgba(255,255,255,0.55)" stroke-width="0.8" />`;

    case 'CloudLightning':
      return `<defs>${sharedDefs}</defs>
        <path d="M14 38 H46 A9.5 9.5 0 0 0 47.2 19.1 A13.5 13.5 0 0 0 20 16 A10.5 10.5 0 0 0 14 38 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <polygon points="34,34 25,47 32,47 28,58 41,43 34,43" fill="url(#${id('boltGrad')})" stroke="#ffffff" stroke-width="0.9" stroke-linejoin="round" />`;

    case 'Snowflake':
      return `<defs>${sharedDefs}</defs>
        <path d="M15 39 H45 A9.5 9.5 0 0 0 46 20.2 A13.5 13.5 0 0 0 20 17 A10.5 10.5 0 0 0 15 39 Z"
          fill="url(#${id('glassCloud')})" stroke="url(#${id('glassRim')})" stroke-width="1.5" />
        <circle cx="22" cy="47" r="3" fill="#e0f2fe" stroke="#ffffff" stroke-width="1" />
        <circle cx="32" cy="52" r="3.4" fill="#ffffff" stroke="#bae6fd" stroke-width="1" />
        <circle cx="42" cy="47" r="3" fill="#e0f2fe" stroke="#ffffff" stroke-width="1" />`;

    case 'CloudFog':
    default:
      return `<defs>${sharedDefs}</defs>
        <rect x="10" y="16" width="38" height="8" rx="4" fill="url(#${id('fogBar1')})" stroke="rgba(255,255,255,0.7)" stroke-width="1.1" />
        <rect x="16" y="29" width="38" height="8" rx="4" fill="url(#${id('fogBar2')})" stroke="rgba(255,255,255,0.55)" stroke-width="1.1" />
        <rect x="12" y="42" width="34" height="8" rx="4" fill="url(#${id('fogBar1')})" stroke="rgba(255,255,255,0.45)" stroke-width="1.1" />`;
  }
}

export function buildGlassIconSvg(code: number, isDay: boolean, prefix = 'ico'): string {
  const { iconType } = getWeatherInfo(code, isDay);
  const inner = buildGlassIconSvgInner(iconType, prefix);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`;
}

interface GlassWeatherIconProps {
  code: number;
  isDay?: boolean;
  size?: number;
}

export function GlassWeatherIcon({ code, isDay = true, size = 32 }: GlassWeatherIconProps) {
  const xml = useMemo(() => buildGlassIconSvg(code, isDay, `ic_${code}_${isDay ? 1 : 0}`), [code, isDay]);
  return <UniversalSvg xml={xml} width={size} height={size} />;
}
