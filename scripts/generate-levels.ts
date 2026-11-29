/**
 * Full campaign generation — grows all 1000 levels and proves each one
 * solvable by replaying its constructed winning line under real rules.
 * Resumable: already-generated levels are kept when re-run.
 *
 *   node scripts/generate-levels.ts
 */
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { generateLevel } from '../src/core/generator.ts';
import { applyRipple } from '../src/core/rules.ts';
import { initialState } from '../src/core/types.ts';
import { difficultyFor } from '../src/core/difficulty.ts';
import type { LevelDef } from '../src/core/types.ts';

const OUT = 'src/data/levels.json';
const TOTAL = 1000;
const BATCH_LOG = 50;

function verify(level: LevelDef, line: number[]): boolean {
  let st = initialState(level);
  for (const e of line) {
    const r = applyRipple(level, st, e);
    st = r.state;
    if (r.won) return true;
  }
  return st.patches.every((p) => p.bloomed);
}

function main() {
  mkdirSync('src/data', { recursive: true });
  let levels: (LevelDef | null)[] = [];
  if (existsSync(OUT)) {
    try {
      const parsed = JSON.parse(readFileSync(OUT, 'utf8'));
      if (Array.isArray(parsed) && parsed.length === TOTAL) levels = parsed;
    } catch { /* regenerate */ }
  }
  while (levels.length < TOTAL) levels.push(undefined as unknown as LevelDef);

  const t0 = Date.now();
  let generated = 0;
  let verified = 0;
  let fallbacks = 0;
  const attemptsTotal = { n: 0 };

  for (let i = 1; i <= TOTAL; i++) {
    if (levels[i - 1]) continue;
    const res = generateLevel({ level: i });
    if (!res) {
      console.error(`level ${i}: GENERATION FAILED`);
      process.exit(1);
    }
    const r = res;
    if (!verify(r.level, r.line)) {
      console.error(`level ${i}: verification failed!`);
      process.exit(1);
    }
    levels[i - 1] = r.level;
    generated++;
    verified++;
    attemptsTotal.n += r.attempts;
    if (!r.solvedOptimal) fallbacks++;
    if (i % BATCH_LOG === 0) {
      const dt = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`  ${i}/${TOTAL} (${dt}s)`);
      writeFileSync(OUT, JSON.stringify(levels));
    }
  }

  writeFileSync(OUT, JSON.stringify(levels));

  // Statistics.
  const zoneStats = Array.from({ length: 10 }, () => ({
    pars: [] as number[], patches: 0, seeds: 0, size: 0,
  }));
  const parHist = new Map<number, number>();
  for (let i = 0; i < TOTAL; i++) {
    const lv = levels[i]!;
    const z = Math.floor(i / 100);
    zoneStats[z].pars.push(lv.par);
    zoneStats[z].patches += lv.patches.length;
    zoneStats[z].seeds += lv.seeds.length;
    zoneStats[z].size += lv.w;
    parHist.set(lv.par, (parHist.get(lv.par) ?? 0) + 1);
  }
  console.log('\n=== PETALUNDA CAMPAIGN STATS ===');
  console.log(`generated: ${generated}, verified by replay: ${verified}, fallback pars: ${fallbacks}`);
  console.log(`avg attempts/level: ${(attemptsTotal.n / Math.max(1, generated)).toFixed(1)}`);
  console.log('par histogram:', JSON.stringify([...parHist.entries()].sort((a, b) => a[0] - b[0])));
  zoneStats.forEach((s, z) => {
    const avg = (arr: number[]) => (arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)).toFixed(2);
    console.log(`zone ${z} (${z * 100 + 1}-${z * 100 + 100}): par avg ${avg(s.pars)} min ${Math.min(...s.pars)} max ${Math.max(...s.pars)} | avg patches ${(s.patches / 100).toFixed(1)} seeds ${(s.seeds / 100).toFixed(1)} size ${(s.size / 100).toFixed(1)}`);
  });
  const json = JSON.stringify(levels);
  console.log(`levels.json size: ${(json.length / 1024).toFixed(1)} KB`);
  console.log(`total time: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main();
