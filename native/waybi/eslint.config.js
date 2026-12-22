// Expo's recommended rules, plus the rules every mobile app shares (native/eslint.native.cjs).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const nativeRules = require('../eslint.native.cjs');

module.exports = defineConfig([
  expoConfig,
  nativeRules,
  {
    // Node scripts and configs.
    files: ['scripts/**/*.js', '*.config.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'writable', process: 'readonly' } },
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
      },
    },
    rules: { 'no-var': 'off' },
  },
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'] },
]);
