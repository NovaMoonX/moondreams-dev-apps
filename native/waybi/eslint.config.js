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
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*'] },
]);
