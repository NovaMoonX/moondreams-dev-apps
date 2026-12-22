// Expo's recommended rules, plus the rules every mobile app shares (native/eslint.native.cjs).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const nativeRules = require('../eslint.native.cjs');

const LEVEL_WORD =
  'Say what the circle sees of the person ("They see you on the map"), never "level" (.claude/rules/waybi.md).';

module.exports = defineConfig([
  expoConfig,
  nativeRules,
  {
    // Node scripts and configs.
    files: ['scripts/**/*.js', '*.config.js'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        require: 'readonly',
        module: 'writable',
        process: 'readonly',
      },
    },
  },
  {
    // Screens describe what a circle sees of the person, never the setting's name (owner, Dec 21). The shared
    // restricted syntax is repeated here, since a later block's options replace an earlier block's for these files.
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...nativeRules.rules['no-restricted-syntax'].slice(1),
        ...[
          'JSXText[value=/\\blevels?\\b/i]',
          'Literal[value=/\\blevels?\\b/i]',
          'TemplateElement[value.raw=/\\blevels?\\b/i]',
        ].map((selector) => ({ selector, message: LEVEL_WORD })),
      ],
    },
  },
  // Maestro's scripts run in its own JavaScript engine, with its globals (http, json, output and the flow's env).
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*', '.maestro/**'] },
]);
