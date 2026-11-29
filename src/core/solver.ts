/**
 * Breadth-first optimal solver with compact state encoding.
 * Explores every possible drop point (every cell is a legal epicenter),
 * deduplicates equivalent states and returns the minimum number of drops
 * needed to bloom every patch — the honest "par" of the level.
 */
import type { GameState, LevelDef } from './types.ts';
import { applyRipple, makeHelper } from './rules.ts';

export interface SolveResult {
  /** minimum drops to win; -1 if not found within limits */
  optimal: number;
  /** first epicenter of one optimal line (for hints) */
  firstMove: number;
  /** full epicenter sequence of one optimal line */
  solution: number[];
  nodes: number;
  complete: boolean; // true = search space exhausted (no solution exists)
}

/** Compact encoding of a state. Seed order is PRESERVED (original level
 *  order) because tie-breaking in collision resolution depends on it. */
function encode(state: GameState): Uint8Array {
  const n = state.seeds.length;
  const enc = new Uint8Array(1 + n * 2 + state.patches.length);
  enc[0] = n;
  let k = 1;
  for (const s of state.seeds) {
    enc[k++] = s.alive ? s.pos : 255;
    enc[k++] = s.color;
  }
  for (const p of state.patches) {
    enc[k++] = p.bloomed ? 2 : p.charged ? 1 : 0;
  }
  return enc;
}

function keyOf(enc: Uint8Array): string {
  let s = '';
  for (let i = 0; i < enc.length; i++) s += String.fromCharCode(enc[i]);
  return s;
}

export function solve(
  level: LevelDef,
  start: GameState,
  maxNodes = 220_000,
  maxDepth = 14,
): SolveResult {
  if (start.patches.length > 0 && start.patches.every((p) => p.bloomed)) {
    return { optimal: 0, firstMove: -1, solution: [], nodes: 0, complete: true };
  }
  const helper = makeHelper(level);
  const cells = level.w * level.h;

  type Node = { enc: Uint8Array; parent: number; move: number; drops: number };
  const nodes: Node[] = [{ enc: encode(start), parent: -1, move: -1, drops: start.drops }];
  const seen = new Set<string>([keyOf(nodes[0].enc)]);

  let head = 0;
  let nodesUsed = 1;
  let hitCap = false;

  while (head < nodes.length) {
    const layerEnd = nodes.length;
    while (head < layerEnd) {
      if (nodesUsed >= maxNodes) { hitCap = true; break; }
      const cur = nodes[head];
      const depth = cur.drops - start.drops;
      if (depth >= maxDepth) { head++; continue; }

      // Decode the state once for expansion.
      const dec = decode(cur.enc, level);
      dec.drops = cur.drops;
      for (let cell = 0; cell < cells; cell++) {
        const res = applyRipple(level, dec, cell, helper, false);
        if (res.won) {
          const line: number[] = [cell];
          let idx = head;
          while (idx > 0) {
            line.push(nodes[idx].move);
            idx = nodes[idx].parent;
          }
          line.reverse();
          return {
            optimal: depth + 1,
            firstMove: line[0],
            solution: line,
            nodes: nodesUsed,
            complete: true,
          };
        }
        const enc = encode(res.state);
        const key = keyOf(enc);
        if (!seen.has(key)) {
          seen.add(key);
          nodes.push({ enc, parent: head, move: cell, drops: cur.drops + 1 });
          nodesUsed++;
        }
      }
      head++;
    }
    if (hitCap) break;
  }

  if (!hitCap && head >= nodes.length) {
    return { optimal: -1, firstMove: -1, solution: [], nodes: nodesUsed, complete: true };
  }
  return { optimal: -1, firstMove: -1, solution: [], nodes: nodesUsed, complete: false };
}

/** Rebuild a GameState from its encoding (seed and patch order follow the level). */
function decode(enc: Uint8Array, level: LevelDef): GameState {
  const seedCount = enc[0];
  const seeds: { pos: number; color: number; alive: boolean }[] = [];
  for (let i = 0; i < seedCount; i++) {
    const pos = enc[1 + i * 2];
    const color = enc[2 + i * 2];
    seeds.push({ pos: pos === 255 ? 0 : pos, color, alive: pos !== 255 });
  }
  const patches = level.patches.map(([pos, color, twin], i) => {
    const f = enc[1 + seedCount * 2 + i];
    return { pos, color, twin: twin === 1, charged: f === 1, bloomed: f === 2 };
  });
  return { seeds, patches, drops: 0 };
}
