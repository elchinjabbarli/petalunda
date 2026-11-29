/**
 * Build — bundles the TypeScript garden into a single game.js with esbuild.
 *   node scripts/build.mjs
 */
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'game.js',
  format: 'iife',
  target: ['es2020'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

if (result.errors.length > 0) {
  process.exit(1);
}
console.log('build complete: game.js');
