import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// A person looks the same wherever they appear, in every app (owner, Dec 25, Waybi: her own row in a circle showed an
// initial though she has a photo, and the map's list drew her photo smaller than everyone else's; "the indicator for a
// user should always be the same regardless of where they are in the app ... and also should use like centralized
// components"). One component per platform draws a person: `UserAvatar` on the site, `PersonPicture` in Waybi. This fails
// when any other file:
// - on the site, uses Dreamer UI's `Avatar` itself, or draws a name's first letter as a mark,
// - in a phone app, uses a person's colors or their photo's data itself, or draws a name's first letter as a mark.
// A mark that isn't a person with an account (a bank, a store, a cat) is listed below with what it is, and an entry that
// no longer matches fails, so the list stays true. It can't see a photo that a screen forgot to load and passed as null:
// `PersonPicture` makes `photo` required, and the reviewers look for the rest.
//
// Run: npm run check:person-pictures. It proves itself first on the code that got through.

const SHARED = ['src/ui/UserAvatar.tsx', 'native/waybi/src/components/PersonPicture.tsx'];

/** Files that draw an avatar or a letter for something else, and what it is. */
const NOT_A_PERSON: Record<string, string> = {
  'src/ui/AvatarStack.tsx': 'several overlapping, people or cats, each with the photo its caller gives',
  'src/components/forms/PhotoPicker.tsx': 'the photo being picked, before it is saved',
  'src/components/emailForwarding/EmailMessageSheet.tsx': "an email's sender",
  'src/apps/a-list/components/friends/FriendsCalendarsSheet.tsx': 'a friend added from a link, a name with no account',
  'src/apps/going-once/components/inbox/InquiryDrawer.tsx': 'a buyer who wrote in, with no account',
  'src/apps/helm/components/habits/HabitWeek.tsx': 'a day of the week',
  'src/apps/helm/components/who/WhoMark.tsx': 'someone the person told Helm about, with no account',
  'src/apps/nine-lives/components/CatAnniversaryBanners.tsx': 'a cat',
  'src/apps/nine-lives/components/CatAvatarItem.tsx': 'a cat',
  'src/apps/nine-lives/components/CatDetailsModal.tsx': 'a cat',
  'src/apps/nine-lives/components/CatPillSelector.tsx': 'a cat',
  'src/apps/nine-lives/components/SelectedCatPanel.tsx': 'a cat',
  'src/apps/nine-lives/components/VisitFormModal.tsx': 'a cat',
  'src/apps/pinch/components/kitchen/StoreFormSheet.tsx': 'a store',
  'src/apps/pinch/components/shared/SourceMark.tsx': "a recipe's source",
  'src/apps/pinch/components/shared/StoreLogo.tsx': 'a store',
  'src/apps/runway/components/AccountContentsView.tsx': 'an account',
  'src/apps/runway/components/AccountPill.tsx': 'a bank',
  'src/apps/runway/components/BankDot.tsx': 'a bank',
  'src/apps/runway/components/HopRoute.tsx': 'an account',
  'src/apps/runway/components/ItemBadge.tsx': 'an item in a budget',
  'src/apps/runway/components/ItemMark.tsx': 'an item in a budget',
  'src/apps/runway/components/SetHeldView.tsx': 'an item in a budget',
  'src/apps/runway/screens/days/ChecklistScreen.tsx': 'an item in a budget',
};

/** The first letter of something in capitals, unless the rest of it follows (a sentence starting with a capital). */
const FIRST_LETTER =
  /(?:\.charAt\(0\)|\.trim\(\)\[0\]|\.slice\(0, ?1\)|\[\.\.\.[^\]\n]+\]\[0\]|Array\.from\([^\n]{1,60}?\)\[0\])(?:\s*\?\?\s*'[^'\n]*'\))?\s*\??\.toUpperCase\(\)(?!\s*(?:\}\$\{|\+))|(?<!\$)\{[\w.]+\.charAt\(0\)\}/;
const DREAMER_IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'@moondreamsdev\/dreamer-ui\/components'/g;
const PERSON_COLORS = /\b(?:bg|text)-avatar-(?:\d|foreground)\b/;

function reasons(path: string, code: string): string[] {
  const isNative = path.startsWith('native/') || path.startsWith('packages/native-ui/');
  const imports = Array.from(code.matchAll(DREAMER_IMPORT)).flatMap((match) =>
    match[1].split(',').map((name) => name.trim().split(' as ')[0]),
  );
  return [
    ...(!isNative && imports.includes('Avatar') ? ["uses Dreamer UI's Avatar itself"] : []),
    ...(isNative && PERSON_COLORS.test(code) ? ["uses a person's colors itself"] : []),
    ...(isNative && /\bphotoUri\(/.test(code) ? ["draws a person's photo itself"] : []),
    ...(FIRST_LETTER.test(code) ? ["draws a name's first letter"] : []),
  ];
}

const isMark = (path: string, code: string) => reasons(path, code).length > 0;

const SITE = 'src/apps/sample/Row.tsx';
const PHONE = 'native/sample/src/Row.tsx';
/** What got through, cut down, and code that must be left alone. */
const PROOF: [path: string, code: string, fails: boolean, what: string][] = [
  [
    PHONE,
    "const initial = (member) => (member.name?.trim()[0] ?? '?').toUpperCase();",
    true,
    "the circle page's initial",
  ],
  [PHONE, "<View className={cn('h-8 w-8', 'bg-avatar-1')} />", true, 'a person on their own color'],
  [PHONE, '<Image source={{ uri: photoUri(photo) }} />', true, "the map list's own photo circle"],
  [PHONE, '{(look.inviterName ?? look.name).charAt(0).toUpperCase()}', true, "an inviter's initial"],
  [PHONE, '<PersonPicture uid={uid} name={name} photo={photo} />', false, 'the shared picture'],
  [SITE, "import { Avatar, Button } from '@moondreamsdev/dreamer-ui/components';", true, "Dreamer UI's Avatar"],
  [SITE, "import {\n  Avatar,\n} from '@moondreamsdev/dreamer-ui/components';", true, 'the same over several lines'],
  [SITE, '{Array.from(name.trim())[0]?.toUpperCase()}', true, 'a letter by Array.from'],
  [SITE, '<span>{name.charAt(0)}</span>', true, 'a letter as it is written'],
  [SITE, "import UserAvatar from '@/ui/UserAvatar';", false, 'the shared avatar'],
  [SITE, 'text.charAt(0).toUpperCase() + text.slice(1)', false, 'a sentence with a capital'],
  [SITE, '`${text.charAt(0).toUpperCase()}${text.slice(1)}`', false, 'the same in a template'],
  [SITE, '`Remove the ${label.charAt(0).toLowerCase()}${label.slice(1)}`', false, 'a small letter inside a sentence'],
  [SITE, 'const cover = photos.slice(0, 1);', false, 'the first photo of a list'],
];
const unproved = PROOF.filter(([path, code, fails]) => isMark(path, code) !== fails);
if (unproved.length > 0) {
  console.error(
    `check:person-pictures can't be trusted: it got these wrong.\n${unproved
      .map(([, , fails, what]) => `- ${what}: should ${fails ? 'fail' : 'pass'}`)
      .join('\n')}`,
  );
  process.exit(1);
}

const filesUnder = (path: string): string[] =>
  !existsSync(path)
    ? []
    : statSync(path).isFile()
      ? [path]
      : readdirSync(path).flatMap((name) =>
          ['node_modules', 'android', 'ios'].includes(name) ? [] : filesUnder(join(path, name)),
        );
const files = ['src', 'native', 'packages/native-ui'].flatMap(filesUnder).filter((path) => path.endsWith('.tsx'));
const marks = files
  .filter((path) => !SHARED.includes(path))
  .map((path) => ({ path, why: reasons(path, readFileSync(path, 'utf8')) }))
  .filter(({ why }) => why.length > 0);
const found = new Set(marks.map(({ path }) => path));
const problems = [
  ...marks
    .filter(({ path }) => !(path in NOT_A_PERSON))
    .map(
      ({ path, why }) =>
        `${path} ${why.join(' and ')}. If it's a person, draw them with ${path.startsWith('src/') ? 'UserAvatar (src/ui/UserAvatar.tsx)' : 'the app’s one picture of a person (Waybi: src/components/PersonPicture.tsx)'}; if it isn't, say what it is in NOT_A_PERSON.`,
    ),
  ...Object.keys(NOT_A_PERSON)
    .filter((path) => !found.has(path))
    .map((path) => `${path} is listed in NOT_A_PERSON but draws no such mark now; take it off.`),
  ...SHARED.filter((path) => !existsSync(path)).map(
    (path) => `${path} is gone; name what draws a person now in SHARED.`,
  ),
];

if (problems.length > 0) {
  console.error(`A person has one picture everywhere (docs/conventions/design-ux.md):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `People look the same everywhere: ${files.length} files read, ${Object.keys(NOT_A_PERSON).length} marks for other things, ${PROOF.length} samples told apart.`,
);
