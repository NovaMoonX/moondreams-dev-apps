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
    // Maestro's JavaScript (runScript in .maestro: the screens flows' seed files, .maestro/ci/scripts): linted like the
    // rest, so a typo or a stray global fails here, not mid-run on the emulator. http, json, output and maestro are
    // Maestro's own. A flow passes values to a script as env (PHONE, STEP, FIREBASE_HOST, RTDB_NS, MODE): Maestro makes
    // each one a global, so each is declared here, and a new one is added here in the same PR that passes it. var is
    // allowed because Maestro's script engine can be older than the app's JavaScript; let and const work as well.
    files: ['.maestro/**/*.js'],
    languageOptions: {
      globals: {
        http: 'readonly',
        output: 'writable',
        json: 'readonly',
        maestro: 'readonly',
        PHONE: 'readonly',
        STEP: 'readonly',
        FIREBASE_HOST: 'readonly',
        RTDB_NS: 'readonly',
        MODE: 'readonly',
        WAIT_MS: 'readonly',
      },
    },
    rules: { 'no-var': 'off' },
  },
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'] },
]);
