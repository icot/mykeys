// Bundles the TypeScript entry points into extension/dist/.
// Usage: node build.mjs [--watch]
import * as esbuild from 'esbuild';

const options = {
  entryPoints: {
    content: 'src/content/index.ts',
    background: 'src/background/index.ts',
    options: 'src/options/options.ts',
    popup: 'src/popup/popup.ts',
  },
  outdir: 'extension/dist',
  bundle: true,
  format: 'iife',
  target: 'safari17',
  loader: { '.css': 'text' },
  sourcemap: 'linked',
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
