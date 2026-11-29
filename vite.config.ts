import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Stable vendor chunks: the UI libraries and GSAP change far less often than game code, so
// returning players re-download only what changed, and the chunks download in parallel.
// Spine sits in its own chunk because it is only reached through a dynamic import.
// PixiJS is left to the bundler on purpose: its WebGL, WebGPU and Canvas back ends are async
// chunks, and this game only ever fetches the WebGL one (preloaded below).
const groups = [
  { name: 'spine', test: /node_modules[\\/]@esotericsoftware/ },
  { name: 'gsap', test: /node_modules[\\/]gsap/ },
  {
    name: 'ui',
    test: /node_modules[\\/](react|react-dom|react-redux|redux|@reduxjs|immer|scheduler|reselect|redux-thunk|use-sync-external-store)[\\/]/,
  },
];

/**
 * The WebGL back end is imported at runtime by app.init(); preloading it removes that round trip.
 * Links are written under the configured base, so the game also works from a sub-path
 * (`vite build --base=/games/casino/<slug>/play/`), as it does on deme.codes.
 */
const preloadWebGL = (): Plugin => {
  let base = '/';
  return {
    name: 'preload-webgl-backend',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml(_html, ctx) {
      const files = Object.keys(ctx.bundle ?? {}).filter((f) =>
        /(WebGLRenderer|RenderTargetSystem|getTexelRangeRects)-[\w-]+\.js$/.test(f),
      );
      return files.map((f) => ({
        tag: 'link',
        attrs: { rel: 'modulepreload', href: `${base}${f}`, crossorigin: true },
        injectTo: 'head' as const,
      }));
    },
  };
};

export default defineConfig({
  plugins: [react(), preloadWebGL()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    assetsInlineLimit: 2048,
    rolldownOptions: { output: { advancedChunks: { includeDependenciesRecursively: false, groups } } },
  },
  worker: { format: 'es' },
});
