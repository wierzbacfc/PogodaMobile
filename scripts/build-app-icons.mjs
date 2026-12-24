// Generates the Pogoda app icon set from one vector source (neon crescent moon,
// sun and rain — same weather motif as the PWA icon).
// Run: node scripts/build-app-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const requireFromPogoda = createRequire(path.resolve(root, '..', 'Pogoda', 'package.json'));
const { chromium } = requireFromPogoda('playwright');
const assetsDir = path.join(root, 'assets');

function strokes(moonStroke, sunStroke, rainStroke) {
  // Sun rays around the sun centre (612, 408)
  const cx = 612;
  const cy = 408;
  const rays = [-100, -75, -50, -25, 0, 25, 50].map(deg => {
    const rad = (deg * Math.PI) / 180;
    const x1 = cx + Math.cos(rad) * 128;
    const y1 = cy + Math.sin(rad) * 128;
    const x2 = cx + Math.cos(rad) * 170;
    const y2 = cy + Math.sin(rad) * 170;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }).join('');

  const rain = [
    [300, 690, 255, 765],
    [355, 682, 310, 762],
    [410, 700, 365, 782],
    [468, 706, 423, 782],
    [526, 694, 481, 774],
    [584, 676, 542, 752],
  ].map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join('');

  // Crescent = outer arc of the moon circle (r=195) + inner arc of the cut circle (r=166).
  const moonPath =
    'M 442.3 277 A 195 195 0 1 0 615.7 556.6 A 166 166 0 0 1 442.3 277 Z';

  return `
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${moonPath}" stroke="${moonStroke}" stroke-width="17"/>
      <circle cx="${cx}" cy="${cy}" r="100" stroke="${sunStroke}" stroke-width="15"/>
      <g stroke="${sunStroke}" stroke-width="13">${rays}</g>
      <g stroke="${rainStroke}" stroke-width="13">${rain}</g>
    </g>`;
}

function glyph(mono) {
  if (mono) return strokes('#ffffff', '#ffffff', '#ffffff');
  return `
    <g filter="url(#glowNeon)" opacity="0.8">${strokes('#22d3ee', '#f59e0b', '#22d3ee')}</g>
    ${strokes('url(#moonGrad)', 'url(#sunGrad)', 'url(#rainGrad)')}
  `;
}

function background() {
  return `
    <rect width="1024" height="1024" fill="url(#bgGrad)"/>
    <rect width="1024" height="1024" fill="url(#glowTeal)"/>
    <rect width="1024" height="1024" fill="url(#glowAmber)"/>
    <rect x="3" y="3" width="1018" height="1018" rx="230" fill="none" stroke="rgba(125,211,252,0.10)" stroke-width="6"/>`;
}

function defs() {
  return `
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0d2030"/>
        <stop offset="0.52" stop-color="#070d18"/>
        <stop offset="1" stop-color="#03060c"/>
      </linearGradient>
      <radialGradient id="glowTeal" cx="0.28" cy="0.26" r="0.62">
        <stop offset="0" stop-color="#22d3ee" stop-opacity="0.24"/>
        <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="glowAmber" cx="0.72" cy="0.38" r="0.42">
        <stop offset="0" stop-color="#f59e0b" stop-opacity="0.26"/>
        <stop offset="1" stop-color="#f59e0b" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="moonGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ecfeff"/>
        <stop offset="0.45" stop-color="#67e8f9"/>
        <stop offset="1" stop-color="#22d3ee"/>
      </linearGradient>
      <linearGradient id="sunGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff7cc"/>
        <stop offset="0.5" stop-color="#fcd34d"/>
        <stop offset="1" stop-color="#f59e0b"/>
      </linearGradient>
      <linearGradient id="rainGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#a5f3fc"/>
        <stop offset="1" stop-color="#22d3ee"/>
      </linearGradient>
      <filter id="glowNeon" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="20"/>
      </filter>
    </defs>`;
}

function scaledGlyph(scale, mono) {
  return `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${glyph(mono)}</g>`;
}

function svgFor(kind) {
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${defs()}`;
  if (kind === 'full') return `${open}${background()}${scaledGlyph(0.88, false)}</svg>`;
  if (kind === 'background') return `${open}${background()}</svg>`;
  if (kind === 'foreground') return `${open}${scaledGlyph(0.76, false)}</svg>`;
  if (kind === 'monochrome') return `${open}${scaledGlyph(0.76, true)}</svg>`;
  // Splash: ciasny kadr wokół neonowego znaku (bez przezroczystego marginesu),
  // żeby na ekranie startowym Androida 12+ ikona miała czytelną wielkość.
  if (kind === 'splash') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="216 222 576 576" width="1024" height="1024">${defs()}${glyph(false)}</svg>`;
  throw new Error(`unknown kind: ${kind}`);
}

const outputs = [
  { file: 'icon.png', size: 1024, kind: 'full', transparent: false },
  { file: 'android-icon-foreground.png', size: 1024, kind: 'foreground', transparent: true },
  { file: 'android-icon-background.png', size: 1024, kind: 'background', transparent: false },
  { file: 'android-icon-monochrome.png', size: 1024, kind: 'monochrome', transparent: true },
  { file: 'favicon.png', size: 196, kind: 'full', transparent: false },
  { file: 'splash-icon.png', size: 512, kind: 'splash', transparent: true },
];

// Keep the vector source next to the generated assets for future edits.
fs.writeFileSync(path.join(assetsDir, 'icon-source.svg'), svgFor('full'), 'utf8');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const out of outputs) {
    const page = await browser.newPage({
      viewport: { width: out.size, height: out.size },
      deviceScaleFactor: 1,
    });
    const html = `<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;background:transparent;width:${out.size}px;height:${out.size}px;overflow:hidden}svg{display:block;width:${out.size}px;height:${out.size}px}</style></head><body>${svgFor(out.kind)}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    const target = path.join(assetsDir, out.file);
    await page.screenshot({ path: target, omitBackground: out.transparent, type: 'png' });
    await page.close();
    console.log(`Wrote ${out.file} (${out.size}px)`);
  }
} finally {
  await browser.close();
}
