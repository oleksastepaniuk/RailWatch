import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        turkiye: resolve(import.meta.dirname, 'turkiye.html'),
        croatia: resolve(import.meta.dirname, 'croatia.html'),
        greece: resolve(import.meta.dirname, 'greece.html'),
        stormDaniel: resolve(import.meta.dirname, 'storm-daniel.html'),
        ahrValley: resolve(import.meta.dirname, 'ahr-valley.html'),
      },
    },
  },
});
