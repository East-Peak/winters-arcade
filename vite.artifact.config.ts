import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  // The home-screen manifest and icon belong to the hosted site; the artifact is one file.
  publicDir: false,
  build: { target: 'es2022', outDir: 'dist-artifact', emptyOutDir: true },
});
