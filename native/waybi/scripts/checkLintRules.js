// Proves the shared mobile lint rules (native/eslint.native.cjs) catch what they are for: each snippet must fail,
// and an ordinary screen (with marked sign-in rows and buttons) must pass. Run by `npm run lint:check` and the Mobile checks workflow.
const { ESLint } = require('eslint');

const MUST_FAIL = {
  "React Native's KeyboardAvoidingView": "import { KeyboardAvoidingView } from 'react-native';\nexport const a = KeyboardAvoidingView;\n",
  'a raw keyboard listener': "import { Keyboard } from 'react-native';\nKeyboard.addListener('keyboardDidShow', () => {});\n",
  'safe-area padding by hand': "import { useSafeAreaInsets } from 'react-native-safe-area-context';\nexport const b = useSafeAreaInsets;\n",
  'a sign-in row with no mark': "const Row = (p: { title: string }) => null;\nexport const r = <Row title='Google' />;\n",
  'a phone button with no icon': "import { Button } from '@moondreams/native-ui';\nexport const b = <Button onPress={() => {}}>Use my phone number</Button>;\n",
  'a screen guarding its own leave by hand': "import { usePreventRemove } from 'expo-router';\nexport const c = usePreventRemove;\n",
  'a hidden TextInput made clear with a class': "import { TextInput } from 'react-native';\nexport const d = <TextInput className='absolute text-transparent' />;\n",
  'a hidden TextInput made clear with a transparent colour': "import { TextInput } from 'react-native';\nexport const e = <TextInput style={{ color: 'transparent' }} />;\n",
  "a screen naming Waybi's sharing setting": "export const line = `${2} people · everyone picks their own level`;\n",
};
const MUST_PASS =
  "import { Keyboard } from 'react-native';\nimport { Button } from '@moondreams/native-ui';\nconst Row = (p: { title: string; mark: unknown }) => null;\nexport const close = () => Keyboard.dismiss();\nexport const r = <Row mark={null} title='Apple' />;\nexport const b = <Button icon={null} onPress={close}>Use my phone number</Button>;\n";

async function main() {
  const eslint = new ESLint({ cwd: __dirname + '/..' });
  const errorsIn = async (code) =>
    (await eslint.lintText(code, { filePath: 'src/app/lint-check.tsx' }))[0].messages.filter((m) => m.severity === 2);
  const caught = (errors) => errors.some((e) => e.ruleId === 'no-restricted-imports' || e.ruleId === 'no-restricted-syntax');
  const results = await Promise.all(Object.entries(MUST_FAIL).map(async ([name, code]) => [name, caught(await errorsIn(code))]));
  const passing = await errorsIn(MUST_PASS);
  const problems = [
    ...results.filter(([, wasCaught]) => !wasCaught).map(([name]) => `not caught: ${name}`),
    ...(passing.length > 0 ? [`an ordinary Keyboard.dismiss() fails: ${passing.map((e) => e.message).join('; ')}`] : []),
  ];
  if (problems.length > 0) {
    console.error(`Mobile lint rules are wrong:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Mobile lint rules OK: ${Object.keys(MUST_FAIL).length} misuses caught, an ordinary screen passes.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
