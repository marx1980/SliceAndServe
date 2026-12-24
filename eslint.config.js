import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const SERVICE_WORKER_GLOBALS = [
  'self',
  'caches',
  'fetch',
  'Request',
  'Response',
  'URL',
  'setTimeout',
];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/service-worker.js'],
    languageOptions: { globals: Object.fromEntries(SERVICE_WORKER_GLOBALS.map((g) => [g, false])) },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
