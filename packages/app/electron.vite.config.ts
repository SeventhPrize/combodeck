import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

// Workspace packages ship TypeScript source, so main must bundle them (and their own dependencies,
// which pnpm does not hoist into this package) instead of leaving them as runtime requires.
const bundled = ['@combodeck/core', 'zod', 'immer'];

export default defineConfig({
  main: {
    build: { externalizeDeps: { exclude: bundled } },
  },
  preload: {},
  renderer: {
    plugins: [react()],
    // MathJax loads font data files on demand (src/renderer/src/text/mathjax.ts maps them onto
    // import.meta.glob). Those files register on the font module they import; if Vite pre-bundles
    // MathJax into node_modules/.vite, the app holds a second copy of the font, the data lands on
    // the other copy, and symbols such as \mathbb never render in `pnpm dev`. Serve both as-is.
    optimizeDeps: { exclude: ['@mathjax/src', '@mathjax/mathjax-newcm-font'] },
  },
});
