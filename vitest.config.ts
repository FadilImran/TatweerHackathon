import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['{apps,packages}/*/{test,evals}/**/*.test.{js,ts}'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
