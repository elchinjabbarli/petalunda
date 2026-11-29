/**
 * Petalunda rules engine — the single authoritative simulation used by the
 * game, the solver and the level generator, so what you see is always what
 * the mathematics guarantees.
 *
 * THE ONE RULE OF PETALUNDA:
 * Tap a cell to drop a dew pebble there. A ripple expands and every seed
 * glides along the compass ray that points AWAY from the impact — eight
 * possible directions — until something stops it. Seeds that come to rest
 * on a soil patch of their own color bloom. Bloom every patch to win.
 */
import type {
  GameState, LevelDef, RippleEvent, StepResult, SeedState,
} from './types.ts';
import { cloneState } from './types.ts';

/** 8 compass directions, index order: N NE E SE S SW W NW */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

const EMPTY_EVENTS: RippleEvent[] = [];

const SIGN = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** Compass direction index from (ex,ey) to (sx,sy); -1 when same cell. */
export function compassFrom(ex: number, ey: number, sx: number, sy: number): number {
  const dx = SIGN(sx - ex);
  const dy = SIGN(sy - ey);
  if (dx === 0 && dy === 0) return -1;
  for (let i = 0; i < 8; i++) {
    if (DIRS[i][0] === dx && DIRS[i][1] === dy) return i;
  }
  return -1; // unreachable
}

const MAX_SUBSTEPS = 96;

interface Helper {
  w: number;
  h: number;
  rocks: Set<number>;
  lilies: Set<number>;
  moons: Set<number>;
  dyes: Map<number, number>;
  whirlOf: Map<number, number>; // cell -> partner cell
}

export function makeHelper(level: LevelDef): Helper {
  const rocks = new Set(level.rocks);
  const lilies = new Set(level.lilies);
  const moons = new Set(level.moons);
  const dyes = new Map<number, number>();
  for (const [cell, color] of level.dyes) dyes.set(cell, color);
  const whirlOf = new Map<number, number>();
  for (const [a, b] of level.whirls) {
    whirlOf.set(a, b);
    whirlOf.set(b, a);
  }
  return { w: level.w, h: level.h, rocks, lilies, moons, dyes, whirlOf };
}

/**
 * Apply one ripple (one drop of the dew pebble) at `epicenter`.
 * Pure function: returns a new state, never mutates the input.
 */
export function applyRipple(
  level: LevelDef,
  state: GameState,
  epicenter: number,
  helper?: Helper | null,
  collectEvents = true,
): StepResult {
  const hp = helper ?? makeHelper(level);
  const next = cloneState(state);
  const events: RippleEvent[] = collectEvents ? [] : EMPTY_EVENTS;
  const movedSeeds: number[] = [];

  const { w, h } = hp;
  const ex = epicenter % w;
  const ey = Math.floor(epicenter / w);

  // Occupancy: rocks + live seed positions.
  const occ = new Map<number, number>(); // cell -> seed index
  for (const r of hp.rocks) occ.set(r, -1);
  next.seeds.forEach((s, i) => {
    if (s.alive) occ.set(s.pos, i);
  });

  // Assign each live seed a direction and its processing order:
  // farthest from the epicenter first (stable, deterministic).
  interface Mover {
    idx: number;
    dir: number;       // -1 = does not move
    dist: number;      // chebyshev distance at ripple start
    active: boolean;
    path: number[];
    usedWhirls: Set<number>;
    startPos: number;
  }
  const movers: Mover[] = [];
  next.seeds.forEach((s: SeedState, i: number) => {
    if (!s.alive) return;
    const sx = s.pos % w;
    const sy = Math.floor(s.pos / w);
    let dir = compassFrom(ex, ey, sx, sy);
    if (hp.moons.has(s.pos)) dir = dir === -1 ? -1 : (dir + 4) % 8; // pulled inward
    const dist = Math.max(Math.abs(sx - ex), Math.abs(sy - ey));
    movers.push({
      idx: i, dir, dist, active: dir !== -1, path: [s.pos],
      usedWhirls: new Set(), startPos: s.pos,
    });
  });
  movers.sort((a, b) => (b.dist - a.dist) || (a.idx - b.idx));

  const isActive = (i: number) => {
    const m = movers.find((x) => x.idx === i);
    return m ? m.active : false;
  };

  // Substep simulation: every still-active seed advances one cell per
  // substep (in order) until a full substep moves nothing.
  for (let sub = 0; sub < MAX_SUBSTEPS; sub++) {
    let moved = false;
    for (const m of movers) {
      if (!m.active) continue;
      const s = next.seeds[m.idx];
      const d = DIRS[m.dir];
      const cx = s.pos % w;
      const cy = Math.floor(s.pos / w);
      const nx = cx + d[0];
      const ny = cy + d[1];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) {
        m.active = false; // wall
        if (collectEvents) events.push({ type: 'bump', seed: m.idx, cell: s.pos });
        continue;
      }
      const nCell = ny * w + nx;
      const blocker = occ.get(nCell);
      if (blocker !== undefined) {
        if (blocker === -1 || !isActive(blocker)) {
          m.active = false; // rock or settled seed
          if (collectEvents) events.push({ type: 'bump', seed: m.idx, cell: s.pos });
        }
        // blocker may still move: stay active and retry next substep
        continue;
      }
      // Step into the cell.
      occ.delete(s.pos);
      s.pos = nCell;
      occ.set(nCell, m.idx);
      m.path.push(nCell);
      moved = true;
      if (!movedSeeds.includes(m.idx)) movedSeeds.push(m.idx);

      // Whirlpool?
      const partner = hp.whirlOf.get(nCell);
      if (partner !== undefined && !m.usedWhirls.has(nCell) && partner !== nCell) {
        const pBlocker = occ.get(partner);
        if (pBlocker === undefined) {
          occ.delete(nCell);
          s.pos = partner;
          occ.set(partner, m.idx);
          m.path.push(partner);
          m.usedWhirls.add(nCell);
          m.usedWhirls.add(partner);
          if (collectEvents) events.push({ type: 'teleport', seed: m.idx, from: nCell, to: partner });
          if (hp.lilies.has(partner)) {
            m.active = false;
            if (collectEvents) events.push({ type: 'lily', seed: m.idx, cell: partner });
          }
          const dyeC = hp.dyes.get(partner);
          if (dyeC !== undefined && dyeC !== s.color) {
            s.color = dyeC;
            if (collectEvents) events.push({ type: 'dye', seed: m.idx, cell: partner, color: dyeC });
          }
        } else {
          // exit blocked: rest on the whirlpool itself
          m.active = false;
        }
        continue;
      }
      // Lily pad stops the seed.
      if (hp.lilies.has(nCell)) {
        m.active = false;
        if (collectEvents) events.push({ type: 'lily', seed: m.idx, cell: nCell });
        continue;
      }
      // Dye gate recolors while passing.
      const dyeColor = hp.dyes.get(nCell);
      if (dyeColor !== undefined && dyeColor !== s.color) {
        s.color = dyeColor;
        if (collectEvents) events.push({ type: 'dye', seed: m.idx, cell: nCell, color: dyeColor });
      }
    }
    if (!moved) break;
  }
  for (const m of movers) m.active = false;

  // Record paths for the renderer.
  if (collectEvents) {
    for (const m of movers) {
      if (m.path.length > 1) {
        events.push({ type: 'path', seed: m.idx, cells: m.path });
      }
    }
  }

  // Bloom phase.
  const patchAt = new Map<number, number>();
  next.patches.forEach((p, i) => patchAt.set(p.pos, i));
  for (const m of movers) {
    const s = next.seeds[m.idx];
    if (!s.alive) continue;
    const pi = patchAt.get(s.pos);
    if (pi === undefined) continue;
    const p = next.patches[pi];
    if (p.bloomed) continue;
    if (p.color === s.color) {
      if (p.twin && !p.charged) {
        p.charged = true;
        s.alive = false;
        if (collectEvents) events.push({ type: 'charge', seed: m.idx, cell: s.pos, color: p.color });
      } else {
        p.bloomed = true;
        s.alive = false;
        if (collectEvents) events.push({ type: 'bloom', seed: m.idx, cell: s.pos, color: p.color });
      }
    } else {
      if (collectEvents) events.push({ type: 'rest', seed: m.idx, cell: s.pos });
    }
  }

  next.drops += 1;
  const won = next.patches.length > 0 && next.patches.every((p) => p.bloomed);
  return { state: next, events, won, movedSeeds };
}

/** True when every patch is bloomed. */
export function isWon(state: GameState): boolean {
  return state.patches.length > 0 && state.patches.every((p) => p.bloomed);
}

/** Compact canonical hash of a state (for the solver). */
export function hashState(state: GameState): string {
  const seedParts = state.seeds
    .filter((s) => s.alive)
    .map((s) => s.pos * 4 + s.color)
    .sort((a, b) => a - b);
  const patchParts = state.patches.map((p) =>
    p.bloomed ? '2' : p.charged ? '1' : '0',
  );
  return seedParts.join(',') + '|' + patchParts.join('');
}
