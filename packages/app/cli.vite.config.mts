// The `combodeck` command bundled into one file for the installed app (decision 0052): the AI
// features start its MCP server with the app's own executable as Node (ELECTRON_RUN_AS_NODE), and
// an installed app has no TypeScript sources or workspace packages to run it from.
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: resolve(import.meta.dirname, '../cli/bin/combodeck.mjs'),
    outDir: 'out/cli',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'combodeck.mjs', codeSplitting: false } },
  },
  // Everything but Node's own modules goes into the file.
  ssr: { noExternal: true },
});
