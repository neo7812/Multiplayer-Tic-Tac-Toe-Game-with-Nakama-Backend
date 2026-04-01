// build.mjs - Bundles TypeScript runtime for Nakama's goja JS engine
import * as esbuild from 'esbuild';
import { mkdirSync } from 'fs';

mkdirSync('./build', { recursive: true });

const watch = process.argv.includes('--watch');

const ctx = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'es2020',
  supported: {
    'object-extensions': false,
  },
  format: 'cjs',
  outfile: 'build/index.js',
  sourcemap: false,
  logLevel: 'info',
});

if (watch) {
  await ctx.watch();
  console.log('Watching for changes...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
  console.log('✅ Build complete → build/index.js');
}
