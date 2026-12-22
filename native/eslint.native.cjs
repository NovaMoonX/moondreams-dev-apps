// The rules every app under native/ adds to its ESLint config (each app's eslint.config.js adds this).
// Keyboard and safe-area spacing belong to @moondreams/native-ui's Screen, Sheet and StickyFooter: an app that adds
// its own fights them and leaves gaps (.claude/rules/native.md; in Angelia this was hand-written in 14 files).
const KEYBOARD =
  'Use Screen, Sheet or StickyFooter from @moondreams/native-ui: they keep fields and buttons above the keyboard (.claude/rules/native.md).';
const TRANSPARENT_INPUT =
  "Android ignores text-transparent on a TextInput and draws its text: set style={{ color: 'transparent' }} instead.";
const SAFE_AREA =
  'Use Screen, Sheet or StickyFooter from @moondreams/native-ui: they own the safe-area padding (.claude/rules/native.md).';

module.exports = {
  files: ['**/*.{js,jsx,ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [
          { name: 'react-native', importNames: ['KeyboardAvoidingView'], message: KEYBOARD },
          {
            name: 'react-native-keyboard-controller',
            importNames: ['KeyboardAvoidingView', 'KeyboardAwareScrollView', 'KeyboardStickyView'],
            message: KEYBOARD,
          },
          { name: 'react-native', importNames: ['SafeAreaView'], message: SAFE_AREA },
          { name: 'react-native-safe-area-context', importNames: ['SafeAreaView', 'useSafeAreaInsets'], message: SAFE_AREA },
        ],
      },
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: "MemberExpression[object.name='Keyboard'][property.name='addListener']",
        message: KEYBOARD,
      },
      {
        selector:
          "JSXOpeningElement[name.name='TextInput'] > JSXAttribute[name.name='className'][value.value=/\\btext-transparent\\b/]",
        message: TRANSPARENT_INPUT,
      },
    ],
  },
};
