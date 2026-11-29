/**
 * Petalunda visual identity — every color in the game comes from here.
 * Ten gardens, each with its own light.
 */

export interface ZoneTheme {
  /** vertical gradient, top to bottom */
  bgTop: string;
  bgBottom: string;
  /** interactive accent (buttons, focus rings) */
  accent: string;
  /** floating ambient petal color */
  petal: string;
  /** board panel tint */
  board: string;
}

export const PETAL_COLORS = [
  { base: '#FF7A9C', deep: '#E84A6F', light: '#FFD3DE', name: 'rose' },
  { base: '#FFC94D', deep: '#F0A81C', light: '#FFEDC2', name: 'sun' },
  { base: '#5BC8FF', deep: '#2E9BE0', light: '#CFEFFF', name: 'sky' },
  { base: '#B48CFF', deep: '#8B5CF6', light: '#E9DEFF', name: 'iris' },
] as const;

/** Colorblind-safe glyph drawn on seeds and patches of each color. */
export const PETAL_GLYPHS = ['circle', 'triangle', 'diamond', 'square'] as const;

export const ZONE_THEMES: ZoneTheme[] = [
  { bgTop: '#E4F7E9', bgBottom: '#A9E18F', accent: '#3E9C5C', petal: '#FF9DB5', board: '#F4FBF2' }, // spring meadow
  { bgTop: '#FFEFDF', bgBottom: '#FFC299', accent: '#E8813C', petal: '#FFC94D', board: '#FFF6EC' }, // sunrise terrace
  { bgTop: '#FFF8DC', bgBottom: '#FFDC77', accent: '#D89C14', petal: '#FF9DB5', board: '#FFFBEA' }, // summer plain
  { bgTop: '#E3ECF6', bgBottom: '#9FBEDB', accent: '#3F6EA6', petal: '#CFEFFF', board: '#F0F6FC' }, // storm shore
  { bgTop: '#FCEAD6', bgBottom: '#EBA873', accent: '#B36528', petal: '#FFC94D', board: '#FCF3E8' }, // autumn wood
  { bgTop: '#E7EBF8', bgBottom: '#A5B1DC', accent: '#525FA2', petal: '#E9DEFF', board: '#F1F3FB' }, // moon vale
  { bgTop: '#EFF8FC', bgBottom: '#BBDFEF', accent: '#4E93BD', petal: '#CFEFFF', board: '#F4FAFD' }, // winter garden
  { bgTop: '#FAE7F6', bgBottom: '#E2A3D0', accent: '#AC5490', petal: '#FF7A9C', board: '#FCF1FA' }, // chroma dunes
  { bgTop: '#E6F9F4', bgBottom: '#95DCCB', accent: '#33987F', petal: '#B48CFF', board: '#F1FBF8' }, // crystal grotto
  { bgTop: '#EFE9FB', bgBottom: '#B196D9', accent: '#64499B', petal: '#FFD3DE', board: '#F5F1FC' }, // star grove
];

export function zoneTheme(zone: number): ZoneTheme {
  return ZONE_THEMES[Math.max(0, Math.min(9, zone))];
}

export function petalColor(i: number): typeof PETAL_COLORS[number] {
  return PETAL_COLORS[i % PETAL_COLORS.length];
}

/** Easing helpers shared by all animations. */
export const Ease = {
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number) => t * t * t,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1
      : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  outQuint: (t: number) => 1 - Math.pow(1 - t, 5),
};

export function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
