import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Tests run pinned to Europe/London rather than the machine's local zone. The
// app stores days as local-timezone ISO strings, so a zone with DST is the
// only way to catch the off-by-one-hour bugs that UTC quietly hides.
//
// TZ must be set in the `test` npm script, not here: Node resolves the zone
// before Vitest can apply `test.env`, so setting it in config silently leaves
// the suite running in UTC and makes the DST tests vacuous.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/types.ts', 'src/test/**', '**/*.test.{ts,tsx}'],
    },
  },
});
