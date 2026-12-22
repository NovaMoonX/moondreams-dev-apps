// Expo's recommended rules, plus the rules every mobile app shares (native/eslint.native.cjs).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const nativeRules = require('../eslint.native.cjs');

const LEVEL_WORD =
  'Say what the circle sees of the person ("They see you on the map"), never "level" (.claude/rules/waybi.md).';

const BARE_UNIT =
  'Write a distance with formatDistance (src/lib/distance.ts): miles or feet by default, kilometers or meters by the person\'s setting, never a bare "m" that reads as minutes or miles (owner, Dec 22).';
// A distance ending in a bare " m", " km", " mi" or " ft" after a value: `${radiusM} m`, "300 m".
const BARE_UNIT_SELECTORS = [
  'TemplateElement[value.raw=/^ (m|km|mi|ft)\\b/]',
  'Literal[value=/\\d (m|km|mi|ft)\\b/]',
  'JSXText[value=/\\d (m|km|mi|ft)\\b/]',
];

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
        ...BARE_UNIT_SELECTORS.map((selector) => ({
          selector,
          message: BARE_UNIT,
        })),
      ],
    },
  },
  {
    // The tracking test screen shows raw readings for testing, in meters.
    files: ['src/app/tracking.tsx'],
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
  {
    // Maestro's JavaScript (runScript in .maestro, such as the screens flows' seed files): http and output are Maestro's own.
    files: ['.maestro/**/*.js'],
    languageOptions: { globals: { http: 'readonly', output: 'writable', json: 'readonly', maestro: 'readonly' } },
  },
  // Maestro's scripts run in its own JavaScript engine, with its globals (http, json, output and the flow's env).
  { ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*', '.maestro/**'] },
]);
