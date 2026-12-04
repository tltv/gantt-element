// ESLint flat config: TypeScript, Lit and web component rules.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import lit from 'eslint-plugin-lit';
import wc from 'eslint-plugin-wc';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', '.vitest/', 'custom-elements.json'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    extends: [lit.configs['flat/recommended'], wc.configs['flat/recommended']],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // Callback/override parameters must match their signatures even when unused.
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none' }],
      // Legacy patterns to clean up with stricter TypeScript and the template refactoring.
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-this-alias': 'warn',
    },
  },
  {
    files: ['*.js', '*.mts'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
