import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relativní cesty: build jde nahrát kamkoliv, i do podsložky.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] },
});
