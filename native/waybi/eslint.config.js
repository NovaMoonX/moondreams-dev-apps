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
    // Maestro's JavaScript (runScript in .maestro, such as the screens flows' seed files): http and output are Maestro's own.
    files: ['.maestro/**/*.js'],
    languageOptions: { globals: { http: 'readonly', output: 'writable', json: 'readonly', maestro: 'readonly' } },
  },
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'] },
]);
