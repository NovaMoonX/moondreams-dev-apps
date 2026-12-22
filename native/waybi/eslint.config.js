// Expo's recommended rules, plus the rules every mobile app shares (native/eslint.native.cjs).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const nativeRules = require('../eslint.native.cjs');

const LEAVE_GUARD =
  'Use useLeaveGuard (src/lib/useLeaveGuard.ts): a usePreventRemove callback that leaves while its guard is still on is caught by it again, and the screen never leaves.';

const LEVEL_WORD =
  'Say what the circle sees of the person ("They see you on the map"), never "level" (.claude/rules/waybi.md).';

module.exports = defineConfig([
  expoConfig,
  nativeRules,
  {
    // Node scripts and configs.
    files: ['scripts/**/*.js', '*.config.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'writable', process: 'readonly' } },
  },
  {
    // Screens describe what a circle sees of the person, never the setting's name (owner, Dec 21). The shared
    // restricted syntax is repeated here, since a later block's options replace an earlier block's for these files.
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...nativeRules.rules['no-restricted-syntax'].slice(1),
        ...['JSXText[value=/\\blevels?\\b/i]', 'Literal[value=/\\blevels?\\b/i]', 'TemplateElement[value.raw=/\\blevels?\\b/i]'].map(
          (selector) => ({ selector, message: LEVEL_WORD }),
        ),
      ],
    },
  },
  {
    // The one way to ask before leaving a screen. The shared restricted imports are repeated, as above.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/useLeaveGuard.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...nativeRules.rules['no-restricted-imports'][1].paths,
            ...['expo-router', '@react-navigation/native', '@react-navigation/core'].map((name) => ({
              name,
              importNames: ['usePreventRemove'],
              message: LEAVE_GUARD,
            })),
          ],
        },
      ],
    },
  },
  {
    // Maestro's JavaScript (runScript in .maestro, such as the screens flows' seed files): http and output are Maestro's own.
    files: ['.maestro/**/*.js'],
    languageOptions: { globals: { http: 'readonly', output: 'writable', json: 'readonly', maestro: 'readonly' } },
  },
  {
    // The CI flows' own scripts (#1653, #1729) are written for Maestro's engine: plain `var` and the flow's env values
    // (PHONE, STEP, FIREBASE_HOST, RTDB_NS) as globals.
    files: ['.maestro/ci/scripts/**/*.js'],
    rules: { 'no-var': 'off', 'no-undef': 'off' },
  },
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'] },
]);
