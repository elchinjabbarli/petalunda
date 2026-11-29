/**
 * Petalunda core data types.
 * A cell is addressed by a single index: i = y * w + x.
 * Colors are small ints (0..3) mapped to petal palettes in the renderer.
 */

/** Immutable level definition (what gets stored in levels.json). */
export interface LevelDef {
  w: number;
  h: number;
  /** static blocker cells */
  rocks: number[];
  /** sticky lily pads — a seed that enters one stops there */
  lilies: number[];
  /** moon glass — a seed standing here is pulled TOWARD the ripple instead of pushed */
  moons: number[];
  /** dye gates: [cellIndex, color] — recolors a seed passing over it */
  dyes: [number, number][];
  /** whirlpools: linked [cellA, cellB] teleport pairs */
  whirls: [number, number][];
  /** seeds: [cellIndex, color] */
  seeds: [number, number][];
  /** patches: [cellIndex, color, twin?] — twin needs two matching landings */
  patches: [number, number, number][];
  /** maximum drops allowed */
  budget: number;
  /** optimal number of drops (3-star target) */
  par: number;
}

/** Mutable play state. */
export interface SeedState {
  pos: number;
  color: number;
  alive: boolean;
}

export interface PatchState {
  pos: number;
  color: number;
  twin: boolean;
  charged: boolean;
  bloomed: boolean;
}

export interface GameState {
  seeds: SeedState[];
  patches: PatchState[];
  drops: number;
}

/** Events emitted while a ripple resolves — consumed by the renderer/audio. */
export type RippleEvent =
  | { type: 'path'; seed: number; cells: number[] }
  | { type: 'teleport'; seed: number; from: number; to: number }
  | { type: 'dye'; seed: number; cell: number; color: number }
  | { type: 'bump'; seed: number; cell: number }
  | { type: 'lily'; seed: number; cell: number }
  | { type: 'charge'; seed: number; cell: number; color: number }
  | { type: 'bloom'; seed: number; cell: number; color: number }
  | { type: 'rest'; seed: number; cell: number };

export interface StepResult {
  state: GameState;
  events: RippleEvent[];
  won: boolean;
  /** seeds that moved during this ripple (indices) */
  movedSeeds: number[];
}

export function initialState(level: LevelDef): GameState {
  return {
    seeds: level.seeds.map(([pos, color]) => ({ pos, color, alive: true })),
    patches: level.patches.map(([pos, color, twin]) => ({
      pos, color, twin: twin === 1, charged: false, bloomed: false,
    })),
    drops: 0,
  };
}

export function cloneState(s: GameState): GameState {
  return {
    seeds: s.seeds.map((x) => ({ ...x })),
    patches: s.patches.map((x) => ({ ...x })),
    drops: s.drops,
  };
}
