import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as server from '../../functions/src/pipeline/ownerItemKey.ts';
import { recordThenPublish } from '../../functions/src/pipeline/ownerRecordOrder.ts';
import {
  isForOwner,
  parseStatus,
  summarizeCi,
  toItemKey,
  withBodyItems,
} from '../ownerInbox/inbox.ts';
import {
  collectOwnerLines,
  collectOwnerReview,
  fetchAnswers,
  readAnswersResponse,
  reviewOwnerLines,
  scanOwnerText,
  toAnswerId,
  type Revision,
} from '../ownerInbox/ownerReview.ts';
import { MAX_STATUS_PAGES, waitForRun } from '../ownerInbox/ownerReviewRun.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const now = (text: string | null, source: Revision['source']): Revision => ({ text, source, at: Infinity, isCurrent: true });
const was = (text: string | null, source: Revision['source'], at: number): Revision => ({ text, source, at, isCurrent: false });

const status = `<!-- pr-status -->
## 📋 Status · ready when you are · abc1234

**Must do before merge**
- [ ] Create the PUSH_KEY secret (to do) (who: owner)
- [x] Fix the red check. (who: you)

**Should do**
- [ ] Should late alerts show their time? (who: owner)
  - Yes (Recommended)
  - No
- [x] Pick the header (who: owner)
- [x] Turn on the switch (who: owner) (owner: done)
- The updates are every 5 minutes, not live (who: owner)

\`\`\`markdown
- [ ] <a template line> (who: owner)
\`\`\`
<!-- - [ ] hidden draft (who: owner) -->
`;

const body = `## Decisions for Nova
- [ ] Should late alerts show their time? (who: owner)
  - Yes (Recommended)
  - No
- [ ] Answers only count from the dashboard (who: owner)
`;

// Every owner line counts, ticked, boxed or not, and one inside an HTML comment too; a fenced template doesn't, nor lines
// for anyone else.
const lines = collectOwnerLines(status, null);
assert.deepEqual(
  lines.map((line) => [line.text, line.isTicked, line.hasBox, line.isHidden]),
  [
    ['Create the PUSH_KEY secret', false, true, false],
    ['Should late alerts show their time?', false, true, false],
    ['Pick the header', true, true, false],
    ['Turn on the switch', true, true, false],
    ['The updates are every 5 minutes, not live', false, false, false],
    ['hidden draft', false, false, true],
  ],
);
// A question's options are part of what its answer is recorded under; a `(to do)` step's nested lines aren't options.
const question = lines[1];
assert.deepEqual(question.options, ['yes (recommended)', 'no']);
assert.equal(question.recordKey, 'should late alerts show their time?\n- yes (recommended)\n- no');
assert.equal(question.id, toAnswerId(question.recordKey));
assert.equal(lines[0].id, toAnswerId(toItemKey('- [ ] Create the PUSH_KEY secret')));
assert.deepEqual(
  scanOwnerText('- [ ] Make the key (to do) (who: owner)\n  - Open Settings\n  - Add it').lines[0].options,
  [],
);

// M1: every list form GitHub renders is read, and every `(who: …)` tag on a line.
const forms = scanOwnerText(
  [
    '+ [ ] Plus bullet (who: owner)',
    '1. [ ] Numbered (who: owner)',
    '2) [ ] Numbered with a bracket (who: owner)',
    '> - [ ] Quoted (who: owner)',
    '> > * [ ] Quoted twice (who: owner)',
    '<sub>- [ ] Behind a tag (who: owner)',
    '- [ ] Second tag names me (who: me) (who: owner)',
    '- [ ] Listed with others (who: you, owner)',
    '- [ ] Not mine (who: me) (who: you)',
    'Prose that names (who: owner) is no list line',
  ].join('\n'),
).lines;
assert.deepEqual(
  forms.map((line) => [line.key, line.isDashboardBox]),
  [
    ['plus bullet', false],
    ['numbered', false],
    ['numbered with a bracket', false],
    ['quoted', false],
    ['quoted twice', false],
    ['behind a tag', false],
    ['second tag names me', true],
    ['listed with others', true],
  ],
);
assert.equal(isForOwner('- [ ] x (who: me) (who: owner)'), true);
assert.equal(server.isForOwner('- [ ] x (who: me) (who: owner)'), true);
// A line rewritten from `+` or `1.` to `- [ ]` is the same item, so an answer to either covers it.
assert.equal(server.toLineKey('1. [ ] Numbered (who: owner)'), server.toLineKey('- [ ] Numbered (who: owner)'));
const plain = reviewOwnerLines(collectOwnerReview([now('+ [ ] Plus bullet (who: owner)', 'body')]), { ok: true, ids: new Set() });
assert.ok(plain.lines.some((line) => line.includes('Plus bullet') && line.includes('no `>`, `+`, number or HTML')));
const hidden = reviewOwnerLines(collectOwnerReview([now(status, 'status')]), { ok: true, ids: new Set() });
assert.ok(hidden.lines.some((line) => line.includes('hidden draft') && line.includes('HTML comment')));
// A comment on the same line as a shown ask doesn't hide it.
assert.equal(scanOwnerText('- [ ] Shown (who: owner) <!-- note -->').lines[0].isHidden, false);
assert.equal(scanOwnerText('<!--\n- [ ] Inside a long comment (who: owner)\n-->').lines[0].isHidden, true);

// M1: a fence hides only what GitHub shows as code; one that never closes, or that GitHub would end early, fails.
const fenced = (text: string) => scanOwnerText(text);
assert.equal(fenced('```\n- [ ] In code (who: owner)\n```').lines.length, 0);
assert.equal(fenced('```\n- [ ] In code (who: owner)\n```').hasUnclearFence, false);
assert.equal(fenced('~~~~\n```\n- [ ] Still code (who: owner)\n~~~~').lines.length, 0);
const unclosed = fenced('Text\n```\n- [ ] After an open fence (who: owner)');
assert.equal(unclosed.hasUnclearFence, true);
// Its lines are still read, so a version in the history can't hide one either.
assert.deepEqual(unclosed.lines.map((line) => line.key), ['after an open fence']);
// A shorter run of backticks doesn't close a longer fence, and an info string can't close one.
assert.equal(fenced('````\n```\n````\n- [ ] Shown again (who: owner)').lines.length, 1);
assert.equal(fenced('````\n```\n````\n- [ ] Shown again (who: owner)').hasUnclearFence, false);
assert.equal(fenced('```\n```js\n- [ ] Still code (who: owner)\n```').lines.length, 0);
// An indented code block isn't a fence, so it opens nothing.
assert.equal(fenced('    ```\n- [ ] Shown (who: owner)\n    ```').lines.length, 1);
// A fence inside a list item ends with the item: the next line out of it is read, and the check fails on it.
const itemFence = fenced('- item\n  ```\n  - [ ] In the item’s code (who: owner)\n- [ ] Out of the item (who: owner)\n  ```');
assert.deepEqual(itemFence.lines.map((line) => line.key), ['out of the item']);
assert.equal(itemFence.hasUnclearFence, true);
const quoteFence = fenced('> ```\n> - [ ] Quoted code (who: owner)\n- [ ] Out of the quote (who: owner)');
assert.deepEqual(quoteFence.lines.map((line) => line.key), ['out of the quote']);
assert.equal(quoteFence.hasUnclearFence, true);
assert.equal(fenced('- ```\n  - [ ] Item code (who: owner)\n  ```\n- [ ] After (who: owner)').lines.length, 1);
// A fence mark inside an HTML comment opens nothing.
assert.equal(fenced('<!-- ``` -->\n- [ ] Shown (who: owner)').lines.length, 1);
assert.equal(fenced('<!--\n```\n-->\n- [ ] Shown (who: owner)\n<!--\n```\n-->').lines.length, 1);
const unclearReview = reviewOwnerLines(collectOwnerReview([now('```\n- [ ] x (who: owner)', 'body')]), { ok: true, ids: new Set([toAnswerId('x')]) });
assert.equal(unclearReview.isPassing, false);
assert.ok(unclearReview.lines.some((line) => line.includes('never closes')));
// Even with no owner line, a fence that may hide one fails.
const onlyFence = reviewOwnerLines(collectOwnerReview([now('```\nnothing here', 'body')]), null);
assert.equal(onlyFence.isPassing, false);
assert.equal(onlyFence.title, 'The text may hide items for Nova');

// The body adds its own lines once; a line both list is one item.
const all = collectOwnerLines(status, body);
assert.equal(all.length, 7);
assert.equal(all.filter((line) => line.source === 'body').length, 1);

// No owner lines: passes without asking anyone.
const none = reviewOwnerLines(collectOwnerLines('<!-- pr-status -->\n- [ ] Tidy up (who: me)', null), null);
assert.equal(none.isPassing, true);
assert.equal(none.title, 'No items for Nova');

// Nothing answered: fails and lists each item, saying why a ticked or boxless one can't be answered as it is.
const empty = reviewOwnerLines(all, { ok: true, ids: new Set() });
assert.equal(empty.isPassing, false);
assert.equal(empty.waiting.length, 7);
assert.match(empty.title, /7 items still wait on Nova/);
assert.ok(empty.lines.some((line) => line.includes('Pick the header') && line.includes('untick it')));
assert.ok(empty.lines.some((line) => line.includes('every 5 minutes') && line.includes('can’t show it')));

// A tick, even with the dashboard's own note, proves nothing without a record.
const ticked = reviewOwnerLines(all, {
  ok: true,
  ids: new Set(all.filter((line) => !line.isTicked).map((line) => line.id)),
});
assert.equal(ticked.isPassing, false);
assert.deepEqual(ticked.waiting.map((line) => line.text), ['Pick the header', 'Turn on the switch']);

// Every line recorded: passes.
const answered = new Set(all.map((line) => line.id));
assert.equal(reviewOwnerLines(all, { ok: true, ids: answered }).isPassing, true);

// A line reworded after its answer is a new item; a change of box, tags or a closing full stop is not.
const reworded = collectOwnerLines(status.replace('Pick the header', 'Pick the new header'), body);
assert.equal(reviewOwnerLines(reworded, { ok: true, ids: answered }).waiting.length, 1);
const retagged = collectOwnerLines(
  status.replace('- [x] Pick the header (who: owner)', '- [ ] Pick the header. (pick any) (who: owner, me)'),
  body,
);
assert.equal(reviewOwnerLines(retagged, { ok: true, ids: answered }).isPassing, true);
// Changed options are a new item too, so an answer to the old options no longer counts.
const reoptioned = collectOwnerLines(status.replace('  - No\n', '  - No\n  - Only for alerts over an hour\n'), body);
assert.deepEqual(reviewOwnerLines(reoptioned, { ok: true, ids: answered }).waiting.map((line) => line.text), [
  'Should late alerts show their time?',
]);

// M1: a line once raised stays. One removed from the body, or reworded, waits on its newest earlier wording until the
// dashboard records an answer to it; the message gives that wording and how to put it back.
const raised = '- [ ] Should the map update live? (who: owner)\n  - Every minute\n  - Every 5 minutes';
const history = (current: string) => [
  now(null, 'status'),
  now(current, 'body'),
  was('Intro', 'body', 1),
  was(`Intro\n${raised.replace('Every 5 minutes', 'Every 10 minutes')}`, 'body', 2),
  was(`Intro\n${raised}`, 'body', 3),
];
const removed = collectOwnerReview(history('Intro, the ask deleted'));
assert.deepEqual(removed.lines.map((line) => [line.text, line.isEarlier, line.options]), [
  ['Should the map update live?', true, ['every minute', 'every 5 minutes']],
]);
const removedReview = reviewOwnerLines(removed, { ok: true, ids: new Set() });
assert.equal(removedReview.isPassing, false);
assert.ok(
  removedReview.lines.some(
    (line) =>
      line.includes('Should the map update live? (options: every minute; every 5 minutes)') &&
      line.includes('reworded or removed') &&
      line.includes('Earlier wording') &&
      line.includes('Not doing it'),
  ),
);
// An answer to an older version of it doesn't count; one to its newest wording does.
const older = collectOwnerReview(history('Intro'));
const oldId = toAnswerId(server.toRecordKey('should the map update live?', ['every minute', 'every 10 minutes']));
assert.equal(reviewOwnerLines(older, { ok: true, ids: new Set([oldId]) }).isPassing, false);
assert.equal(reviewOwnerLines(older, { ok: true, ids: new Set([removed.lines[0].id]) }).isPassing, true);
// Put back as written, it's the current line again and the same item.
const restored = collectOwnerReview(history(`**Earlier wording**\n${raised}`));
assert.deepEqual(restored.lines.map((line) => [line.isEarlier, line.id]), [[false, removed.lines[0].id]]);
// A question whose options changed and is still there needs its newest options answered, not each older set.
const stillThere = collectOwnerReview(history(raised.replace('Every 5 minutes', 'Every 15 minutes')));
assert.equal(stillThere.lines.length, 1);
assert.equal(stillThere.lines[0].isEarlier, false);
assert.deepEqual(stillThere.lines[0].options, ['every minute', 'every 15 minutes']);
// An older status comment's lines count too; a ticked earlier version is no answer.
const oldStatus = collectOwnerReview([
  now('<!-- pr-status -->\n- [ ] New ask (who: owner)', 'status'),
  now(null, 'body'),
  was('<!-- pr-status -->\n- [x] Old ask (who: owner) (owner: done)', 'status', 5),
]);
assert.deepEqual(oldStatus.lines.map((line) => [line.text, line.source, line.isEarlier]), [
  ['New ask', 'status', false],
  ['Old ask', 'status', true],
]);

// Answers that couldn't be read fail closed.
const unread = reviewOwnerLines(all, { ok: false, reason: 'it answered 503' });
assert.equal(unread.isPassing, false);
assert.match(unread.lines[0], /503/);
assert.equal(reviewOwnerLines(all, null).isPassing, false);
// A history that couldn't be read fails too, though no line is listed.
assert.equal(reviewOwnerLines({ lines: [], problems: ["Couldn't read the PR's edit history"], notes: [] }, null).isPassing, false);

// The answer service's reply is read strictly.
const id = toAnswerId('x');
assert.deepEqual(readAnswersResponse(7, 200, { result: { prNumber: 7, answered: [id] } }), {
  ok: true,
  ids: new Set([id]),
});
assert.equal(readAnswersResponse(7, 200, { result: { prNumber: 8, answered: [id] } }).ok, false);
assert.equal(readAnswersResponse(7, 200, { result: { prNumber: 7, answered: ['the words'] } }).ok, false);
assert.equal(readAnswersResponse(7, 200, { result: { prNumber: 7 } }).ok, false);
assert.equal(readAnswersResponse(7, 500, { error: { status: 'INTERNAL' } }).ok, false);
// More records than one read returns is an error from the server (resource-exhausted), never a short list.
assert.equal(readAnswersResponse(7, 429, { error: { status: 'RESOURCE_EXHAUSTED' } }).ok, false);
assert.equal(readAnswersResponse(7, 200, null).ok, false);
assert.match(read('functions/src/pipeline/ownerAnswers.ts'), /export const MAX_LISTED = 100;/);
assert.match(read('functions/src/pipeline/ownerAnswers.ts'), /limit\(MAX_LISTED \+ 1\)/);

// Against a fake answer service: unanswered fails, a record makes it pass, a broken or missing service fails closed.
const records = new Set<string>();
const fake = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    const { data } = JSON.parse(Buffer.concat(chunks).toString()) as { data: { prNumber: number } };
    if (data.prNumber === 500) {
      response.writeHead(500).end('{}');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ result: { prNumber: data.prNumber, answered: [...records] } }));
  });
});
await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', resolve));
const address = fake.address();
const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
const one = collectOwnerLines(null, '- [ ] Should the map update live? (who: owner)');
assert.equal(reviewOwnerLines(one, await fetchAnswers(url, 42)).title, '1 item still waits on Nova');
records.add(one[0].id);
assert.equal(reviewOwnerLines(one, await fetchAnswers(url, 42)).isPassing, true);
assert.equal(reviewOwnerLines(one, await fetchAnswers(url, 500)).isPassing, false);
fake.close();
assert.equal(reviewOwnerLines(one, await fetchAnswers('http://127.0.0.1:9/', 42, 2_000)).isPassing, false);

// The runner's exit code follows the verdict, the saved history included.
const dir = mkdtempSync(join(tmpdir(), 'owner-review-'));
const runSaved = (saved: object, name: string) => {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify({ prNumber: 42, body, statusBody: null, ...saved }));
  return spawnSync(process.execPath, ['scripts/ownerInbox/ownerReviewRun.ts', 'check', '--dry-run', '--from', path], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
  });
};
const bodyIds = collectOwnerLines(null, body).map((line) => line.id);
assert.equal(runSaved({ answered: [] }, 'none').status, 1);
assert.match(runSaved({ answered: [] }, 'none').stdout, /2 items still wait on Nova/);
assert.equal(runSaved({ answered: bodyIds }, 'all').status, 0);
assert.equal(runSaved({ answered: null }, 'unread').status, 1);
const withHistory = runSaved({ answered: bodyIds, history: [{ source: 'body', text: `${body}- [ ] Gone now (who: owner)`, at: 1 }] }, 'history');
assert.equal(withHistory.status, 1);
assert.match(withHistory.stdout, /Gone now .*reworded or removed/);

// The dashboard's server reads lines the same way: its copy of the reading is the script's, word for word.
const shared = (text: string) =>
  text.slice(text.indexOf('/** A list line as GitHub renders one'), text.indexOf('// ---- End of the shared reading. ----'));
assert.ok(shared(read('functions/src/pipeline/ownerItemKey.ts')).length > 1000);
assert.equal(shared(read('scripts/ownerInbox/ownerReview.ts')), shared(read('functions/src/pipeline/ownerItemKey.ts')));
const fixtures = [
  ...status.split('\n'),
  ...body.split('\n'),
  '* [X] Ship it!! (who: Owner / you) (owner: not doing it)',
  '- [ ]   Spaced    out   words (to do) (who: owner)',
  '- [ ] Mixed (who: me)',
  '- [ ] Two tags (who: me) (who: owner)',
];
fixtures.forEach((line) => {
  assert.equal(server.toItemKey(line), toItemKey(line), line);
  assert.equal(server.isForOwner(line), isForOwner(line), line);
  assert.equal(server.toAnswerId(toItemKey(line)), toAnswerId(toItemKey(line)), line);
});
// The merge gate counts the same items, by their newest record keys.
const items = server.listOwnerItems(status, body);
assert.deepEqual(Array.from(items.keys()), all.map((line) => line.key));
assert.deepEqual(
  Array.from(items.values()).map((keys) => Array.from(keys)),
  all.map((line) => [line.recordKey]),
);

// Minor: the server records only lines GitHub holds now, by the words the dashboard showed, options and all.
assert.deepEqual(server.findRecordKeys('Should late alerts show their time?', status, body), [question.recordKey]);
assert.deepEqual(server.findRecordKeys('Should late alerts show their time? (gone)', status, body), []);
assert.deepEqual(server.findRecordKeys('Pick the header', null, body), []);
// The dashboard's words are made safe for markdown; they still find their line.
assert.deepEqual(server.findRecordKeys('Use &lt;b&gt; &amp; ask @\u200bnova', '- [ ] Use <b> & ask @nova (who: owner)'), [
  'use <b> & ask @nova',
]);

// What the dashboard sends back for a line (its shown words) maps to the line's own key.
const parsed = parseStatus(status, '2026-12-22T10:00:00Z');
parsed.ownerItems.forEach((item) => {
  assert.ok(lines.some((line) => line.key === server.toItemKey(item.text)), item.text);
});

// The inbox adds the PR body's owner lines after the status comment's, once each, and skips quoted ones.
const withBody = withBodyItems(parsed, `${body}\n\`\`\`\n- [ ] quoted (who: owner)\n\`\`\``);
assert.deepEqual(
  withBody?.ownerItems.slice(parsed.ownerItems.length).map((item) => item.text),
  ['Answers only count from the dashboard'],
);
assert.equal(withBodyItems(null, body), null);
assert.equal(parseStatus('- [ ] Two tags (who: me) (who: owner)', '').ownerItems[0]?.text, 'Two tags');

// The gate isn't a code check: it never turns the inbox's CI red.
assert.equal(
  summarizeCi([
    { id: 1, name: 'Typecheck', status: 'completed', conclusion: 'success' },
    { id: 2, name: 'Owner review', status: 'completed', conclusion: 'failure' },
  ]),
  'green',
);

// M2: the record is written before the GitHub step that re-runs the check, and taken back when that step fails.
const order: string[] = [];
const undoable = (name: string, isUndoFailing = false) => async () => {
  order.push(`record ${name}`);
  return async () => {
    order.push(`undo ${name}`);
    if (isUndoFailing) throw new Error('undo failed');
  };
};
const done = await recordThenPublish(undoable('a'), async () => (order.push('publish a'), 'ok'), (result) => result === 'ok');
assert.deepEqual(done, { stage: 'done', result: 'ok' });
const refusedByGithub = await recordThenPublish(undoable('b'), async () => (order.push('publish b'), 'no'), (result) => result === 'ok');
assert.deepEqual(refusedByGithub, { stage: 'publish', result: 'no', isUndone: true });
const thrown = await recordThenPublish(undoable('c'), async () => {
  order.push('publish c');
  throw new Error('offline');
}, () => true);
assert.equal(thrown.stage, 'thrown');
assert.equal(thrown.stage === 'thrown' && thrown.isUndone, true);
const undoErrors: unknown[] = [];
const stuck = await recordThenPublish(undoable('d', true), async () => 'no', (result) => result === 'ok', (error) => undoErrors.push(error));
assert.deepEqual(stuck, { stage: 'publish', result: 'no', isUndone: false });
assert.equal(undoErrors.length, 1);
const notSaved = await recordThenPublish(
  async () => {
    throw new Error('firestore down');
  },
  async () => (order.push('publish e'), 'ok'),
  () => true,
);
assert.equal(notSaved.stage, 'record');
assert.deepEqual(order, [
  'record a', 'publish a',
  'record b', 'publish b', 'undo b',
  'record c', 'publish c', 'undo c',
  'record d', 'undo d',
]);
// Both callables use it, and neither writes a record after its GitHub step any more.
const callables = read('functions/src/pipeline/answerPipelineQuestions.ts');
assert.equal((callables.match(/recordThenPublish\(/g) ?? []).length, 2);
assert.doesNotMatch(callables, /recordOwnerItems|recordOwnerAnswers|forgetOwnerAnswer\(/);

// M3: the re-run waits for a check run still going, then re-runs it; it gives back a run still going, or none, only
// once its time is up, and the runner then fails.
const clock = { at: 0 };
const fakeNow = () => clock.at;
const runs = (statuses: (string | null)[]) => async () => {
  const next = statuses.shift() ?? null;
  clock.at += 10;
  return next === null ? null : { id: 1, status: next, head_sha: 'abc', run_attempt: 1 };
};
const finished = await waitForRun(runs(['in_progress', 'queued', 'in_progress', 'completed']), { stepMs: 0, maxMs: 1_000, findMs: 100, now: fakeNow });
assert.equal(finished?.status, 'completed');
clock.at = 0;
const going = await waitForRun(runs(Array(200).fill('in_progress')), { stepMs: 0, maxMs: 500, findMs: 100, now: fakeNow });
assert.equal(going?.status, 'in_progress');
assert.ok(clock.at >= 500);
clock.at = 0;
assert.equal(await waitForRun(runs([null, null, null, null, null, null, null, null, null, null, null, null]), { stepMs: 0, maxMs: 1_000, findMs: 50, now: fakeNow }), null);
clock.at = 0;
const late = await waitForRun(runs([null, null, 'completed']), { stepMs: 0, maxMs: 1_000, findMs: 100, now: fakeNow });
assert.equal(late?.status, 'completed');
const runner = read('scripts/ownerInbox/ownerReviewRun.ts');
assert.match(runner, /if \(failed\.length > 0\) \{[\s\S]*process\.exitCode = 1;/);
assert.doesNotMatch(runner, /still going after three minutes/);

// Minor: the re-run takes comments only from those the check trusts, and waits inside its own timeout.
const workflow = read('.github/workflows/owner-review.yml');
assert.match(workflow, /contains\(fromJSON\('\["OWNER", "MEMBER", "COLLABORATOR"\]'\), github\.event\.comment\.author_association\)/);
assert.match(workflow, /rerun:[\s\S]*timeout-minutes: 30/);
// The check reads as many pages of comments as the dashboard's server does for the status comment.
assert.equal(
  MAX_STATUS_PAGES,
  Number(callables.match(/const MAX_STATUS_PAGES = (\d+);/)?.[1]),
);
// The rules matrix runs in CI.
assert.match(read('.github/workflows/check-firestore-indexes.yml'), /npm run check:owner-answers-rules/);

// Confirm all: a session can propose the owner's chat answer, but only her tap on the dashboard records it.
const asked = '- [ ] Keep the question when someone leaves? (who: owner)\n  - Yes, keep it (Recommended)\n  - No, drop it';
const proposed = '- [ ] Keep the question when someone leaves? (who: owner)\n  - Answered in chat: "Keep the question" (Dec 23, 3:33 PM ET) (Recommended)\n  - Yes, keep it\n  - No, drop it';
const [askedLine] = collectOwnerLines(null, asked);
const [proposedLine] = collectOwnerLines(null, proposed);
// Proposing it changes nothing on its own: the line still waits for Nova.
assert.equal(reviewOwnerLines([proposedLine], { ok: true, ids: new Set() }).isPassing, false);
// It is the same item, so it isn't counted twice, but its options changed, so an answer to the old options no longer counts.
assert.equal(proposedLine.key, askedLine.key);
assert.notEqual(proposedLine.id, askedLine.id);
assert.equal(reviewOwnerLines([proposedLine], { ok: true, ids: new Set([askedLine.id]) }).isPassing, false);
// A session ticking it as well doesn't count: only a record from the dashboard does.
const tickedBySession = collectOwnerLines(null, proposed.replace('- [ ]', '- [x]'));
const tickedReview = reviewOwnerLines(tickedBySession, { ok: true, ids: new Set() });
assert.equal(tickedReview.isPassing, false);
assert.ok(tickedReview.lines.some((line) => line.includes('not from the dashboard')));
// Her record for the line as proposed passes it.
assert.equal(reviewOwnerLines([proposedLine], { ok: true, ids: new Set([proposedLine.id]) }).isPassing, true);
// The server records her confirmed chat answer only while the line still offers those words, so a session can't swap them after she read them.
const proposedWithLink = proposed.replace('(Dec 23, 3:33 PM ET)', '([Dec 23, 3:33 PM ET](https://claude.ai/messages/x))');
const confirmed = 'Answered in chat: "Keep the question" (Dec 23, 3:33 PM ET)';
const keysNow = server.findRecordKeys('Keep the question when someone leaves?', proposedWithLink);
assert.equal(keysNow.length, 1);
assert.deepEqual(server.keepChatChoice(keysNow, [confirmed]), keysNow);
const swapped = server.findRecordKeys('Keep the question when someone leaves?', proposedWithLink.replace('Keep the question"', 'Drop the question"'));
assert.deepEqual(server.keepChatChoice(swapped, [confirmed]), []);
// An ordinary pick keeps every key, as before.
assert.deepEqual(server.keepChatChoice(swapped, ['No, drop it']), swapped);
// Records are written only by the owner's callables, and each checks her admin sign-in before anything else.
const recordWriters = ['pipeline/answerPipelineQuestions.ts', 'pipeline/ownerAnswers.ts'];
for (const name of readdirSync('functions/src', { recursive: true }) as string[]) {
  if (!name.endsWith('.ts') || !/\b(writeOwnerRecords|forgetOwnerRecords)\(/.test(read(`functions/src/${name}`))) continue;
  assert.ok(recordWriters.includes(name), `${name} writes owner records; only the dashboard's callables may`);
}
const writer = read('functions/src/pipeline/answerPipelineQuestions.ts');
const callableNames = [...writer.matchAll(/export const (\w+) = onCall\(/g)].map(([, name]) => name);
const guarded = [...writer.matchAll(/export const (\w+) = onCall\([^]*?async \(request\) => \{\s*\n\s*([^\n]+)/g)];
assert.deepEqual(guarded.map(([, name]) => name), callableNames);
assert.ok(callableNames.includes('answerPipelineQuestions') && callableNames.includes('settlePipelineAsk'));
for (const [, name, firstLine] of guarded) {
  assert.equal(firstLine.trim(), 'assertAdmin(request.auth);', `${name} must check the owner's sign-in first`);
}
// The open read for the check writes nothing.
const openRead = read('functions/src/pipeline/ownerAnswers.ts').split('export const readOwnerReviewAnswers')[1];
assert.doesNotMatch(openRead, /writeOwnerRecords|forgetOwnerRecords|\.set\(|\.delete\(|batch\(/);

console.log('owner review: ok');
