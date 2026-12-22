import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as server from '../../functions/src/pipeline/ownerItemKey.ts';
import {
  isForOwner,
  parseStatus,
  summarizeCi,
  toItemKey,
  withBodyItems,
} from '../ownerInbox/inbox.ts';
import {
  collectOwnerLines,
  fetchAnswers,
  listOwnerLines,
  readAnswersResponse,
  reviewOwnerLines,
  toAnswerId,
} from '../ownerInbox/ownerReview.ts';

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
- [ ] Answers only count from the dashboard (who: owner)
`;

// Every owner line counts, ticked, boxed or not; quoted templates and comments don't, nor lines for anyone else.
const lines = listOwnerLines(status, 'status');
assert.deepEqual(
  lines.map((line) => [line.text, line.isTicked, line.hasBox]),
  [
    ['Create the PUSH_KEY secret', false, true],
    ['Should late alerts show their time?', false, true],
    ['Pick the header', true, true],
    ['Turn on the switch', true, true],
    ['The updates are every 5 minutes, not live', false, false],
  ],
);
assert.ok(lines.every((line) => line.id === toAnswerId(toItemKey(`- [ ] ${line.text}`))));

// The body adds its own lines once; a line both list is one item.
const all = collectOwnerLines(status, body);
assert.equal(all.length, 6);
assert.equal(all.filter((line) => line.source === 'body').length, 1);

// No owner lines: passes without asking anyone.
const none = reviewOwnerLines(collectOwnerLines('<!-- pr-status -->\n- [ ] Tidy up (who: me)', null), null);
assert.equal(none.isPassing, true);
assert.equal(none.title, 'No items for Nova');

// Nothing answered: fails and lists each item, saying why a ticked or boxless one can't be answered as it is.
const empty = reviewOwnerLines(all, { ok: true, ids: new Set() });
assert.equal(empty.isPassing, false);
assert.equal(empty.waiting.length, 6);
assert.match(empty.title, /6 items still wait on Nova/);
assert.ok(empty.lines.some((line) => line.includes('Pick the header') && line.includes('untick it')));
assert.ok(empty.lines.some((line) => line.includes('every 5 minutes') && line.includes('no box')));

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

// Answers that couldn't be read fail closed.
const unread = reviewOwnerLines(all, { ok: false, reason: 'it answered 503' });
assert.equal(unread.isPassing, false);
assert.match(unread.lines[0], /503/);
assert.equal(reviewOwnerLines(all, null).isPassing, false);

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
assert.equal(readAnswersResponse(7, 200, null).ok, false);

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

// The runner's exit code follows the verdict.
const dir = mkdtempSync(join(tmpdir(), 'owner-review-'));
const runSaved = (answeredIds: string[] | null) => {
  const path = join(dir, `${answeredIds?.length ?? 'none'}.json`);
  writeFileSync(path, JSON.stringify({ prNumber: 42, body, statusBody: null, answered: answeredIds }));
  return spawnSync(process.execPath, ['scripts/ownerInbox/ownerReviewRun.ts', 'check', '--dry-run', '--from', path], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
  });
};
const bodyIds = collectOwnerLines(null, body).map((line) => line.id);
assert.equal(runSaved([]).status, 1);
assert.match(runSaved([]).stdout, /2 items still wait on Nova/);
assert.equal(runSaved(bodyIds).status, 0);
assert.equal(runSaved(null).status, 1);

// The dashboard's server reads lines the same way: the same keys, ids and owner test, line for line.
const fixtures = [
  ...status.split('\n'),
  ...body.split('\n'),
  '* [X] Ship it!! (who: Owner / you) (owner: not doing it)',
  '- [ ]   Spaced    out   words (to do) (who: owner)',
  '- [ ] Mixed (who: me)',
];
fixtures.forEach((line) => {
  assert.equal(server.toItemKey(line), toItemKey(line), line);
  assert.equal(server.isForOwner(line), isForOwner(line), line);
  assert.equal(server.toAnswerId(toItemKey(line)), toAnswerId(toItemKey(line)), line);
});
assert.deepEqual(
  server.listOwnerKeys(status, body),
  collectOwnerLines(status, body).map((line) => line.key),
);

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

// The gate isn't a code check: it never turns the inbox's CI red.
assert.equal(
  summarizeCi([
    { id: 1, name: 'Typecheck', status: 'completed', conclusion: 'success' },
    { id: 2, name: 'Owner review', status: 'completed', conclusion: 'failure' },
  ]),
  'green',
);

console.log('owner review: ok');
