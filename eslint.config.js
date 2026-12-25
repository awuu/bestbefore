import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'node_modules/', '.tmp/'] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: 'error',
      'prefer-const': 'error',
      'no-var': 'error',
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
  { files: ['src/core/**', 'src/main/**', 'test/**', 'e2e/**', 'scripts/**', '*.js'], languageOptions: { globals: globals.node } },
  { files: ['src/ui/**'], languageOptions: { globals: { ...globals.browser, app: 'readonly' } } },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } } },
  { files: ['e2e/**', 'scripts/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ['src/core/**'],
    rules: { 'no-restricted-imports': ['error', { name: 'electron', message: 'The core must run without Electron.' }] },
  },
];
