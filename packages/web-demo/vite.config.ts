import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EMPTY_TERMINAL_STUB = path.resolve(__dirname, 'src/stubs/empty-terminal.ts');
const EMPTY_CSS_STUB = path.resolve(__dirname, 'src/stubs/empty.css');
const SHELL_SRC = path.resolve(__dirname, '../xploreos-shell/src');
const PARENT_SRC = path.resolve(__dirname, '../parent-dashboard/src');

const base = process.env.VITE_BASE_PATH?.trim() || './';

export default defineConfig({
  base,
  plugins: [react()],
  define: {
    'import.meta.env.VITE_WEB_DEMO': JSON.stringify('1'),
    'globalThis.__XPLOREOS_WEB_DEMO__': 'true',
    '__XPLOREOS_WEB_DEMO__': 'true',
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'lucide-react', '@xploreos/shared'],
    alias: [
      { find: '@xterm/xterm/css/xterm.css', replacement: EMPTY_CSS_STUB },
      { find: '@xterm/xterm', replacement: EMPTY_TERMINAL_STUB },
      { find: '@xterm/addon-fit', replacement: EMPTY_TERMINAL_STUB },
      { find: '@xploreos/shell-src', replacement: SHELL_SRC },
      { find: '@xploreos/parent-src', replacement: PARENT_SRC },
    ],
  },
  server: {
    port: 5175,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        kid: path.resolve(__dirname, 'kid.html'),
        parent: path.resolve(__dirname, 'parent.html'),
      },
    },
  },
});
