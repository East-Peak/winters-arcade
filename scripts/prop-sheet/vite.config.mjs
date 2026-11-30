/* global URL */
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Dev-only: serves the prop contact sheet. It is never part of the game build.
const repo = fileURLToPath(new URL('../..', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { fs: { allow: [repo] }, host: '127.0.0.1' },
  logLevel: 'warn',
});
