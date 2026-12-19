import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      {
        find: 'server-only',
        replacement: fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
      },
      // Chemins « @/… » du site, comme dans apps/website/tsconfig.json.
      { find: /^@\//, replacement: fileURLToPath(new URL('./apps/website/src/', import.meta.url)) },
    ],
  },
  test: {
    environment: 'node',
    include: [
      'apps/**/*.test.{ts,tsx}',
      'packages/**/*.test.{ts,tsx}',
      'tests/integration/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**', 'tests/e2e/**'],
    passWithNoTests: false,
    testTimeout: 10000,
    // Les tests d'intégration partagent une seule base jetable : un fichier à la fois.
    fileParallelism: false,
  },
});
