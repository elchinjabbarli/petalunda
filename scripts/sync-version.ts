/**
 * Version sync — one source of truth in src/version.ts flows everywhere:
 *   node scripts/sync-version.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const version = execSync("node -e \"import('./src/version.ts').then(m => console.log(m.VERSION))\"", { encoding: 'utf8' }).trim();
console.log(`source version: ${version}`);

// package.json
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
pkg.version = version;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');

// manifest.webmanifest
const manifest = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
// no version field in manifest (spec) — keep name fresh only
writeFileSync('manifest.webmanifest', JSON.stringify(manifest, null, 2) + '\n');

// sw.js cache version
let sw = readFileSync('sw.js', 'utf8');
sw = sw.replace(/const CACHE_VERSION = '[^']*';/, `const CACHE_VERSION = 'petalunda-v${version}';`);
writeFileSync('sw.js', sw);

console.log(`synced: package.json, sw.js (petalunda-v${version})`);
