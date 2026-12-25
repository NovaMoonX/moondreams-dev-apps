import assert from 'node:assert/strict';

import {
  INBOX_MARKER,
  buildInbox,
  canReuseCi,
  CI_TRUST_MS,
  findSessionLink,
  parseGallery,
  groupSessions,
  keepOwnerTicks,
  parseStatus,
  toMergedPr,
  summarizeCi,
  type InboxPr,
} from '../ownerInbox/inbox.ts';

const status = (session: string, extra: string) => `<!-- pr-status -->
<!-- session: https://claude.ai/code/session_${session} -->
## 📋 Status · ready when you are · abc1234
**Session:** Runway cards

**Must do before merge**
- [ ] Merge #1 first. (who: owner)
- [x] Fix the red check. (who: you)

**Should do**
- [ ] Decide where Back sits (who: owner), see the screenshots
- [ ] A flaky speed budget. (who: me, later)
${extra}
**Last verified:** abc1234 · CI green`;

const parsed = parseStatus(
  status(
    's1',
    `**Decisions I made for you**
- Haircuts are named as envelopes in the prompt (other option: leave them to the model)
- Totals round down (other option: round to nearest)

**Minor calls**
<details><summary>1 minor call</summary>

- The button says Save (other option: Done)

</details>

**Possible follow-ups**
- Let a vet visit add a weigh-in
- Round the chart's axis

**Good to know**
- Nothing that writes was driven.

**New screenshots**
- https://github.com/o/r/blob/x/pr-2/a.png?raw=true https://github.com/o/r/blob/x/pr-2/b.png?raw=true
`,
  ),
  '2026-10-29T16:20:00Z',
);
assert.equal(parsed.sessionUrl, 'https://claude.ai/code/session_s1');
assert.equal(parsed.sessionTitle, 'Runway cards');
assert.equal(parsed.state, 'ready when you are');
assert.deepEqual(
  parsed.ownerItems.map((item) => item.text),
  ['Merge #1 first.', 'Decide where Back sits, see the screenshots'],
  'only unchecked owner items, without their (who:) tag, text after it kept',
);
assert.deepEqual(
  parsed.mustDo,
  ['Merge #1 first.'],
  'only the open boxes under Must do, whoever they are for',
);
assert.deepEqual(parsed.goodToKnow, ['Nothing that writes was driven.']);
assert.equal(parsed.screenshots.length, 2, 'every screenshot URL on the line');
assert.deepEqual(parsed.decisions, [
  'Haircuts are named as envelopes in the prompt (other option: leave them to the model)',
  'Totals round down (other option: round to nearest)',
], 'the Decisions I made for you bullets, and not the Minor calls or Good to know ones');
assert.deepEqual(
  parsed.followUps,
  ['Let a vet visit add a weigh-in', "Round the chart's axis"],
  'the Possible follow-ups bullets, apart from the decisions before them',
);

const merged = toMergedPr(
  {
    number: 12,
    title: 'Weights & charts',
    body: 'https://claude.ai/code/session_s1',
    merged_at: '2026-10-29T10:00:00Z',
  },
  {
    body: status('s1', '**Decisions I made for you**\n- Round down (other option: round up)\n\n**Possible follow-ups**\n- Add a chart\n'),
    updated_at: '2026-10-29T09:00:00Z',
  },
);
assert.deepEqual(merged.decisions, ['Round down (other option: round up)']);
assert.deepEqual(merged.followUps, ['Add a chart']);
assert.equal(merged.statusAt, '2026-10-29T09:00:00Z');
assert.equal(merged.sessionUrl, 'https://claude.ai/code/session_s1');
const bare = toMergedPr(
  { number: 13, title: 'T', body: null, merged_at: '2026-10-29T10:00:00Z' },
  null,
);
assert.deepEqual([bare.decisions, bare.followUps, bare.statusAt], [[], [], null], 'a merged PR with no status comment has empty lists');

const legacy = parseStatus(
  '<!-- pr-status -->\n## 📋 Status · blocked · 1\n',
  '',
);
assert.equal(legacy.sessionUrl, null, 'a status with no session marker');
assert.deepEqual(legacy.decisions, [], 'no Decisions section is an empty list');
assert.deepEqual(legacy.followUps, [], 'no follow-ups section is an empty list');
assert.deepEqual(legacy.ownerItems, []);
assert.equal(legacy.mustDo, null, 'no Must do heading is not read as nothing open');
const asked = parseStatus(
  `**Should do**
- [ ] Keep the quiet card line, or make it a box? (who: owner)
  - Now: https://x.test/a.png
  - Box: https://x.test/b.png
- [ ] A plain step. (who: owner)
- https://x.test/not-mine.png
`,
  '',
);
assert.deepEqual(
  asked.ownerItems.map((item) => item.options),
  [
    [
      { label: 'Now', images: ['https://x.test/a.png'] },
      { label: 'Box', images: ['https://x.test/b.png'] },
    ],
    [],
  ],
  'a question carries the screenshots indented under it, and only those',
);
const multi = parseStatus(
  `**Should do**
- [ ] Which screens get the new header? (pick any) (who: owner)
  - Home
  - Settings
`,
  '',
).ownerItems[0];
assert.equal(multi.isMulti, true, '(pick any) makes a multi-select question');
assert.equal(
  multi.text,
  'Which screens get the new header?',
  'the marker is not part of the question',
);
assert.equal(asked.ownerItems[0].isMulti, false, 'one pick by default');
assert.match(
  buildInbox(
    [
      {
        number: 9,
        title: 'T',
        url: 'https://github.com/o/r/pull/9',
        head: 'h',
        base: 'main',
        isDraft: true,
        labels: [],
        ci: 'green',
        bodySessionUrl: null,
        gallery: [],
        status: { ...asked, sessionUrl: 'https://claude.ai/code/session_q' },
      },
    ],
    '2026-10-29T17:00:00Z',
  ),
  /make it a box\?\n {2}- Now<br><a href="https:\/\/x.test\/a.png"><img src="https:\/\/x.test\/a.png" width="160"><\/a>\n {2}- Box<br>/,
  'the screenshots sit right under the question in the inbox',
);

const pr = (
  number: number,
  head: string,
  base: string,
  body: string | null,
  ci: InboxPr['ci'] = 'green',
): InboxPr => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/o/r/pull/${number}`,
  head,
  base,
  isDraft: true,
  labels: [],
  ci,
  bodySessionUrl: null,
  gallery: [],
  status:
    body === null ? null : parseStatus(body, `2026-10-29T1${number}:00:00Z`),
});

const quiet = `<!-- pr-status -->
<!-- session: https://claude.ai/code/session_s2 -->
## 📋 Status · in progress · def5678
**Session:** Pinch voice
`;
const prs = [
  pr(1, 'spend', 'main', status('s1', '')),
  pr(2, 'cards', 'spend', status('s1', '')),
  pr(3, 'voice', 'main', quiet, 'running'),
  pr(4, 'manual', 'main', null),
];
const sessions = groupSessions(prs);
assert.deepEqual(
  sessions.map((session) => session.title),
  ['Runway cards', 'Pinch voice', 'Without a status comment'],
  'the session that needs the owner first, then work in progress, then the rest',
);
assert.deepEqual(
  sessions[0].prs.map((item) => item.number),
  [1, 2],
  'a session holds every PR it drives',
);

const inbox = buildInbox(prs, '2026-10-29T17:00:00Z');
assert.match(
  buildInbox(
    [
      pr(
        5,
        'decided',
        'main',
        status('s5', '**Decisions I made for you**\n- Haircuts are named as envelopes\n- Totals round down\n'),
      ),
    ],
    '2026-10-29T17:00:00Z',
  ),
  /<summary>Decisions I made for you \(2\)<\/summary>\n\n- #5: Haircuts are named/,
  'the calls made for the owner sit in their own fold',
);
assert.doesNotMatch(inbox, /Decisions I made for you/, 'no fold without any');
assert.ok(
  inbox.startsWith(INBOX_MARKER),
  'the marker that finds the issue again',
);
assert.match(inbox, /🚩 4 things need you, across 1 session/);
assert.match(
  inbox,
  /- \[#1\][^\n]*\n {2}- \[#2\]/,
  'a stacked PR is nested under the PR whose branch it targets',
);
assert.match(
  inbox,
  /<details open><summary><b><a href="https:\/\/claude.ai\/code\/session_s1">Runway cards/,
);
assert.match(
  inbox,
  /<details><summary><b><a href="https:\/\/claude.ai\/code\/session_s2">Pinch voice<\/a><\/b> · ⏳ in progress/,
  'a session that needs nothing stays folded',
);
assert.match(inbox, /Without a status comment<\/b> · nobody is driving these/);
assert.match(
  buildInbox([pr(3, 'voice', 'main', quiet)], '2026-10-29T17:00:00Z'),
  /✅ Nothing is waiting on you/,
);

assert.equal(
  findSessionLink(
    'Body\n\nhttps://claude.ai/code/session_01Old\n…\nhttps://claude.ai/code/session_02New',
  ),
  'https://claude.ai/code/session_02New',
  'the attribution link, the last one in the body',
);
const unmarked = '<!-- pr-status -->\n## 📋 Status · in progress · 1\n';
const fromBody = groupSessions([
  {
    ...pr(5, 'a', 'main', unmarked),
    bodySessionUrl: 'https://claude.ai/code/session_x',
    gallery: [],
  },
  {
    ...pr(6, 'b', 'a', unmarked),
    bodySessionUrl: 'https://claude.ai/code/session_x',
    gallery: [],
  },
  {
    ...pr(7, 'c', 'main', null),
    bodySessionUrl: 'https://claude.ai/code/session_y',
    gallery: [],
  },
]);
assert.deepEqual(
  fromBody.map((session) => session.prs.map((item) => item.number)),
  [[5, 6], [7]],
  'PRs group by their body link; one with no status comment folds into the last group',
);
assert.equal(
  fromBody[0].title,
  'PR 5',
  'named after its first PR until a status names it',
);

const run = (id: number, name: string, conclusion: string | null) => ({
  id,
  name,
  status: conclusion === null ? 'in_progress' : 'completed',
  conclusion,
});
assert.equal(
  summarizeCi([
    run(1, 'version-label', 'failure'),
    run(2, 'version-label', 'success'),
  ]),
  'green',
  'a re-run that passed replaces the failure',
);
assert.equal(
  summarizeCi([run(1, 'check', 'success'), run(2, 'owner-inbox', null)]),
  'green',
  "the inbox's own job never reads as CI running",
);
assert.equal(
  summarizeCi([run(1, 'check', 'success'), run(2, 'lint', 'failure')]),
  'red',
);
assert.equal(summarizeCi([]), 'none');

const unsafe = parseStatus(
  `<!-- pr-status -->
<!-- session: https://evil.example/" onclick="x -->
- [ ] Ask @someone about <details> (who: owner)
`,
  '',
);
assert.equal(
  unsafe.sessionUrl,
  null,
  'only a Claude session link is a session',
);
assert.equal(
  unsafe.ownerItems[0].text,
  'Ask @\u200bsomeone about &lt;details&gt;',
  'no HTML and no mention that pings on every rebuild',
);

assert.deepEqual(
  parseStatus(
    `- [ ] Mine (who: you, owner)
- [ ] Not mine (who: you; the owner decides later)
`,
    '',
  ).ownerItems.map((item) => item.text),
  ['Mine'],
  'owner must be one of the names after who:',
);
assert.equal(
  summarizeCi([run(1, 'check', 'cancelled')]),
  'red',
  'a cancelled check is not green',
);

const tricky = parseStatus(
  `- [ ] Pick one (who: owner)
  - [Now](https://x.test/a.png), see https://github.com/o/r/pull/3.
  - <script> for @x: https://x.test/b.png.
  - [ ] A nested ask (who: owner)
    - deeper https://x.test/n.png

  - after a blank line https://x.test/c.png
`,
  '',
);
assert.deepEqual(
  tricky.ownerItems.map((item) => item.text),
  ['Pick one', 'A nested ask'],
  'a nested ask is its own item, never an option of the one above',
);
assert.deepEqual(
  tricky.ownerItems[0].options,
  [
    {
      label: 'Now see ([link](https://github.com/o/r/pull/3))',
      images: ['https://x.test/a.png'],
    },
    { label: '&lt;script&gt; for @\u200bx', images: ['https://x.test/b.png'] },
  ],
  'a markdown link keeps its words, a page link stays a link, trailing punctuation is not part of a URL, labels are escaped, and a blank line or a nested ask ends the options',
);

const gallery = parseGallery(`## Overview
- a thing

## Screenshots
| | Before | After |
|---|---|---|
| 1 · Open the tab | ![](https://x.test/b1.png) | ![](https://x.test/a1.png) |
| 2 · Answer a question | | ![](https://x.test/a2.png) |
| Text only | nothing | here |

A caption line
![](https://x.test/c.png)
![Named](https://x.test/d.png)

<details><summary>Regression check</summary>

## Not part of it
![](https://x.test/z.png)
`);
assert.deepEqual(
  gallery,
  [
    {
      label: '1 · Open the tab',
      note: null,
      images: [
        { src: 'https://x.test/b1.png', role: 'before' },
        { src: 'https://x.test/a1.png', role: 'after' },
      ],
    },
    {
      label: '2 · Answer a question',
      note: null,
      images: [{ src: 'https://x.test/a2.png', role: 'after' }],
    },
    {
      label: 'A caption line',
      note: null,
      images: [{ src: 'https://x.test/c.png', role: null }],
    },
    { label: 'Named', note: null, images: [{ src: 'https://x.test/d.png', role: null }] },
  ],
  'every screenshot of the body section in order: table rows by column title, image lines by their alt or the line above, and nothing from after the next heading',
);
assert.deepEqual(parseGallery(null), [], 'no body, no gallery');
const noted = parseGallery(`## Screenshots
| | Phone |
|---|---|
| **History** — opens from any card<br>with its Undo | ![](https://x.test/shot.png) |

**Undo a move** — the row's sheet holds it
![](https://x.test/undo-after.png) ![](https://x.test/undo-before.png)

![Phone — dark](https://x.test/p.png)
`);
assert.deepEqual(
  noted.map((step) => [step.label, step.note, step.images.map((image) => image.role)]),
  [
    ['History', 'opens from any card with its Undo', [null]],
    ['Undo a move', "the row's sheet holds it", ['before', 'after']],
    ['Phone — dark', null, [null]],
  ],
  'a label carries its note after an em dash or <br>; a file name says before or after when no column does, and Before comes first',
);
const nameless = parseGallery(`## Screenshots
| Answer all | Sheet (320) | Sent |
|---|---|---|
| ![](https://x.test/1.png) | ![](https://x.test/2.png) | ![](https://x.test/3.png) |

### Phone
<img src='https://x.test/(4).png'>
| Phone \\| dark | Before | After |
|---|---|---|
| Phone \\| dark | ![](https://x.test/(5).png) | ![](https://x.test/6.png) |
`);
assert.deepEqual(
  nameless.map((step) => [step.label, step.images.map((image) => image.src.split('/').pop())]),
  [
    ['Answer all', ['1.png']],
    ['Sheet (320)', ['2.png']],
    ['Sent', ['3.png']],
    ['Phone', ['(4).png']],
    ['Phone | dark', ['(5).png', '6.png']],
  ],
  'a row of only pictures keeps every picture, named by its column; a heading is not part of a label; an escaped pipe, parentheses in a URL and a single-quoted img all hold',
);
assert.deepEqual(
  nameless[4].images.map((image) => image.role),
  ['before', 'after'],
  'an escaped pipe does not shift the columns',
);
assert.deepEqual(parseGallery('## Overview\n![](https://x.test/y.png)'), [], 'only the Screenshots section counts');

assert.deepEqual(
  asked.ownerItems.map((item) => item.isTask),
  [false, true],
  'a line with no options and no question mark is a step to tick off',
);
const tagged = parseStatus(
  '**Must do before merge**\n- [ ] Decide on the copy, see #3 (to do) (who: owner)\n',
  '',
).ownerItems[0];
assert.equal(tagged.isTask, true, '(to do) makes a step');
assert.equal(tagged.text, 'Decide on the copy, see #3', 'the tag is not part of the step');

const ticked = `<!-- pr-status -->
## 📋 Status · in progress · aaa1111
**Must do before merge**
- [x] Create the MAPS_KEY secret. (who: owner) (owner: done)
- [x] Fix the red check (who: me)
- [ ] Pick a header? (who: owner)
**Since last update:** one`;
const rewrite = `<!-- pr-status -->
## 📋 Status · in progress · bbb2222
**Must do before merge**
- [ ] Create the MAPS_KEY secret (who: owner)
- [ ] Fix the red check (who: me)
- [ ] Pick a header? (who: owner)
- [ ] Try it on a phone (who: owner)
**Since last update:** two`;
assert.equal(
  keepOwnerTicks(ticked, rewrite),
  rewrite.replace(
    '- [ ] Create the MAPS_KEY secret (who: owner)',
    '- [x] Create the MAPS_KEY secret. (who: owner) (owner: done)',
  ),
  "a rewrite that unticks the owner's box gets it back, with the note; the session's own boxes and new lines are left alone",
);
const ownUntick = ticked.replace('- [x] Create', '- [ ] Create');
assert.equal(keepOwnerTicks(ticked, ownUntick), ownUntick, 'the owner unticking one box is kept');
assert.equal(
  keepOwnerTicks(ticked, rewrite.replace(/^- \[ \] Create.*\n/m, '')),
  rewrite.replace(/^- \[ \] Create.*\n/m, ''),
  'a line the session dropped stays dropped',
);
assert.equal(
  keepOwnerTicks(ticked.replace(/\n/g, '\r\n'), rewrite.replace(/\n/g, '\r\n')).split('\r\n')[3],
  '- [x] Create the MAPS_KEY secret. (who: owner) (owner: done)',
  'Windows line endings hold',
);

const reworded = ticked.replace(
  '- [x] Create the MAPS_KEY secret. (who: owner) (owner: done)',
  '- [ ] Create the MAPS_KEY secret (who: owner)',
);
assert.match(
  keepOwnerTicks(ticked, reworded),
  /- \[x\] Create the MAPS_KEY secret\. \(who: owner\) \(owner: done\)/,
  "a one-line rewrite that drops the tick and the note is the session's, so the tick comes back",
);
const undone = ticked.replace(
  '- [x] Create the MAPS_KEY secret. (who: owner) (owner: done)',
  '- [ ] Create the MAPS_KEY secret. (who: owner)',
);
assert.equal(keepOwnerTicks(ticked, undone), undone, "the dashboard's Undo (box and note off, nothing else) is kept");
const settledItems = parseStatus(ticked, '').ownerItems;
assert.deepEqual(
  settledItems.map((item) => [item.text, item.settled]),
  [
    ['Create the MAPS_KEY secret.', 'done'],
    ['Pick a header?', null],
  ],
  'a box ticked from the dashboard stays listed as settled, for its Undo; a plain tick does not',
);
assert.doesNotMatch(
  buildInbox([pr(7, 'h7', 'main', ticked)], '2026-10-29T17:00:00Z'),
  /MAPS_KEY/,
  'a settled item is not counted or listed in the inbox issue',
);

const fresh = (body: string): InboxPr => {
  const base = pr(8, 'h8', 'main', body);
  return { ...base, status: base.status && { ...base.status, updatedAt: '2026-10-29T16:00:00Z' } };
};
assert.doesNotMatch(
  buildInbox([fresh(ticked)], '2026-10-29T17:00:00Z'),
  /Pick a header/,
  'a PR still in progress asks nothing yet',
);
assert.match(
  buildInbox([fresh(ticked)], '2026-10-29T23:30:00Z'),
  /Pick a header/,
  'after six hours with no new status, its questions show anyway',
);
assert.match(
  buildInbox([pr(8, 'h8', 'main', ticked.replace('in progress', 'ready when you are'))], '2026-10-29T17:00:00Z'),
  /Pick a header/,
  'once it is ready, its questions show',
);

// Reusing checks between runs (#1851): only green on the same commit, for an hour, and never for a commit a check just
// finished on, so green turning red on a re-run of the same commit shows.
{
  const now = Date.parse('2026-12-24T23:00:00Z');
  const recent = new Date(now - 5 * 60 * 1000).toISOString();
  const green = { sha: 'abc', ci: 'green' as const, checkedAt: recent };
  const none = new Set<string>();
  assert.equal(canReuseCi(green, 'abc', now, none), true, 'green on the same commit, read 5 minutes ago, stands');
  assert.equal(canReuseCi(green, 'abc', now, new Set(['abc'])), false, 'a check that just finished on the commit is read again');
  assert.equal(canReuseCi(green, 'def', now, none), false, 'a new head commit is read again');
  assert.equal(canReuseCi({ ...green, ci: 'red' }, 'abc', now, none), false, 'red checks are always read again');
  assert.equal(canReuseCi({ ...green, ci: 'running' }, 'abc', now, none), false, 'running checks are always read again');
  assert.equal(
    canReuseCi({ ...green, checkedAt: new Date(now - CI_TRUST_MS - 1).toISOString() }, 'abc', now, none),
    false,
    'green read over an hour ago is read again, for a re-run that turned red after a missed event',
  );
  assert.equal(canReuseCi({ sha: 'abc', ci: 'green' }, 'abc', now, none), false, 'an entry with no read time is read again');
  assert.equal(canReuseCi(undefined, 'abc', now, none), false, 'a PR the last run never saw is read');
}

console.log('owner inbox: ok');
