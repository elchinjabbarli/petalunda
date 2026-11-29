/**
 * Save state — everything the player earns and prefers, kept in
 * localStorage. Versioned so future updates can migrate.
 */
import type { LangCode } from './i18n/strings.ts';

const KEY = 'petalunda_save_v1';

export interface Settings {
  sfx: boolean;
  music: boolean;
  haptics: boolean;
  lang: LangCode | 'auto';
}

export interface SaveData {
  version: 1;
  /** highest unlocked level (1-based) */
  unlocked: number;
  /** stars per level number */
  stars: Record<number, number>;
  /** soft currency */
  petals: number;
  endlessBest: number;
  settings: Settings;
  /** owned seed skins */
  skins: number[];
  skin: number;
  /** stats */
  totalBlooms: number;
  totalDrops: number;
}

const DEFAULT: SaveData = {
  version: 1,
  unlocked: 1,
  stars: {},
  petals: 60,
  endlessBest: 0,
  settings: { sfx: true, music: true, haptics: true, lang: 'auto' },
  skins: [0],
  skin: 0,
  totalBlooms: 0,
  totalDrops: 0,
};

let data: SaveData = load();

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT };
    const parsed = JSON.parse(raw) as SaveData;
    return {
      ...DEFAULT,
      ...parsed,
      settings: { ...DEFAULT.settings, ...(parsed.settings ?? {}) },
      stars: parsed.stars ?? {},
      skins: parsed.skins?.length ? parsed.skins : [0],
    };
  } catch {
    return { ...DEFAULT };
  }
}

export function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* storage unavailable — the game still runs */ }
}

export const state = {
  get unlocked() { return Math.min(1000, Math.max(1, data.unlocked)); },
  get stars() { return data.stars; },
  get petals() { return data.petals; },
  get endlessBest() { return data.endlessBest; },
  get settings() { return data.settings; },
  get skins() { return data.skins; },
  get skin() { return data.skin; },
  get totalBlooms() { return data.totalBlooms; },

  setUnlocked(n: number) {
    if (n > data.unlocked) { data.unlocked = Math.min(1000, n); save(); }
  },
  recordResult(level: number, stars: number, firstClear: boolean): number {
    const prev = data.stars[level] ?? 0;
    data.stars[level] = Math.max(prev, stars);
    let earned = 0;
    if (firstClear) earned = [0, 5, 10, 15][stars] ?? 0;
    else if (stars > prev) earned = [0, 2, 4, 6][stars] ?? 0;
    data.petals += earned;
    save();
    return earned;
  },
  spendPetals(n: number): boolean {
    if (data.petals < n) return false;
    data.petals -= n;
    save();
    return true;
  },
  addPetals(n: number) { data.petals += n; save(); },
  setEndlessBest(n: number) {
    if (n > data.endlessBest) { data.endlessBest = n; save(); }
  },
  buySkin(i: number, cost: number): boolean {
    if (data.skins.includes(i)) { data.skin = i; save(); return true; }
    if (data.petals < cost) return false;
    data.petals -= cost;
    data.skins.push(i);
    data.skin = i;
    save();
    return true;
  },
  equipSkin(i: number) { if (data.skins.includes(i)) { data.skin = i; save(); } },
  bumpStats(blooms: number, drops: number) {
    data.totalBlooms += blooms;
    data.totalDrops += drops;
    save();
  },
  updateSettings(patch: Partial<Settings>) {
    data.settings = { ...data.settings, ...patch };
    save();
  },
  reset() {
    data = { ...DEFAULT, settings: { ...DEFAULT.settings } };
    save();
  },
};

export function totalStars(): number {
  return Object.values(data.stars).reduce((a, b) => a + b, 0);
}
