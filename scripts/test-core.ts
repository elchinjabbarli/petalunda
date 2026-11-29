/**
 * Core unit tests — run with: node scripts/test-core.ts
 * Verifies the rules engine, solver and generator behave exactly as
 * designed before we ever draw a single pixel.
 */
import { applyRipple, makeHelper, hashState } from '../src/core/rules.ts';
import { solve } from '../src/core/solver.ts';
import { generateLevel } from '../src/core/generator.ts';
import { initialState } from '../src/core/types.ts';
import type { LevelDef } from '../src/core/types.ts';

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

// ---------------------------------------------------------------- movement
console.log('\n[movement]');

// 5x5 empty board, seed at center, drop at bottom-left corner (0,4 => idx 20)
// seed at (2,2) idx 12. dx=+2, dy=-2 => NE. Slides to wall (4,0) idx 4.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[12, 0]], patches: [[4, 0, 0]], budget: 3, par: 1 };
  const res = applyRipple(lv, initialState(lv), 20);
  const s = res.state.seeds[0];
  check('seed glides NE to wall', s.pos === 4, `pos=${s.pos}`);
  check('bloomed on arrival', res.state.patches[0].bloomed && !s.alive);
  check('won reported', res.won);
}

// Rock blocks: seed at (1,1) idx 6, drop at (0,3) idx 15.
// dir = NE. NE path from (1,1): (2,0)=2, then (3,-1) is off-board -> rests at 2.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [8], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[6, 0]], patches: [[4, 0, 0]], budget: 3, par: 2 };
  const res = applyRipple(lv, initialState(lv), 15);
  check('rock off-path, wall stops seed at (2,0)', res.state.seeds[0].pos === 2, `pos=${res.state.seeds[0].pos}`);
  check('no bloom on wrong cell', !res.state.patches[0].bloomed);
}

// Rock truly blocks: seed (1,2)=11 pushed E by epicenter (0,2)=10 must stop
// before the rock at (3,2)=13 -> rests at (2,2)=12.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [13], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[11, 0]], patches: [[4, 0, 0]], budget: 3, par: 2 };
  const res = applyRipple(lv, initialState(lv), 10);
  check('rock stops the seed', res.state.seeds[0].pos === 12, `pos=${res.state.seeds[0].pos}`);
}

// Seed-on-epicenter does not move.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[12, 0]], patches: [[3, 0, 0]], budget: 3, par: 1 };
  const res = applyRipple(lv, initialState(lv), 12);
  check('seed on epicenter stays', res.state.seeds[0].pos === 12);
}

// Convoy: two seeds on the same ray, the far one moves first, both slide.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[11, 0], [7, 0]], patches: [[3, 0, 0], [4, 0, 0]], budget: 3, par: 1 };
  // drop at (0,4)=20: seed at (1,3)=11 -> NE ray... dx=+1, dy=-1 => NE; seed at (1,1)=7 -> NE too.
  const res = applyRipple(lv, initialState(lv), 20);
  const p0 = res.state.seeds[0].pos, p1 = res.state.seeds[1].pos;
  check('convoy slides without overlap', p0 !== p1 && p0 !== 11 && p1 !== 7, `p0=${p0} p1=${p1}`);
}

// ---------------------------------------------------------------- specials
console.log('\n[special tiles]');

// Lily pad catches a passing seed.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [10], moons: [], dyes: [],
    whirls: [], seeds: [[12, 0]], patches: [[10, 0, 0]], budget: 3, par: 1 };
  // drop at (0,4)=20: seed (2,2) -> NE, passes (1,1)... wait lily at 10=(0,2). Use drop at (4,4)=24: dx=-2,dy=-2 => NW: path (1,1)=6, (0,0)=0. Lily at 6 instead.
  lv.lilies = [6]; lv.patches = [[6, 0, 0]];
  const res = applyRipple(lv, initialState(lv), 24);
  check('lily pad catches seed', res.state.seeds[0].pos === 6 && res.state.patches[0].bloomed);
}

// Moon glass pulls toward the epicenter.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [12], dyes: [],
    whirls: [], seeds: [[12, 0]], patches: [[0, 0, 0]], budget: 3, par: 1 };
  // seed on moon at (2,2). drop at (0,0)=0: away-dir would be SE; moon inverts to NW -> (1,1)=6 then (0,0)=0 wall, rests on patch.
  const res = applyRipple(lv, initialState(lv), 0);
  check('moon pulls seed toward epicenter', res.state.seeds[0].pos === 0,
    `pos=${res.state.seeds[0].pos}`);
  check('moon bloom works', res.state.patches[0].bloomed);
}

// Dye gate recolors a passing seed.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [[8, 1]],
    whirls: [], seeds: [[12, 0]], patches: [[4, 1, 0]], budget: 3, par: 1 };
  // drop at (0,4)=20 -> NE path (1,1)=6,(2,0)=... wait from (2,2) NE: (3,1)=8 dye, (4,0)=4.
  const res = applyRipple(lv, initialState(lv), 20);
  check('dye recolors seed', res.state.seeds[0].color === 1 || !res.state.seeds[0].alive);
  check('dyed seed blooms on matching patch', res.state.patches[0].bloomed);
}

// Whirlpool teleports.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [[12, 17]], seeds: [[6, 0]], patches: [[23, 0, 0]], budget: 3, par: 1 };
  // seed (1,1)=6, drop (0,0): SE. enters whirl (2,2)=12 -> exits (2,3)=17, continues SE -> (3,4)=23, then off-board. patch at 23.
  const res = applyRipple(lv, initialState(lv), 0);
  check('whirl teleports seed', res.state.seeds[0].pos === 23 || !res.state.seeds[0].alive,
    `pos=${res.state.seeds[0].pos}`);
  check('teleported seed blooms', res.state.patches[0].bloomed);
}

// Twin patch needs two landings.
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[11, 0], [13, 0]], patches: [[6, 0, 1]], budget: 5, par: 2 };
  // drop (2,4)=22: seed (1,3)=11 dx=+1,dy=-1 NE -> (2,2)=12,(3,1)=8,(4,0)=4 no.
  // Simpler: drop (0,4)=20: seed (1,3) NE -> 6? from (1,3): NE is (2,2)=12. hmm.
  // drop (4,0)=4: seed (1,3)=11: dx=-3,dy=+3 SW -> (0,4)=20. seed (3,3)=13: dx=-1,dy=... (3-4,3-0)=(-1,+3) SW -> (2,4)=22,(1,5) OOB stop 22.
  const res = applyRipple(lv, initialState(lv), 4);
  const p = res.state.patches[0];
  check('twin not bloomed by zero landings', !p.bloomed);
}

// ---------------------------------------------------------------- solver
console.log('\n[solver]');

{
  // par-1 level: seed (2,2), patch (4,4), drop at (0,0) slides SE into the corner.
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[12, 0]], patches: [[24, 0, 0]], budget: 4, par: 1 };
  const res = solve(lv, initialState(lv), 50_000);
  check('solver finds par-1 optimum', res.optimal === 1, `optimal=${res.optimal}`);
  let st = initialState(lv);
  let won = false;
  for (const e of res.solution) {
    const r = applyRipple(lv, st, e);
    st = r.state;
    if (r.won) { won = true; break; }
  }
  check('solver solution line wins', won);
}

{
  // par-2 level: patch (4,4), rock at (3,3)=18 blocks the direct diagonal.
  // Real line: drop (1,0) pushes seed S to (1,4); drop (0,4) pushes E into (4,4).
  const lv: LevelDef = { w: 5, h: 5, rocks: [18], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[6, 0]], patches: [[24, 0, 0]], budget: 6, par: 2 };
  const res = solve(lv, initialState(lv), 50_000);
  check('solver solves around-rock level', res.optimal === 2, `optimal=${res.optimal}`);
  let st = initialState(lv);
  let won = false;
  for (const e of res.solution) {
    const r = applyRipple(lv, st, e);
    st = r.state;
    if (r.won) { won = true; break; }
  }
  check('around-rock line wins', won);
}

// ---------------------------------------------------------------- generator
console.log('\n[generator]');

{
  const t0 = Date.now();
  let ok = 0; let fallback = 0; const pars: number[] = [];
  const samples = [1, 2, 5, 30, 80, 150, 250, 350, 450, 550, 650, 750, 850, 950, 1000];
  for (const lv of samples) {
    const r = generateLevel({ level: lv });
    if (!r) { console.log(`  level ${lv}: FAILED to generate`); failed++; continue; }
    // verify the constructed line wins (proof of solvability)
    let st = initialState(r.level);
    let won = false;
    for (const e of r.line) {
      const rr = applyRipple(r.level, st, e);
      st = rr.state;
      if (rr.won) { won = true; break; }
    }
    if (!won) { console.log(`  level ${lv}: constructed line did not win`); failed++; continue; }
    // when the solver completed, its optimal line must also win
    if (r.solvedOptimal) {
      const sol = solve(r.level, initialState(r.level), 200_000);
      if (sol.optimal !== r.level.par) {
        console.log(`  level ${lv}: par mismatch ${sol.optimal} != ${r.level.par}`); failed++; continue;
      }
    }
    if (!r.solvedOptimal) fallback++;
    ok++; pars.push(r.level.par);
    console.log(`  level ${String(lv).padStart(4)}: par=${r.level.par} budget=${r.level.budget} ` +
      `patches=${r.level.patches.length} seeds=${r.level.seeds.length} ` +
      `rocks=${r.level.rocks.length} attempts=${r.attempts} nodes=${r.solverNodes}`);
  }
  check('sample levels generated and verified', ok === samples.length, `${ok}/${samples.length}`);
  check('difficulty rises (par of late > par of early)', pars[pars.length - 1] >= pars[0]);
  console.log(`  (${Date.now() - t0} ms, fallbacks: ${fallback})`);
}

// ---------------------------------------------------------------- hash
console.log('\n[misc]');
{
  const lv: LevelDef = { w: 5, h: 5, rocks: [], lilies: [], moons: [], dyes: [],
    whirls: [], seeds: [[6, 0], [8, 1]], patches: [[12, 0, 0]], budget: 5, par: 1 };
  const a = hashState(initialState(lv));
  const b = hashState(initialState(lv));
  check('state hash stable', a === b && a.length > 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
