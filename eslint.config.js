import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist', '.claude', 'native', 'packages/native-ui']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'rrule',
              message:
                "'rrule' is the check:repeat-rule oracle only: nothing under src/ or functions/ imports it. Use '@/utils/repeatRule'.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/components',
              importNames: ['Callout'],
              message:
                "Use '@/components/InlineNotice': Callout hard-codes dark-mode text colours that disappear on a light theme.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/components',
              importNames: ['Checkbox'],
              message:
                "Use '@/components/AppCheckbox': it takes the app theme's shape, weight and accent, keeps its tick readable in dark mode and has a 40px target.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/components',
              importNames: ['Select'],
              message:
                "Use '@/components/AppSelect': Select's list is cut off inside a drawer, modal or any scroll box, and AppSelect floats it over the page and opens it upward when there is more room above.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/components',
              importNames: ['Drawer'],
              message:
                "Use '@/components/Drawer': it closes with a swipe down anywhere on the sheet, the same way its close control does.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/components',
              importNames: ['Popover', 'DropdownMenu'],
              message:
                "Use '@/components/Popover' or '@/components/DropdownMenu': they register a history layer, so Back closes an open menu or popover instead of leaving the page, and a menu pick lands above the page.",
            },
            {
              name: '@moondreamsdev/dreamer-ui/providers',
              importNames: ['ActionModalProvider'],
              message:
                "Use '@contexts/ActionModalContext': its confirm and alert are back layers, so Back answers them as Cancel instead of leaving the page under them.",
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='type'][value.value='date']",
          message:
            "Use '@/components/DateInput': an empty native date input draws as a blank box on phones, and DateInput shows the format or a placeholder.",
        },
        {
          selector: "JSXAttribute[name.name='type'][value.value='search']",
          message:
            "Use '@/components/SearchInput': every search is one component, with its full-size clear button (the browser's own is hidden site-wide).",
        },
        {
          selector:
            'CallExpression[callee.property.name=/^(replaceState|pushState)$/] > ObjectExpression > Property > Literal[value=true]',
          message:
            "Mark a Back step with markHistoryStep/isHistoryStep ('@/hooks/useBackHistory'): history.state outlives a reload, so a `true` mark from an earlier load pops onto the old page and loads the app again.",
        },
        {
          selector:
            "CallExpression[callee.property.name='then']:matches([callee.object.callee.name=/^(showTab|openView|openSubview|goToTab|setTab|setView|setRequestedTab|leaveView\\w*|show\\w+On[A-Z]\\w*)$/], [callee.object.callee.property.name=/^(showTab|openView|openSubview|goToTab|setTab|setView|setRequestedTab|leaveView\\w*|show\\w+On[A-Z]\\w*)$/]) > :function CallExpression:matches([callee.name=/^(show|open|set)[A-Z]/], [callee.property.name=/^(show|open|set)[A-Z]/]):not([callee.name=/^set(Timeout|Interval)$/])",
          message:
            "Open what a door shows on another screen in that screen's own URL update (one action in the URL-state hook, with pushAddressStep from '@/hooks/useBackHistory' when the screen needs its own Back entry): a second update after it can render the old screen in between and unmount what is opening.",
        },
        {
          selector:
            'Literal[value=/(^|[\\s:!])overscroll-(contain|none)(\\s|$)/]',
          message:
            'Contain overscroll on the axis the box scrolls (`overscroll-y-contain`): `overscroll-contain` also stops a sideways swipe from reaching a carousel, swipe row or sheet around it, so swiping over a picture or scroller that fills it does nothing.',
        },
        {
          selector:
            'TemplateElement[value.raw=/(^|[\\s:!])overscroll-(contain|none)(\\s|$)/]',
          message:
            'Contain overscroll on the axis the box scrolls (`overscroll-y-contain`): `overscroll-contain` also stops a sideways swipe from reaching a carousel, swipe row or sheet around it, so swiping over a picture or scroller that fills it does nothing.',
        },
        {
          selector:
            ':matches(Property[key.name=/^overscrollBehavior$/], Property[key.value=/^overscrollBehavior$/], AssignmentExpression[left.property.name=/^overscrollBehavior$/]) Literal[value=/contain|none/]',
          message:
            'Contain overscroll on the axis the box scrolls (`overscroll-y-contain`): `overscroll-contain` also stops a sideways swipe from reaching a carousel, swipe row or sheet around it, so swiping over a picture or scroller that fills it does nothing.',
        },
      ],
    },
  },
  {
    files: ['src/components/DateInput.tsx', 'src/components/SearchInput.tsx'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: [
      'src/components/Drawer.tsx',
      'src/components/AppSelect.tsx',
      'src/components/Popover.tsx',
      'src/components/DropdownMenu.tsx',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['scripts/checks/repeatRule.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['scripts/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ['scripts/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
]);
