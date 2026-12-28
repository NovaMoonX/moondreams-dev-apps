import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Nothing in Waybi lets one person see or reach another without asking whether one of them blocked the other. A new
// database rule, callable or notification that skips the question fails here, unless it is on a list below with the
// reason it may. Run: npm run check:waybi-block-gate. How a block works: docs/decisions/2026-12-28-waybi-blocking.md.
//
// - Rules: every `.read` and `.write` under `waybi` is refused to everyone, is only ever the person whose record it is,
//   or puts the block line in front of every way in. A line beside the ways in, not in front of them, doesn't count.
// - A record only the server writes and one person reads can still be about somebody else, so each of those is listed.
// - Functions: a file with a callable, or one that sends a notification, uses `blocks.ts`.

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const FUNCTIONS = 'functions/src/apps/waybi';

/** Rules that let someone in with no block line, and why a block still holds. By path and kind. */
const RULE_EXCEPTIONS: Record<string, string> = {
  'circles/$cid/meta .read': "the circle's name; a block leaves both in the circle",
  'circles/$cid/meta .write': "a circle being made: nobody else is in it yet, or its maker's own name for it",
  'circles/$cid/members .read':
    'who is in the circle, which both still see; the app shows a level only through `asSeen`, so a block reads as Hidden',
  'circlePlaces/$cid .read': "the circle's own places, which stay with it",
  'circlePlaces/$cid/$pid .write': "the circle's own places, which its members keep together",
  'circlePhotos/$cid .read': 'the picture beside each name in the circle; one that went away would give the block away',
  'circlePicture/$cid .read': "the circle's own picture",
  'circlePicture/$cid .write': "the circle's own picture, changed only by whoever made it",
  'direct/$owner/$viewer .read': 'the end of a one-to-one share; the block ends the share in the same write',
  'access/$owner/$viewer .read': 'the server takes this grant away on a block (`grantUnlessBlocked`)',
  'looks/$owner/$viewer .read': "the asker's own ask; the Live rule asks about the block, and a block ends a running Look",
  'lookSettings/$owner/$viewer .read': 'whether they may ask; a block puts Always allow back to Ask me',
  'historyAsks/$owner/$asker .read': "the asker's own ask; one from someone blocked is kept and never sent (`askDelivery`)",
  'historyYes/$owner/$viewer .read': 'a yes the owner gave; the rule on the day itself asks about the block',
  'checkIns/$owner/$asker .read':
    "the asker's own ask; one from someone blocked is kept and never sent (`askDelivery`)",
};

/** Records only the server writes, each read by the one person named, and whether they say anything about others. */
const SERVER_WRITTEN: Record<string, string> = {
  liveWanted: "whether the person's own circles want them Live; names nobody",
  directTo: 'shares running to the person; the block ends the share, and the mirror goes with it',
  lookOut: 'the asks this person made; one to someone who blocked them stays unanswered',
  myReports: "the person's own reports",
  deletions: "the person's own request to delete their account",
};

/** Files with a callable or a notification that never use blocks.ts, and why. */
const FUNCTION_EXCEPTIONS: Record<string, string> = {
  'deletionCallables.ts': "the caller's own account",
  'inviteCallables.ts': 'making, using and removing from a circle; what members see of each other is up to the grants',
  'nudgeQuietPhones.ts': 'notifies people about their own phone',
  'placeSearchCallable.ts': 'looks up addresses, not people',
  'reportCallables.ts': "the caller's own report",
  'reportDeskJobs.ts': "Waybi's maker only, about the reports' own Drive folder",
  'reportDriveCallables.ts': "Waybi's maker only",
  'reportJobs.ts': 'answers a person about their own report',
  'waybiDevices.ts': "the caller's own phone, and the sending itself, which each sender decides on first",
};

/** Splits on `&&` or `||` outside brackets and quotes. */
function splitTop(rule: string, op: '&&' | '||'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < rule.length; i += 1) {
    const char = rule[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === "'" || char === '"') quote = char;
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (depth === 0 && rule.startsWith(op, i)) {
      parts.push(rule.slice(start, i));
      start = i + 2;
      i += 1;
    }
  }
  return [...parts, rule.slice(start)].map((part) => part.trim());
}

/** The rule without brackets around all of it. */
function bare(rule: string): string {
  const text = rule.trim();
  if (!text.startsWith('(') || !text.endsWith(')')) return text;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    if (text[i] === ')') depth -= 1;
    if (depth === 0 && i < text.length - 1) return text;
  }
  return bare(text.slice(1, -1));
}

/**
 * Whether every way through the rule is closed to someone the record's owner blocked: refused to all, the person
 * themselves (`auth.uid === $own`), or behind the block line for that same person.
 */
function isGated(rule: string, own: string[], person: string | null): boolean {
  const text = bare(rule);
  const ways = splitTop(text, '||');
  if (ways.length > 1) return ways.every((way) => isGated(way, own, person));
  const needs = splitTop(text, '&&');
  if (needs.length > 1) return needs.some((need) => isGated(need, own, person));
  if (text === 'false') return true;
  if (own.some((name) => text === `auth.uid === ${name}` || text === `${name} === auth.uid`)) return true;
  return person !== null && text === `!root.child('waybi/blocks/' + ${person} + '/' + auth.uid).exists()`;
}

type Rules = { [key: string]: Rules | string | boolean };
type Rule = { path: string; kind: '.read' | '.write'; rule: string };

const isNode = (value: unknown): value is Rules => typeof value === 'object' && value !== null;

function rulesUnder(node: Rules, path = ''): Rule[] {
  return Object.entries(node).flatMap(([key, value]): Rule[] => {
    if (key === '.read' || key === '.write') return [{ path, kind: key, rule: String(value) }];
    return isNode(value) ? rulesUnder(value, path ? `${path}/${key}` : key) : [];
  });
}

const varsOf = (path: string) => path.split('/').filter((part) => part.startsWith('$'));
/** Whose record it is: the first person in the path, never the circle, place or phone. */
const personOf = (path: string) =>
  varsOf(path).find((name) => !['$cid', '$pid', '$vid', '$install'].includes(name)) ?? null;

/**
 * Reading: only the person the record belongs to is "themselves"; anyone further down the path is somebody else
 * looking. Writing: anyone the path names writes only their own part.
 */
const passes = ({ path, kind, rule }: Rule) =>
  isGated(rule, kind === '.read' ? [personOf(path) ?? ''].filter(Boolean) : varsOf(path), personOf(path));

const openRules = (rules: Rules) => rulesUnder(rules).filter((rule) => !passes(rule));

/** Records with a reader and no writer but the server: `{ name: ... }` at the top of `waybi`. */
const serverWritten = (rules: Rules) =>
  Object.entries(rules).flatMap(([name, node]) => {
    if (!isNode(node)) return [];
    const all = rulesUnder(node, name);
    const isOpen = (kind: Rule['kind']) => all.some((rule) => rule.kind === kind && bare(rule.rule) !== 'false');
    // One that already has the block line in front needs no word about it.
    const isAsked = all.some((rule) => rule.kind === '.read' && rule.rule.includes('waybi/blocks/'));
    return isOpen('.read') && !isOpen('.write') && !isAsked && all.every(passes) ? [name] : [];
  });

const reaches = (source: string) => /= onCall\b/.test(source) || /\bpushToWaybi\s*\(/.test(source);
/** Imports one of the questions from blocks.ts, and uses it. */
const asksFirst = (source: string) => {
  const names = /import\s*\{([^}]*)\}\s*from '\.\/blocks\.js'/.exec(source)?.[1] ?? '';
  return names
    .split(',')
    .map((name) => name.trim())
    .filter((name) => ['hasBlocked', 'mayHearAbout', 'askDelivery', 'grantUnlessBlocked'].includes(name))
    .some((name) => new RegExp(`\\b${name}\\s*\\(`).test(source));
};

const HELP =
  'Put the block line in front of every way in, or use mayHearAbout or askDelivery (functions/src/apps/waybi/blocks.ts). ' +
  'If a block already holds here, add it to the list in scripts/checks/waybiBlockGate.ts with the reason.';

const LINE = "!root.child('waybi/blocks/' + $uid + '/' + auth.uid).exists()";
const IN_CIRCLE = "root.child('waybi/circles/x/members/' + auth.uid).exists()";
const read = (path: string, rule: string): Rule => ({ path, kind: '.read', rule });

check('a rule that lets others in needs the block line in front of every way in', () => {
  assert.equal(
    passes(read('live/$uid', `auth != null && (auth.uid === $uid || (${LINE} && (${IN_CIRCLE} || true)))`)),
    true,
  );
  assert.equal(passes(read('live/$uid', `auth != null && (auth.uid === $uid || ${IN_CIRCLE})`)), false);
  // Beside the ways in, not in front of them: whoever the second way lets in is never asked about.
  assert.equal(
    passes(read('live/$uid', `auth != null && (auth.uid === $uid || (${LINE} && ${IN_CIRCLE}) || ${IN_CIRCLE})`)),
    false,
  );
  assert.equal(passes(read('live/$uid', `auth != null && (auth.uid === $uid || (${LINE} || ${IN_CIRCLE}))`)), false);
});

check('the block line has to be about the person whose record it is', () => {
  const other = LINE.replace('$uid', '$viewer');
  assert.equal(passes(read('live/$uid', `auth != null && ${other} && ${IN_CIRCLE}`)), false);
  assert.equal(passes(read('placeNow/$cid/$uid', `auth != null && ${LINE} && ${IN_CIRCLE}`)), true);
  assert.equal(passes(read('placeNow/$cid/$uid', `auth != null && ${IN_CIRCLE}`)), false);
});

check('reading a record about someone else is never "your own", even when the path names you', () => {
  assert.equal(
    passes(read('looks/$owner/$viewer', 'auth != null && (auth.uid === $owner || auth.uid === $viewer)')),
    false,
  );
  assert.equal(passes(read('looks/$owner', 'auth != null && auth.uid === $owner')), true);
  assert.equal(
    passes({ path: 'circlePhotos/$cid/$uid', kind: '.write', rule: 'auth != null && auth.uid === $uid' }),
    true,
  );
});

check('a record only the server writes needs a word, unless the block line is in front of it', () => {
  const own = 'auth != null && auth.uid === $uid';
  assert.deepEqual(serverWritten({ lookOut: { $uid: { '.read': own } } }), ['lookOut']);
  assert.deepEqual(serverWritten({ mine: { $uid: { '.read': own, '.write': own } } }), []);
  assert.deepEqual(serverWritten({ now: { $uid: { '.read': `${LINE} && ${IN_CIRCLE}`, '.write': false } } }), []);
});

check('a function that sends or is called has to use blocks.ts, not only import it', () => {
  const push = 'await pushToWaybi(root, [to], push);';
  assert.equal(reaches(push), true);
  assert.equal(asksFirst(push), false);
  assert.equal(asksFirst(`import { askDelivery } from './blocks.js';\n${push}`), false);
  assert.equal(asksFirst(`import { askDelivery } from './blocks.js';\nawait askDelivery(s, a, b);\n${push}`), true);
});

const waybi = (JSON.parse(readFileSync('database.rules.json', 'utf8')) as { rules: { waybi: Rules } }).rules.waybi;

check('every database rule asks about a block, or is on the list with its reason', () => {
  const open = openRules(waybi).map(({ path, kind }) => `${path} ${kind}`);
  assert.deepEqual(
    open.filter((key) => !(key in RULE_EXCEPTIONS)),
    [],
    `These rules let someone in past a block. ${HELP}`,
  );
  assert.deepEqual(
    Object.keys(RULE_EXCEPTIONS).filter((key) => !open.includes(key)),
    [],
    'These are on the list for nothing; take them off.',
  );
});

check('every record only the server writes is on the list, with what it says about others', () => {
  const written = serverWritten(waybi);
  assert.deepEqual(
    written.filter((name) => !(name in SERVER_WRITTEN)),
    [],
    `The server writes these for someone to read. Do they say anything about another person? ${HELP}`,
  );
  assert.deepEqual(
    Object.keys(SERVER_WRITTEN).filter((name) => !written.includes(name)),
    [],
    'These are on the list for nothing; take them off.',
  );
});

check('every callable and notification asks about a block, or is on the list with its reason', () => {
  const files = readdirSync(FUNCTIONS).filter((file) => file.endsWith('.ts'));
  const silent = files.filter((file) => {
    const source = readFileSync(`${FUNCTIONS}/${file}`, 'utf8');
    return reaches(source) && !asksFirst(source);
  });
  assert.deepEqual(
    silent.filter((file) => !(file in FUNCTION_EXCEPTIONS)),
    [],
    `These reach people without asking about a block. ${HELP}`,
  );
  assert.deepEqual(
    Object.keys(FUNCTION_EXCEPTIONS).filter((file) => !silent.includes(file)),
    [],
    'These are on the list for nothing; take them off.',
  );
});

console.log(`\n${passed} checks passed`);
