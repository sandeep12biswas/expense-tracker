import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import local from './eslint-rules/no-raw-colors.js';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dist-pages',
      'dist-perf',
      'dist-brand',
      'dev-dist',
      'coverage',
      'playwright-report',
      'test-results',
      'docs',
    ],
  },
  {
    files: ['**/*.{ts,tsx,mjs}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // US-006: colours and fonts come from the design tokens only. Token and brand files
    // (src/styles, src/brand) are the only places allowed to hold raw values.
    files: ['src/components/**/*.{ts,tsx}', 'src/pages/**/*.{ts,tsx}'],
    plugins: { local },
    rules: { 'local/no-raw-colors': 'error' },
  },
);
