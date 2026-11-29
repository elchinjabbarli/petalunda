/**
 * Monetization layer — adapters only, zero secrets.
 *
 * The public web build ships with both adapters unavailable: no ad SDK, no
 * store kit, no API keys, no network calls. When the game is wrapped for
 * the App Store (e.g. with Capacitor), native implementations of these
 * same two interfaces are injected — the game code never changes.
 */

export interface RewardedResult {
  /** reward granted (ad watched to the end) */
  granted: boolean;
}

export interface AdsAdapter {
  readonly available: boolean;
  /** full-screen ad between levels; resolves when dismissed */
  showInterstitial(): Promise<void>;
  /** user-initiated; resolves with the reward decision */
  showRewarded(placement: 'extraDrops' | 'hint' | 'endlessContinue'): Promise<RewardedResult>;
}

export interface ProductInfo {
  id: string;
  /** localized price string filled by the store implementation */
  price: string;
}

export interface IapAdapter {
  readonly available: boolean;
  products(): ProductInfo[];
  /** resolves when the purchase flow finishes */
  purchase(productId: string): Promise<{ ok: boolean }>;
  restore(): Promise<{ ok: boolean }>;
}

/**
 * Web (GitHub Pages) build: nothing is wired up. Buttons that depend on
 * ads hide themselves; the petal economy keeps the game fully playable.
 */
export const webAds: AdsAdapter = {
  available: false,
  async showInterstitial() { /* no-op */ },
  async showRewarded() { return { granted: false }; },
};

export const webIap: IapAdapter = {
  available: false,
  products() { return []; },
  async purchase() { return { ok: false }; },
  async restore() { return { ok: false }; },
};

/** Product identifiers used by the store adapters (ids are not secrets). */
export const PRODUCTS = {
  removeAds: 'petalunda.removeads.v1',
  petalsSmall: 'petalunda.petals.small.v1',
  petalsBig: 'petalunda.petals.big.v1',
} as const;

/** The active adapters — swapped by the native shell at boot. */
export const monetization = {
  ads: webAds,
  iap: webIap,
};
