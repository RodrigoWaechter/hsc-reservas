import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'db/tests/**/*.test.ts',
      'apps/api/tests/**/*.test.ts',
      'apps/web/tests/**/*.test.ts',
    ],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
