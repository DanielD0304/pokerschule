// ESLint (flat config). Kleine Regelmenge: echte Fehler, keine Stilfragen. Aufruf: npm run lint
import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  {
    // .claude/ enthält Worktrees, also ganze Kopien des Repos
    ignores: ['.claude/', 'dist/', 'coverage/', 'public/data/', 'supabase/functions/_shared/', 'supabase/functions/**/*.ts'],
  },
  js.configs.recommended,
  {
    // Gemeinsam: moderne Module, unbenutzte Variablen mit _ am Anfang erlaubt
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    // Browser: App, Modi, Kernlogik (läuft auch in Node und Deno, nutzt aber keine Node-APIs)
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['src/**/*.jsx'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Node: Solver, Skripte, Tests, Konfiguration
    files: ['solver/**/*.js', 'scripts/**/*.js', 'test/**/*.js', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];
