import assert from 'node:assert/strict';

import {
  readReport,
  type ReportStore,
} from '../../functions/src/apps/waybi/problemReports.ts';
import {
  copyToSheet,
  HEADINGS,
  LAST_COLUMN,
  matchSheet,
  sendAnswers,
  type SheetCell,
  type SheetPort,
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
const ANSWER = HEADINGS.indexOf('Your answer');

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

/** A sheet whose reads leave off empty cells at the end of a row, as Google's do. */
function setUp(reports: Record<string, Tree>, rows: SheetCell[][] = []) {
  const db: Tree = Object.fromEntries(
    Object.entries(reports).map(([number, value]) => [
      `waybi/problemReports/${number}`,
      value,
    ]),
  );
  const cells: SheetCell[][] = [[...HEADINGS], ...rows];
  const calls: string[] = [];
  const trimmed = (row: SheetCell[]) =>
    row.slice(
      0,
      row.reduce((last, cell, i) => (cell === '' ? last : i + 1), 0),
    );
  const sheet: SheetPort = {
    rows: async () => {
      calls.push('read');
      return cells.slice(1).map(trimmed);
    },
    heading: async () => {
      calls.push('read');
      return trimmed(cells[0] ?? []);
    },
    write: async (row, column, values) => {
      calls.push('write');
      const target = cells[row - 1] ?? (cells[row - 1] = []);
      values.forEach((value, i) => {
        target[column - 1 + i] = value;
      });
    },
    append: async (values) => {
      calls.push('append');
      cells.push([...values]);
    },
    remove: async (row) => {
      calls.push('remove');
      cells.splice(row - 1, 1);
    },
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
    cells,
    calls,
    stored: (number: string) =>
      readReport(db[`waybi/problemReports/${number}`]),
    set: (number: string, value: Tree | null) => {
      db[`waybi/problemReports/${number}`] = value;
    },
  };
}

const ticked = (number: string, words: string, then: string): SheetCell[] => {
  const row: SheetCell[] = Array.from({ length: HEADINGS.length }, () => '');
  row[0] = number;
  row[ANSWER] = words;
  row[ANSWER + 1] = then;
  row[ANSWER + 2] = true;
  return row;
};

await check(
  "a report gets one row, in words, with the owner's columns empty",
  async () => {
    const s = setUp({ 'WB-1': report() });
    assert.equal(
      await copyToSheet(s.store, s.sheet, 'WB-1', 'America/New_York'),
      'added',
    );
    assert.equal(
      await copyToSheet(s.store, s.sheet, 'WB-1', 'America/New_York'),
      'nothing',
    );
    assert.equal(s.cells.length, 2);
    const row = Object.fromEntries(
      HEADINGS.map((heading, i) => [heading, s.cells[1][i]]),
    );
    assert.equal(row.Status, 'New');
    assert.match(String(row.Sent), /Dec 27, 2026.*2:14 PM/);
    assert.equal(row.Phone, 'OnePlus 12, android, 16');
    assert.equal(row.Waybi, '0.1.8 (31)');
    assert.equal(row['Your answer'], '');
    assert.equal(row['Send it'], false);
    assert.doesNotMatch(
      JSON.stringify(s.cells),
      /"sam"/,
      'an account id has no place in the sheet',
    );
  },
);

await check(
  'an empty sheet gets its headings, and they fill the width that is read',
  async () => {
    const s = setUp({ 'WB-1': report() });
    s.cells[0] = [];
    await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC');
    assert.deepEqual(s.cells[0], [...HEADINGS]);
    assert.equal(LAST_COLUMN, 'O');
  },
);

await check(
  'a change rewrites the row wherever it moved to, and leaves what the owner is writing',
  async () => {
    const s = setUp({ 'WB-1': report(), 'WB-2': report({ words: 'Second' }) });
    await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC');
    await copyToSheet(s.store, s.sheet, 'WB-2', 'UTC');
    s.cells.splice(1, 2, s.cells[2], s.cells[1]);
    s.cells[2][ANSWER] = 'Half an answ';
    s.set('WB-1', report({ status: 'fixed', fixedIn: '0.1.9' }));
    assert.equal(await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC'), 'changed');
    assert.equal(s.cells[2][1], 'Fixed in 0.1.9');
    assert.equal(s.cells[2][ANSWER], 'Half an answ');
    assert.equal(s.cells[1][4], 'Second');
  },
);

await check('a row goes with its report', async () => {
  const s = setUp({ 'WB-1': report(), 'WB-2': report() });
  await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC');
  await copyToSheet(s.store, s.sheet, 'WB-2', 'UTC');
  s.set('WB-1', null);
  assert.equal(await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC'), 'removed');
  assert.deepEqual(
    s.cells.slice(1).map(([number]) => number),
    ['WB-2'],
  );
  assert.equal(await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC'), 'nothing');
});

await check(
  'the daily match adds, corrects and removes, drops a repeated row, and reads little when all is well',
  async () => {
    const reports = {
      'WB-1': report(),
      'WB-2': report({ words: 'Two' }),
      'WB-3': report({ words: 'Three' }),
    };
    const s = setUp(reports);
    await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC');
    await copyToSheet(s.store, s.sheet, 'WB-2', 'UTC');
    s.cells.push([...s.cells[1]], ['WB-9', 'New'], ['My own notes']);
    s.cells[2][4] = 'changed by hand';
    await matchSheet(s.store, s.sheet, reports, 'UTC');
    assert.deepEqual(
      s.cells.slice(1).map(([number]) => number),
      ['WB-1', 'WB-2', 'My own notes', 'WB-3'],
    );
    assert.equal(s.cells[2][4], 'Two');
    s.calls.length = 0;
    assert.deepEqual(await matchSheet(s.store, s.sheet, reports, 'UTC'), {
      repeats: 0,
      fixed: 0,
    });
    assert.deepEqual(s.calls, ['read']);
  },
);

await check(
  'a ticked answer is sent once, in the words it has, and cleared',
  async () => {
    const s = setUp({ 'WB-1': report() }, [
      ticked('WB-1', 'Had you just switched circles?', 'A question for them'),
    ]);
    assert.deepEqual(await sendAnswers(s.store, s.sheet, NOW + 5), {
      sent: 1,
      heldBack: 0,
    });
    const kept = s.stored('WB-1')!;
    assert.equal(kept.status, 'question');
    assert.deepEqual(Object.values(kept.messages), [
      { from: 'waybi', at: NOW + 5, text: 'Had you just switched circles?' },
    ]);
    assert.deepEqual(s.cells[1].slice(ANSWER), ['', '', false]);
    assert.deepEqual(await sendAnswers(s.store, s.sheet, NOW + 9), {
      sent: 0,
      heldBack: 0,
    });
  },
);

await check(
  "a run that stopped before clearing an answer doesn't send it again",
  async () => {
    const s = setUp({ 'WB-1': report() }, [
      ticked('WB-1', 'Which phone?', 'A question for them'),
    ]);
    await sendAnswers(s.store, s.sheet, NOW + 5);
    s.cells[1] = ticked('WB-1', 'Which phone?', 'A question for them');
    await sendAnswers(s.store, s.sheet, NOW + 99);
    assert.equal(Object.keys(s.stored('WB-1')!.messages).length, 1);
  },
);

await check(
  "nothing goes without a tick, and an answer that can't go says why and keeps its words",
  async () => {
    const unticked = ticked('WB-1', 'Not ready yet', 'Staying the same');
    unticked[ANSWER + 2] = false;
    const s = setUp({ 'WB-1': report(), 'WB-2': report(), 'WB-3': report() }, [
      unticked,
      ticked('WB-2', '', 'Staying the same'),
      ticked('WB-3', 'It is done!', 'Fixed'),
      ticked('WB-9', 'Hello', 'Staying the same'),
    ]);
    assert.deepEqual(await sendAnswers(s.store, s.sheet, NOW), {
      sent: 0,
      heldBack: 3,
    });
    assert.equal(s.cells[1][ANSWER], 'Not ready yet');
    assert.equal(s.cells[2][ANSWER + 1], 'Write an answer first');
    assert.equal(s.cells[3][ANSWER], 'It is done!');
    assert.match(
      String(s.cells[3][ANSWER + 1]),
      /^Pick: /,
      'only a release can say it is fixed',
    );
    assert.equal(s.cells[4][ANSWER + 1], 'This report is gone');
    assert.ok(s.cells.slice(2).every((row) => row[ANSWER + 2] === false));
    assert.equal(s.stored('WB-3')!.status, 'new');
    assert.equal(s.stored('WB-9'), null);
  },
);

await check(
  'words that look like a formula reach the sheet as they were typed',
  async () => {
    const s = setUp({
      'WB-1': report({ words: '=IMPORTXML("https://example.com","//a")' }),
    });
    await copyToSheet(s.store, s.sheet, 'WB-1', 'UTC');
    assert.equal(s.cells[1][4], '=IMPORTXML("https://example.com","//a")');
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
