// Waybi's rules in the app (src/rules/rulesModel.ts): who is asked, when, and in which words. The app has no test runner,
// so this runs the pure functions with Node's type stripping. Run: npm run -s rules:check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { WAYBI_RULES, WAYBI_RULES_VERSION } from '../../../packages/shared/src/waybi/copy/rules.ts';
import { agreedVersion, fromSaved, RULE_POINTS, rulesStep, shouldSendAgain, toSaved } from '../src/rules/rulesModel.ts';

const known = (saved, server, isTimeUp = false, wasSent = false) => ({ saved, server, isTimeUp, wasSent });
const source = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

const cases = [
  ['a yes on this phone opens Waybi with no signal, and asks nobody twice', () => {
    assert.equal(rulesStep(known(1, undefined), 1), 'agreed');
    assert.equal(rulesStep(known(1, undefined, true), 1), 'agreed');
    assert.equal(rulesStep(known(1, 0), 1), 'agreed');
  }],
  ['a yes on another phone counts here', () => assert.equal(rulesStep(known(0, 1), 1), 'agreed')],
  ['nobody gets in without a yes, whatever the server says or does not say', () => {
    assert.equal(rulesStep(known(0, 0), 1), 'needed');
    assert.equal(rulesStep(known(0, undefined, true), 1), 'needed');
    assert.equal(rulesStep(known(0, undefined), 1), 'checking');
  }],
  ['a late answer from the server still counts', () => assert.equal(rulesStep(known(0, 1, true), 1), 'agreed')],
  ['new rules ask everyone again, once', () => {
    assert.equal(rulesStep(known(1, 1), 2), 'needed');
    assert.equal(rulesStep(known(2, 1), 2), 'agreed');
  }],
  ['a yes that never reached the server is sent again, and only then', () => {
    assert.equal(shouldSendAgain(known(1, 0), 1), true);
    assert.equal(shouldSendAgain(known(1, undefined), 1), false);
    assert.equal(shouldSendAgain(known(1, 1), 1), false);
    assert.equal(shouldSendAgain(known(0, 0), 1), false);
  }],
  ['a yes that went with a deleted account is never written back, and they are asked again if they return', () => {
    assert.equal(shouldSendAgain(known(1, 0, false, true), 1), false);
    assert.equal(rulesStep(known(1, 0, false, true), 1), 'needed');
    assert.equal(rulesStep(known(1, undefined, true, true), 1), 'agreed', 'no signal still holds nobody up');
  }],
  ['the phone keeps its copy as it was given', () => {
    assert.deepEqual(fromSaved(toSaved(1, true)), { saved: 1, wasSent: true });
    assert.deepEqual(fromSaved(toSaved(2, false)), { saved: 2, wasSent: false });
    for (const text of [null, '', '1', 'nonsense', '[]']) assert.equal(fromSaved(text).saved, 0, String(text));
  }],
  ['only a whole version number counts as a yes', () => {
    assert.equal(agreedVersion({ version: 1, at: 5 }), 1);
    for (const nothing of [null, undefined, {}, '', 'yes', -1, 0, 1.5, { version: '' }, true, Number.NaN])
      assert.equal(agreedVersion(nothing), 0, String(nothing));
  }],
  ['the screen keeps the approved points, and the full rules hold each of them', () => {
    assert.deepEqual(RULE_POINTS.map(({ text }) => text), [
      'Share your own spot. Never trick or push anyone into sharing theirs.',
      'Never use Waybi to follow, scare or control someone.',
      'Keep names, pictures and words kind. Nothing hateful, sexual or violent.',
      'Be yourself, and be 13 or older.',
    ]);
    const full = WAYBI_RULES.map(({ title, body }) => `${title} ${body}`).join(' ');
    for (const word of [/trick, push or force/, /stalk, threaten, bully or control/, /hateful, sexual, violent/, /13 and older/, /close the account/, /block or report/])
      assert.match(full, word);
    assert.ok(WAYBI_RULES_VERSION >= 1);
  }],
  ['nothing of Waybi runs ahead of the rules', () => {
    const layout = source('app/_layout.tsx');
    assert.match(layout, /const isIn = ready && signedIn && agreed;/);
    assert.match(layout, /useAfterSignIn\(isIn &&/);
    assert.match(layout, /useReportNews\(isIn &&/);
    assert.match(source('permissions/PermissionWatch.tsx'), /user && hasAgreed \? <Watch/, 'location never starts before the yes');
    const screen = source('app/rules.tsx');
    assert.match(screen, /<BreakFromAll\b/, 'someone already sharing can stop being seen without agreeing');
    assert.match(screen, /push\('\/delete-account'\)/, 'and delete their account (Apple 5.1.1(v))');
    assert.match(source('auth/signIn.ts'), /await forgetRules\(signedIn\)/, 'the next person on this phone is asked themselves');
  }],
];

const failures = cases.flatMap(([name, run]) => {
  try {
    run();
    return [];
  } catch (error) {
    return [`${name}: ${error.message}`];
  }
});
if (failures.length > 0) {
  console.error(`Waybi's rules are wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Waybi's rules: ${cases.length} checks passed.`);
