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
  },
});
