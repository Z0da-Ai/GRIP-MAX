import {defineConfig} from 'vitest/config';

// Vitest runs only the TypeScript unit tests under src/.
// The tests in tests/*.mjs use node:test (they are run by `npm run test:security`
// and `npm run test:rules`) and must not be collected by Vitest: the emulator suite
// needs the Firestore Emulator, which only `firebase emulators:exec` provides.
// This file intentionally does not load vite.config.ts, so the PWA/Tailwind plugins
// are not initialised for unit tests.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
