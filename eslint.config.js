// One lint setup for every game in the series (this file is identical in each repo).
//
// typescript-eslint's strict, type-aware preset is the base. The rules that matter most in a
// game client are the promise ones: an un-awaited step in a round sequence is a race, and
// `no-floating-promises` / `no-misused-promises` turn that into a build error.
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'storybook-static', 'art', 'blender', 'public', '**/*.js', '*.config.ts', '.storybook'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // Every `switch` over a union must handle every member, so a new message type cannot be forgotten.
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      // `() => doThing()` as a callback is idiomatic and reads better than a block body.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // Numbers in template strings are fine; objects are not.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      eqeqeq: 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  // Node entry points may log.
  { files: ['server/**/*.ts', 'scripts/**/*.ts'], rules: { 'no-console': 'off' } },
);
