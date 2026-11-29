/**
 * Petalunda — single source of truth for the app version.
 * scripts/sync-version.ts propagates this into package.json,
 * manifest.webmanifest and sw.js so every layer reports the same version.
 */
export const VERSION = '1.0.0';
export const APP_NAME = 'Petalunda';
export const APP_TAGLINE_KEY = 'tagline';
