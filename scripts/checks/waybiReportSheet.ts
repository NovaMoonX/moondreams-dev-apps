import assert from 'node:assert/strict';

import {
  readReport,
  type ReportStore,
} from '../../functions/src/apps/waybi/problemReports.ts';
import {
  copyToSheet,
  HEADINGS,
  lastColumn,
  matchSheet,
  sendAnswers,
  type SheetPort,
  type Tab,
} from '../../functions/src/apps/waybi/reportSheet.ts';
import { readStatusRequest } from '../waybi/reportStatusRequest.ts';

// The owner's sheet of Waybi's problem reports, against an in-memory sheet and database: one row a report, the owner's
// columns left alone, and answers sent once and only when ticked.

let passed = 0;
async function check(title: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

type Tree = Record<string, unknown>;
const NOW = Date.UTC(2026, 11, 27, 19, 14);

const report = (extra: Tree = {}): Tree => ({
  uid: 'sam',
  name: 'Sam',
  words: 'The map opened zoomed out.',
  sentAt: NOW,
  status: 'new',
  changedAt: NOW,
  details: {
    appVersion: '0.1.8',
    build: '31',
    platform: 'android',
    systemVersion: '16',
    phone: 'OnePlus 12',
    screen: 'Map',
    textScale: 1.3,
  },
  log: '{"counters":{}}',
  hasPicture: true,
  deleteAt: NOW + 1,
  ...extra,
});

/** A sheet whose reads leave off empty cells at the end of a row and empty rows at the end, as Google's do. */
function setUp(reports: Record<string, Tree>, answers: unknown[][] = []) {
  const db: Tree = Object.fromEntries(
    Object.entries(reports).map(([number, value]) => [
      `waybi/problemReports/${number}`,
      value,
    ]),
  );
  const tabs: Record<Tab, unknown[][]> = {
    Reports: [],
    Answers: answers.length > 0 ? [[...HEADINGS.Answers], ...answers] : [],
  };
  const calls: string[] = [];
  const hooks: { onRead?: () => void; refuse?: string } = {};
  const lengthOf = (row: unknown[]) =>
    row.reduce<number>(
      (last, cell, i) => (cell === '' || cell === undefined ? last : i + 1),
      0,
    );
  const sheet: SheetPort = {
    rows: async (tab) => {
      calls.push('read');
      hooks.onRead?.();
      return structuredClone(
        tabs[tab].map((row) => row.slice(0, lengthOf(row))),
      );
    },
    write: async (tab, row, column, values) => {
      calls.push('write');
      if (values[0] === hooks.refuse) throw new Error('refused');
      const target = tabs[tab][row - 1] ?? (tabs[tab][row - 1] = []);
      values.forEach((value, i) => {
        target[column - 1 + i] = value;
      });
    },
    append: async (values) => {
      calls.push('append');
      if (values[0] === hooks.refuse) throw new Error('refused');
      tabs.Reports.push([...values]);
    },
    remove: async (row) => {
      calls.push('remove');
      tabs.Reports.splice(row - 1, 1);
    },
    pause: async () => {},
  };
  const never = async () => {
    throw new Error('the sheet never does this');
  };
  const store: ReportStore = {
    read: async (path) => structuredClone(db[path] ?? null),
    transaction: async (path, change) => {
      const next = change(structuredClone(db[path] ?? null));
      if (next === undefined) return false;
      db[path] = next;
      return true;
    },
    update: never,
    savePicture: never,
    deletePicture: never,
    reportsWhere: never,
    reportsOf: never,
  };
  return {
    store,
    sheet,
    tabs,
    calls,
    hooks,
    stored: (number: string) =>
      readReport(db[`waybi/problemReports/${number}`]),
    set: (number: string, value: Tree | null) => {
      db[`waybi/problemReports/${number}`] = value;
    },
    copy: (number: string, zone = 'UTC') =>
      copyToSheet(store, sheet, number, zone),
    send: (now = NOW + 5) => sendAnswers(store, sheet, now, 'UTC'),
    numbers: () => tabs.Reports.slice(1).map(([number]) => number),
  };
}

const QUESTION = 'A question for them';
const SAME = 'Staying the same';
const texts = (kept: ReturnType<typeof readReport>) =>
  Object.values(kept!.messages)
    .filter(({ from }) => from === 'waybi')
    .map(({ text }) => text);

await check(
  'a report gets one row, in words, under headings the first one adds',
  async () => {
    const s = setUp({ 'WB-1': report() });
    assert.equal(await s.copy('WB-1', 'America/New_York'), 'added');
    assert.equal(await s.copy('WB-1', 'America/New_York'), 'nothing');
    assert.equal(s.tabs.Reports.length, 2);
    assert.deepEqual(s.tabs.Reports[0], [...HEADINGS.Reports]);
    assert.equal(s.tabs.Reports[1].length, HEADINGS.Reports.length);
    const row = Object.fromEntries(
      HEADINGS.Reports.map((heading, i) => [heading, s.tabs.Reports[1][i]]),
    );
    assert.equal(row.Status, 'New');
    assert.match(String(row.Sent), /Dec 27, 2026.*2:14 PM/);
    assert.equal(row.Phone, 'OnePlus 12, android, 16');
    assert.equal(row.Waybi, '0.1.8 (31)');
    assert.doesNotMatch(
      JSON.stringify(s.tabs),
      /"sam"/,
      'an account id has no place in the sheet',
    );
    assert.deepEqual(
      [lastColumn('Reports'), lastColumn('Answers')],
      ['L', 'E'],
    );
  },
);

await check(
  'a report sorted into the first row is never written over by the headings',
  async () => {
    const s = setUp({ 'WB-1': report(), 'WB-2': report() });
    await s.copy('WB-1');
    s.tabs.Reports.reverse();
    await assert.rejects(() => s.copy('WB-2'), /headings/);
    assert.equal(s.tabs.Reports[0][0], 'WB-1');
  },
);

await check(
  'a change rewrites the row wherever it moved to, and a row goes with its report',
  async () => {
    const s = setUp({ 'WB-1': report(), 'WB-2': report({ words: 'Second' }) });
    await s.copy('WB-1');
    await s.copy('WB-2');
    s.tabs.Reports.splice(1, 2, s.tabs.Reports[2], s.tabs.Reports[1]);
    s.set('WB-1', report({ status: 'fixed', fixedIn: '0.1.9' }));
    assert.equal(await s.copy('WB-1'), 'changed');
    assert.equal(s.tabs.Reports[2][1], 'Fixed in 0.1.9');
    assert.equal(s.tabs.Reports[1][4], 'Second');
    s.set('WB-1', null);
    assert.equal(await s.copy('WB-1'), 'removed');
    assert.deepEqual(s.numbers(), ['WB-2']);
    assert.equal(await s.copy('WB-1'), 'nothing');
  },
);

await check(
  'the daily match adds, corrects and removes, drops a repeated row, and reads once when all is well',
  async () => {
    const reports = {
      'WB-1': report(),
      'WB-2': report({ words: 'Two' }),
      'WB-3': report({ words: 'Three' }),
    };
    const s = setUp(reports);
    await s.copy('WB-1');
    await s.copy('WB-2');
    s.tabs.Reports.push(
      [...s.tabs.Reports[1]],
      ['WB-9', 'New'],
      ['Something else'],
    );
    s.tabs.Reports[2][4] = 'changed by hand';
    await matchSheet(s.store, s.sheet, reports, 'UTC');
    assert.deepEqual(s.numbers(), ['WB-1', 'WB-2', 'Something else', 'WB-3']);
    assert.equal(s.tabs.Reports[2][4], 'Two');
    s.calls.length = 0;
    assert.deepEqual(await matchSheet(s.store, s.sheet, reports, 'UTC'), {
      repeats: 0,
      fixed: 0,
      failed: 0,
    });
    assert.deepEqual(s.calls, ['read']);
  },
);

await check(
  "a report Google refuses is counted and doesn't hold up the others",
  async () => {
    const reports = { 'WB-1': report(), 'WB-2': report(), 'WB-3': report() };
    const s = setUp(reports);
    s.hooks.refuse = 'WB-1';
    assert.equal(
      (await matchSheet(s.store, s.sheet, reports, 'UTC')).failed,
      1,
    );
    assert.deepEqual(s.numbers(), ['WB-2', 'WB-3']);
  },
);

await check(
  'a ticked answer is sent once, in the words it has, and says so beside it',
  async () => {
    const s = setUp({ 'WB-1': report() }, [
      ['WB-1', 'Had you just switched circles?', QUESTION, true],
    ]);
    assert.deepEqual(await s.send(), { sent: 1, heldBack: 0 });
    assert.equal(s.stored('WB-1')!.status, 'question');
    assert.deepEqual(texts(s.stored('WB-1')), [
      'Had you just switched circles?',
    ]);
    assert.equal(s.tabs.Answers[1][1], 'Had you just switched circles?');
    assert.equal(s.tabs.Answers[1][3], false);
    assert.match(String(s.tabs.Answers[1][4]), /^Sent Dec 27/);
    assert.deepEqual(await s.send(), { sent: 0, heldBack: 0 });
  },
);

await check(
  "a run that stopped before unticking doesn't send twice, and the same words can be said again later",
  async () => {
    const s = setUp({ 'WB-1': report() }, [
      ['WB-1', 'Try again?', QUESTION, true],
    ]);
    await s.send();
    s.tabs.Answers[1][3] = true;
    await s.send();
    assert.equal(texts(s.stored('WB-1')).length, 1);
    const kept = s.stored('WB-1')!;
    s.set('WB-1', {
      ...kept,
      status: 'new',
      messages: {
        ...kept.messages,
        'their-key-1': { from: 'you', at: NOW + 50, text: 'Same thing' },
      },
    });
    s.tabs.Answers.push(['WB-1', 'Try again?', QUESTION, true]);
    await s.send(NOW + 99);
    assert.equal(texts(s.stored('WB-1')).length, 2);
    assert.equal(s.stored('WB-1')!.status, 'question');
  },
);

await check(
  'an answer changed or unticked while another is on its way is taken as it stands',
  async () => {
    const s = setUp({ 'WB-1': report(), 'WB-2': report(), 'WB-3': report() }, [
      ['WB-1', 'First', SAME, true],
      ['WB-2', 'Not this', SAME, true],
      ['WB-3', 'Old words', SAME, true],
    ]);
    const reads = { count: 0 };
    s.hooks.onRead = () => {
      reads.count += 1;
      if (reads.count !== 2) return;
      s.tabs.Answers[2][3] = false;
      s.tabs.Answers[3][1] = 'New words';
    };
    assert.deepEqual(await s.send(), { sent: 2, heldBack: 0 });
    assert.deepEqual(texts(s.stored('WB-2')), []);
    assert.deepEqual(texts(s.stored('WB-3')), ['New words']);
  },
);

await check(
  "nothing goes without a tick, and an answer that can't go says why and keeps its words",
  async () => {
    const s = setUp(
      {
        'WB-1': report(),
        'WB-2': report(),
        'WB-3': report(),
        'WB-4': report(),
      },
      [
        ['WB-1', 'Not ready yet', SAME, false],
        ['WB-2', '', SAME, true],
        ['WB-3', 'It is done!', 'Fixed', true],
        ['WB-9', 'Hello', SAME, true],
        ['WB-4', 0.1458, SAME, true],
        ['the map one', 'Hello', SAME, true],
      ],
    );
    assert.deepEqual(await s.send(), { sent: 0, heldBack: 5 });
    const why = s.tabs.Answers.map((row) => row[4]);
    assert.deepEqual(why.slice(1, 3), [undefined, 'Write an answer first']);
    assert.match(
      String(why[3]),
      /^Then is one of/,
      'only a release can say it is fixed',
    );
    assert.equal(why[4], 'That report is gone');
    assert.match(String(why[5]), /number or a date/);
    assert.match(String(why[6]), /WB-12/);
    assert.equal(s.tabs.Answers[5][1], 0.1458);
    assert.equal(s.tabs.Answers[3][1], 'It is done!');
    assert.ok(s.tabs.Answers.slice(1).every((row) => row[3] === false));
    assert.equal(s.stored('WB-3')!.status, 'new');
    assert.equal(s.stored('WB-9'), null);
  },
);

await check(
  'the public workflow takes numbers, a state and a version, and nothing a person wrote',
  async () => {
    assert.deepEqual(
      readStatusRequest({ REPORTS: 'WB-1, WB-2 WB-1', STATUS: 'fixing' }),
      { numbers: ['WB-1', 'WB-2'], status: 'fixing', fixedIn: null },
    );
    assert.deepEqual(
      readStatusRequest({ REPORTS: 'WB-1', STATUS: 'fixed', VERSION: '0.1.9' })
        .fixedIn,
      '0.1.9',
    );
    [
      { REPORTS: '', STATUS: 'fixing' },
      { REPORTS: 'WB-1 the map is zoomed out', STATUS: 'fixing' },
      { REPORTS: 'WB-1/uid', STATUS: 'fixing' },
      { REPORTS: 'WB-1', STATUS: 'question' },
      { REPORTS: 'WB-1', STATUS: 'same' },
      { REPORTS: 'WB-1', STATUS: 'fixed' },
      { REPORTS: 'WB-1', STATUS: 'fixed', VERSION: 'next week' },
      { REPORTS: 'WB-1', STATUS: 'new', VERSION: '0.1.9' },
    ].forEach((env) =>
      assert.throws(
        () => readStatusRequest(env),
        undefined,
        JSON.stringify(env),
      ),
    );
  },
);

console.log(`Waybi report sheet: ${passed} checks passed.`);
