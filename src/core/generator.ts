/**
 * Level generator — the machine that grows a thousand gardens.
 *
 * Method: constructive play. We invent a pond, drop a random sequence of
 * dew pebbles, and wherever a seed comes to rest we are allowed to declare
 * that cell a flower patch of the seed's color. Because the patch is born
 * exactly where a seed can rest, the played sequence is by construction a
 * solution. We then re-validate the whole line under real rules and run an
 * optimal solver to obtain the honest "par" for the level.
 */
import { Rng, hashString } from '../rng.ts';
import type { LevelDef, GameState } from './types.ts';
import { applyRipple, makeHelper } from './rules.ts';
import { solve } from './solver.ts';
import { difficultyFor, type DiffParams } from './difficulty.ts';

export interface GenOptions {
  /** level number 1..1000 (deterministic seed) or a raw custom seed */
  level: number;
  seed?: number;
  params?: DiffParams;
  /** solver node budget */
  maxNodes?: number;
  /** RNG salt for endless mode variety */
  salt?: string;
}

export interface GenResult {
  level: LevelDef;
  attempts: number;
  solverNodes: number;
  solvedOptimal: boolean; // false when par fell back to constructed length
  /** the constructed winning epicenter line (proof of solvability) */
  line: number[];
}

const PLAIN = 0;

interface BoardData {
  w: number; h: number;
  cellKind: Uint8Array; // 0 plain, 1 rock, 2 lily, 3 moon, 4 dye, 5 whirl
  dyeColor: Map<number, number>;
  whirlPairs: [number, number][];
}

function tryBuildBoard(rng: Rng, p: DiffParams): BoardData | null {
  const w = p.w, h = p.h;
  const n = w * h;
  const cellKind = new Uint8Array(n);
  const dyeColor = new Map<number, number>();
  const whirlPairs: [number, number][] = [];
  const cells = Array.from({ length: n }, (_, i) => i);
  rng.shuffle(cells);

  const maxRocks = Math.floor(n * 0.28);
  const rocks = Math.min(p.rockCount, maxRocks);
  let ci = 0;
  const take = () => cells[ci++];

  for (let i = 0; i < rocks; i++) cellKind[take()] = 1;

  for (let i = 0; i < p.lilyCount; i++) cellKind[take()] = 2;
  for (let i = 0; i < p.moonCount; i++) cellKind[take()] = 3;
  for (let i = 0; i < p.dyeCount; i++) {
    const c = take();
    cellKind[c] = 4;
    dyeColor.set(c, rng.int(p.colors));
  }
  for (let i = 0; i < p.whirlPairs; i++) {
    const a = take();
    const b = take();
    if (a === undefined || b === undefined) return null;
    cellKind[a] = 5;
    cellKind[b] = 5;
    whirlPairs.push([a, b]);
  }

  // 8-way connectivity of walkable cells — no orphan islands.
  const walkable = (c: number) => cellKind[c] !== 1;
  const start = Array.from({ length: n }, (_, i) => i).find(walkable);
  if (start === undefined) return null;
  const seen = new Uint8Array(n);
  const stack = [start];
  seen[start] = 1;
  let reach = 0;
  while (stack.length) {
    const c = stack.pop()!;
    reach++;
    const cx = c % w, cy = (c / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nc = ny * w + nx;
        if (!seen[nc] && walkable(nc)) { seen[nc] = 1; stack.push(nc); }
      }
    }
  }
  const totalWalkable = n - rocks;
  if (reach !== totalWalkable) return null;
  return { w, h, cellKind, dyeColor, whirlPairs };
}

function boardToLevel(b: BoardData, p: DiffParams, rng: Rng): {
  level: LevelDef; freePlain: number[];
} {
  const { w, h, cellKind, dyeColor, whirlPairs } = b;
  const rocks: number[] = [], lilies: number[] = [], moons: number[] = [];
  const dyes: [number, number][] = [];
  for (let i = 0; i < cellKind.length; i++) {
    const k = cellKind[i];
    if (k === 1) rocks.push(i);
    else if (k === 2) lilies.push(i);
    else if (k === 3) moons.push(i);
    else if (k === 4) dyes.push([i, dyeColor.get(i)!]);
  }
  // Seeds on plain cells only, colors spread as evenly as possible.
  // Seeds on plain non-corner cells only (a corner seed can never leave
  // the corner — every flee direction points off the board), colors spread
  // as evenly as possible.
  const freePlain: number[] = [];
  for (let i = 0; i < cellKind.length; i++) {
    if (cellKind[i] !== PLAIN) continue;
    const x = i % w, y = (i / w) | 0;
    const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
    if (!corner) freePlain.push(i);
  }
  rng.shuffle(freePlain);
  const seeds: [number, number][] = [];
  for (let i = 0; i < p.seedCount && i < freePlain.length; i++) {
    seeds.push([freePlain.pop()!, i % p.colors]);
  }
  rng.shuffle(seeds);
  return {
    level: {
      w, h, rocks, lilies, moons, dyes, whirls: whirlPairs,
      seeds, patches: [], budget: 0, par: 0,
    },
    freePlain,
  };
}

/** One constructive attempt. Returns null when the attempt fails. */
function attempt(rng: Rng, p: DiffParams): { def: LevelDef; epicenters: number[] } | null {
  const board = tryBuildBoard(rng, p);
  if (!board) return null;
  const { level, freePlain } = boardToLevel(board, p, rng);
  const plainSet = new Set(freePlain);
  const n = p.w * p.h;

  const state: GameState = {
    seeds: level.seeds.map(([pos, color]) => ({ pos, color, alive: true })),
    patches: [],
    drops: 0,
  };
  const declared: [number, number, number][] = []; // pos, color, twin
  const declaredSet = new Set<number>();
  const helper = makeHelper(level);
  const epicenters: number[] = [];
  const movedEver = new Array(level.seeds.length).fill(false);

  const L = Math.max(1, p.targetLen);
  for (let drop = 1; drop <= L; drop++) {
    const epi = rng.int(n);
    epicenters.push(epi);
    const res = applyRipple(level, state, epi, helper);

    for (const mi of res.movedSeeds) movedEver[mi] = true;

    // Adopt the outcome. applyRipple already performed the bloom phase
    // against every patch declared so far (twins charge and complete on
    // their own inside the simulation).
    state.seeds = res.state.seeds;
    state.drops = res.state.drops;

    // Declare new patches under resting seeds.
    const isLast = drop === L;
    for (let si = 0; si < state.seeds.length; si++) {
      const s = state.seeds[si];
      if (!s.alive) continue;
      if (!plainSet.has(s.pos) || declaredSet.has(s.pos)) continue;
      if (!movedEver[si] && s.pos === level.seeds[si][0]) {
        continue; // never plant a freebie patch under a seed that never moved
      }
      const declare = isLast ? true : rng.chance(0.45);
      if (!declare) continue;
      const twin = p.twinChance > 0 && rng.chance(p.twinChance) &&
        state.seeds.some((o, oi) => oi !== si && o.alive && o.color === s.color);
      declared.push([s.pos, s.color, twin ? 1 : 0]);
      declaredSet.add(s.pos);
      state.patches.push({
        pos: s.pos, color: s.color, twin, charged: twin, bloomed: !twin,
      });
      s.alive = false; // absorbed by its own flower
    }
  }

  // Quality gates.
  if (declared.length === 0) return null;
  const leftover = state.seeds.filter((s) => s.alive).length;
  if (leftover > p.decoyMax) return null;
  for (const pp of state.patches) {
    if (pp.twin && !pp.bloomed) return null; // twin never completed
  }

  // Freeze the level with fresh (unsolved) patches.
  const def: LevelDef = {
    ...level,
    patches: declared.map(([pos, color, twin]) => [pos, color, twin] as [number, number, number]),
  };

  // Validate the constructed line under real rules.
  const helper2 = makeHelper(def);
  let vState: GameState = {
    seeds: def.seeds.map(([pos, color]) => ({ pos, color, alive: true })),
    patches: def.patches.map(([pos, color, twin]) => ({
      pos, color, twin: twin === 1, charged: false, bloomed: false,
    })),
    drops: 0,
  };
  for (const epi of epicenters) {
    const r = applyRipple(def, vState, epi, helper2);
    vState = r.state;
    if (r.won) break;
  }
  if (!vState.patches.every((pp) => pp.bloomed)) return null;

  return { def, epicenters };
}

export function generateLevel(opts: GenOptions): GenResult | null {
  const p0 = opts.params ?? difficultyFor(opts.level);
  // A resting seed without a matching flower is natural puzzle texture;
  // allow at least one decoy once several seeds are in play.
  const p: DiffParams = p0.seedCount >= 3
    ? { ...p0, decoyMax: Math.max(1, p0.decoyMax) }
    : p0;
  const seed = opts.seed ?? hashString(`petalunda:${opts.level}:${opts.salt ?? 'v1'}`);
  const rng = new Rng(seed);
  const maxAttempts = 400;

  for (let a = 1; a <= maxAttempts; a++) {
    const built = attempt(rng, p);
    if (!built) continue;
    const def = built.def;

    // Honest par via the optimal solver.
    const start = {
      seeds: def.seeds.map(([pos, color]) => ({ pos, color, alive: true })),
      patches: def.patches.map(([pos, color, twin]) => ({
        pos, color, twin: twin === 1, charged: false, bloomed: false,
      })),
      drops: 0,
    };
    const res = solve(def, start, opts.maxNodes ?? 200_000, 14);
    if (res.optimal === -1) {
      if (res.complete) continue; // genuinely unsolvable (should not happen)
      // Search too large: fall back to the constructed line length.
      if (p.targetLen < p.minPar) continue;
      def.par = p.targetLen;
      def.budget = def.par + p.slack;
      return { level: def, attempts: a, solverNodes: res.nodes, solvedOptimal: false, line: built.epicenters };
    }
    if (res.optimal < p.minPar) continue; // too trivial for this stage
    def.par = res.optimal;
    def.budget = def.par + p.slack;
    return { level: def, attempts: a, solverNodes: res.nodes, solvedOptimal: true, line: built.epicenters };
  }
  return null;
}

/** Endless mode: a fresh garden every time, difficulty scaling with streak. */
export function generateEndless(streak: number, salt: number): GenResult | null {
  const fakeLevel = Math.max(20, Math.min(1000, 40 + streak * 7));
  return generateLevel({
    level: fakeLevel,
    seed: hashString(`endless:${salt}:${streak}`),
    maxNodes: 90_000,
  });
}
