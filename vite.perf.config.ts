import { defineConfig } from 'vite';

/** Builds the performance harness (tests/perf) as a separate static page in dist-perf/. */
export default defineConfig({
  root: 'tests/perf',
  base: './',
  define: { __APP_VERSION__: JSON.stringify('perf') },
  build: {
    outDir: '../../dist-perf',
    emptyOutDir: true,
  },
});
