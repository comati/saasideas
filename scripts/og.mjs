#!/usr/bin/env node
/**
 * Generates the social preview image (public/og.png).
 * Pure SVG → PNG via sharp: no design tool, no manual export.
 *
 *   node scripts/og.mjs
 *
 * Text needs fonts installed on the build machine. On Debian/Ubuntu:
 *   apt-get install -y fonts-dejavu
 * or point FONTCONFIG_FILE at a config that lists your font directory.
 */

import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const SANS = 'DejaVu Sans, Inter, Helvetica, Arial, sans-serif';
const MONO = 'DejaVu Sans Mono, JetBrains Mono, monospace';

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="10%" cy="-10%" r="85%">
      <stop offset="0%" stop-color="#c8f751" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#c8f751" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="1200" height="630" fill="#0a0b0d"/>
  <rect width="1200" height="630" fill="url(#glow)"/>

  <!-- logo mark, top right -->
  <rect x="1052" y="66" width="72" height="72" rx="16" fill="#c8f751"/>
  <text x="1088" y="117" font-family="${SANS}" font-size="40" font-weight="bold"
        fill="#0a0b0d" text-anchor="middle">S</text>

  <!-- eyebrow -->
  <text x="80" y="118" font-family="${MONO}" font-size="21" letter-spacing="7"
        fill="#c8f751">SAASIDEAS.SPACE</text>

  <!-- headline -->
  <text x="78" y="248" font-family="${SANS}" font-size="74" font-weight="bold"
        fill="#e9ebf1">SaaS ideas that</text>
  <text x="78" y="336" font-family="${SANS}" font-size="74" font-weight="bold"
        fill="#e9ebf1">come with</text>
  <text x="78" y="424" font-family="${SANS}" font-size="74" font-weight="bold"
        fill="#c8f751">proof.</text>

  <!-- rule -->
  <rect x="80" y="486" width="1040" height="2" fill="#262a34"/>

  <!-- footer -->
  <text x="80" y="538" font-family="${SANS}" font-size="25" fill="#8f96a7">
    Documented problems · verbatim evidence · competitor pricing · 0–100 scores
  </text>
</svg>
`;

await mkdir('public', { recursive: true });
await sharp(Buffer.from(svg), { density: 72 })
  .png({ compressionLevel: 9 })
  .toFile('public/og.png');

console.log('✓ public/og.png written');
