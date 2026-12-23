import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    // Prepares the test database, when one is configured.
    globalSetup: ['test/global-setup.ts'],
  },
});
