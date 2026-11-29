/**
 * Renders the SVG icon into every size the app stores need.
 *   node scripts/make-icons.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('assets/icons/icon.svg');

mkdirSync('assets/icons', { recursive: true });

async function make(size, name, { rounded = false } = {}) {
  let img = sharp(svg, { density: 400 });
  if (rounded) {
    // maskable icon: the artwork already has rounded corners; just ensure
    // full-bleed background for safe zone by compositing over the sky color
    img = img.resize(size, size, { fit: 'contain', background: '#FFD9A8' });
  } else {
    img = img.resize(size, size);
  }
  const buf = await img.png().toBuffer();
  writeFileSync(`assets/icons/${name}`, buf);
  console.log(`  ${name} (${size}x${size}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

await make(1024, 'icon-1024.png');
await make(512, 'icon-512.png');
await make(512, 'icon-maskable-512.png', { rounded: true });
await make(192, 'icon-192.png');
await make(180, 'apple-touch-icon.png');
console.log('icons done');
