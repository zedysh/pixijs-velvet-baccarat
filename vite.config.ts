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

/** The WebGL back end is imported at runtime by app.init(); preloading it removes that round trip. */
const preloadWebGL = (): Plugin => ({
  name: 'preload-webgl-backend',
  transformIndexHtml(_html, ctx) {
    const files = Object.keys(ctx.bundle ?? {}).filter((f) => /(WebGLRenderer|RenderTargetSystem|getTexelRangeRects)-[\w-]+\.js$/.test(f));
    return files.map((f) => ({
      tag: 'link',
      attrs: { rel: 'modulepreload', href: `/${f}`, crossorigin: true },
      injectTo: 'head' as const,
    }));
  },
});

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
