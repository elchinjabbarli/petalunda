/**
 * Difficulty profile — the invisible hand that makes level 1 a lullaby and
 * level 1000 a chess match. Ten gardens (zones) of one hundred levels each,
 * every zone introducing one new idea, every parameter easing upward inside
 * the zone. This single function defines the shape of the whole journey.
 */
export interface DiffParams {
  w: number;
  h: number;
  seedCount: number;
  colors: number;
  rockCount: number;
  lilyCount: number;
  moonCount: number;
  dyeCount: number;
  whirlPairs: number;
  twinChance: number;
  decoyMax: number;
  targetLen: number;
  slack: number;
  /** minimum acceptable par — keeps late-game levels from collapsing to trivial */
  minPar: number;
  /** zone index 0..9 */
  zone: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function difficultyFor(level: number): DiffParams {
  const lv = Math.max(1, Math.min(1000, Math.floor(level)));
  const zone = Math.min(9, Math.floor((lv - 1) / 100));
  const t = ((lv - 1) % 100) / 99; // 0..1 inside the zone

  // Hand-tuned opening — the first minutes must teach, not test.
  if (lv === 1) {
    return { w: 5, h: 5, seedCount: 1, colors: 1, rockCount: 0, lilyCount: 0,
      moonCount: 0, dyeCount: 0, whirlPairs: 0, twinChance: 0, decoyMax: 0,
      targetLen: 1, slack: 3, minPar: 1, zone: 0 };
  }
  if (lv <= 3) {
    return { w: 5, h: 5, seedCount: 1, colors: 1, rockCount: 0, lilyCount: 0,
      moonCount: 0, dyeCount: 0, whirlPairs: 0, twinChance: 0, decoyMax: 0,
      targetLen: 2, slack: 3, minPar: 1, zone: 0 };
  }
  if (lv <= 6) {
    return { w: 5, h: 5, seedCount: 2, colors: 1, rockCount: Math.round(t * 2),
      lilyCount: 0, moonCount: 0, dyeCount: 0, whirlPairs: 0, twinChance: 0,
      decoyMax: 0, targetLen: 3, slack: 3, minPar: 1, zone: 0 };
  }

  switch (zone) {
    case 0: // 1-100 — first garden: pure ripples, rocks arrive gently
      return {
        w: 5, h: 5,
        seedCount: 1 + Math.round(lerp(1, 2, t)),
        colors: t < 0.45 ? 1 : 2,
        rockCount: Math.round(lerp(2, 5, t)),
        lilyCount: 0, moonCount: 0, dyeCount: 0, whirlPairs: 0,
        twinChance: 0, decoyMax: t > 0.7 ? 1 : 0,
        targetLen: Math.round(lerp(2, 5, t)), slack: 3, minPar: 1, zone,
      };
    case 1: // 101-200 — wider pond, decoy seeds
      return {
        w: 6, h: 6,
        seedCount: 3 + (t > 0.5 ? 1 : 0),
        colors: t < 0.5 ? 2 : 3,
        rockCount: Math.round(lerp(3, 7, t)),
        lilyCount: 0, moonCount: 0, dyeCount: 0, whirlPairs: 0,
        twinChance: 0, decoyMax: 1,
        targetLen: Math.round(lerp(3, 6, t)), slack: 3, minPar: 2, zone,
      };
    case 2: // 201-300 — lily pads teach precision stops
      return {
        w: 6, h: 6,
        seedCount: 3 + (t > 0.4 ? 1 : 0),
        colors: 3,
        rockCount: Math.round(lerp(4, 8, t)),
        lilyCount: 1 + Math.round(t * 2),
        moonCount: 0, dyeCount: 0, whirlPairs: 0,
        twinChance: 0, decoyMax: 1,
        targetLen: Math.round(lerp(3, 6, t)), slack: 3, minPar: 2, zone,
      };
    case 3: // 301-400 — twin flowers need two visits
      return {
        w: 6, h: 6,
        seedCount: 4,
        colors: 3,
        rockCount: Math.round(lerp(4, 8, t)),
        lilyCount: 1 + Math.round(t * 2),
        moonCount: 0, dyeCount: 0, whirlPairs: 0,
        twinChance: 0.22, decoyMax: 1,
        targetLen: Math.round(lerp(4, 6, t)), slack: 3, minPar: 2, zone,
      };
    case 4: // 401-500 — dye gates rewrite colors mid-flight
      return {
        w: t > 0.5 ? 7 : 6, h: t > 0.5 ? 7 : 6,
        seedCount: 4,
        colors: 3,
        rockCount: Math.round(lerp(5, 9, t)),
        lilyCount: 1 + Math.round(t * 2),
        moonCount: 0,
        dyeCount: 1 + (t > 0.5 ? 1 : 0),
        whirlPairs: 0,
        twinChance: 0.2, decoyMax: 1,
        targetLen: Math.round(lerp(5, 7, t)), slack: 2, minPar: 3, zone,
      };
    case 5: // 501-600 — moon glass pulls instead of pushes
      return {
        w: 7, h: 7,
        seedCount: 4 + (t > 0.6 ? 1 : 0),
        colors: 3,
        rockCount: Math.round(lerp(6, 10, t)),
        lilyCount: 2,
        moonCount: 1 + Math.round(t * 2),
        dyeCount: 1,
        whirlPairs: 0,
        twinChance: 0.2, decoyMax: 1,
        targetLen: Math.round(lerp(5, 7, t)), slack: 2, minPar: 3, zone,
      };
    case 6: // 601-700 — whirlpools bend space
      return {
        w: 7, h: 7,
        seedCount: 4 + (t > 0.4 ? 1 : 0),
        colors: t < 0.5 ? 3 : 4,
        rockCount: Math.round(lerp(6, 11, t)),
        lilyCount: 2,
        moonCount: 1 + Math.round(t * 2),
        dyeCount: 1 + (t > 0.7 ? 1 : 0),
        whirlPairs: 1,
        twinChance: 0.18, decoyMax: 2,
        targetLen: Math.round(lerp(5, 8, t)), slack: 2, minPar: 3, zone,
      };
    case 7: // 701-800 — the great lake: 8x8, everything at once
      return {
        w: t > 0.3 ? 8 : 7, h: t > 0.3 ? 8 : 7,
        seedCount: 5,
        colors: 4,
        rockCount: Math.round(lerp(8, 13, t)),
        lilyCount: 2 + Math.round(t),
        moonCount: 2 + Math.round(t),
        dyeCount: 2,
        whirlPairs: 1,
        twinChance: 0.18, decoyMax: 2,
        targetLen: Math.round(lerp(6, 8, t)), slack: 2, minPar: 3, zone,
      };
    case 8: // 801-900 — storms: tight budgets
      return {
        w: 8, h: 8,
        seedCount: 5,
        colors: 4,
        rockCount: Math.round(lerp(10, 14, t)),
        lilyCount: 2 + Math.round(t),
        moonCount: 2 + Math.round(t * 2),
        dyeCount: 2,
        whirlPairs: 1 + (t > 0.6 ? 1 : 0),
        twinChance: 0.18, decoyMax: 2,
        targetLen: Math.round(lerp(7, 9, t)), slack: 1, minPar: 3, zone,
      };
    default: // 901-1000 — master garden
      return {
        w: 8, h: 8,
        seedCount: 5,
        colors: 4,
        rockCount: Math.round(lerp(12, 15, t)),
        lilyCount: 3,
        moonCount: 3,
        dyeCount: 2 + (t > 0.5 ? 1 : 0),
        whirlPairs: 1 + (t > 0.4 ? 1 : 0),
        twinChance: 0.2, decoyMax: 2,
        targetLen: Math.round(lerp(7, 9, t)), slack: 1, minPar: 4, zone,
      };
  }
}

/** Difficulty label key (i18n) for a zone. */
export function zoneNameKey(zone: number): string {
  return `zone${Math.max(0, Math.min(9, zone))}`;
}
