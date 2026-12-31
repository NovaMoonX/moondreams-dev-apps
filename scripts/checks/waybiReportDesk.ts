import assert from 'node:assert/strict';

import {
  changeReport,
  readReport,
  type ReportStore,
} from '../../functions/src/apps/waybi/problemReports.ts';
import { PEOPLE } from '../../functions/src/apps/waybi/personDesk.ts';
import {
  HOLD_MS,
  holdToClear,
  holdToMake,
} from '../../functions/src/apps/waybi/personPlace.ts';
import {
  copyToDesk,
  HEADINGS,
  lastColumn,
  matchDesk,
  PROBLEMS,
  sendAnswers,
  type Book,
  type Desk,
  type Tab,
} from '../../functions/src/apps/waybi/reportDesk.ts';
import {
  HOW_TAB,
  howRows,
  lookRequests,
  setupRequests,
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
function setUp(
  reports: Record<string, Tree>,
  answers: unknown[][] = [],
  book?: Book,
) {
  const node = book === undefined ? 'problemReports' : 'personReports';
  const db: Tree = { waybi: { [node]: { ...reports } } };
  const at = (path: string) =>
    path
      .split('/')
      .reduce<unknown>((node, key) => (node as Tree | undefined)?.[key], db);
  /** Like the database: nothing is kept as null, and a parent with nothing in it is gone. */
  const set = (path: string, value: unknown) => {
    const put = (node: Tree, [key, ...rest]: string[]) => {
      if (rest.length > 0) {
        const child = { ...((node[key] ?? {}) as Tree) };
        put(child, rest);
        node[key] = child;
      } else node[key] = value;
      const isEmpty =
        node[key] === null ||
        (typeof node[key] === 'object' &&
          Object.keys(node[key] as Tree).length === 0);
      if (isEmpty) delete node[key];
    };
    put(db, path.split('/'));
  };
  const tabs: Record<Tab, unknown[][]> = {
    Reports: [],
    Answers: answers.length > 0 ? [[...HEADINGS.Answers], ...answers] : [],
  };
  const calls: string[] = [];
  const hooks: {
    onRead?: () => void;
    refuse?: string;
    isDriveOff?: boolean;
    isWriteOff?: boolean;
    /** Runs once, right after the next file is made. */
    onSave?: () => void | Promise<void>;
  } = {};
  const files = new Map<string, { name: string; type: string; body: string }>();
  const drive = () => {
    if (hooks.isDriveOff) throw new Error('Google is down');
  };
  const ids = { last: 0 };
  const lengthOf = (row: unknown[]) =>
    row.reduce<number>(
      (last, cell, i) => (cell === '' || cell === undefined ? last : i + 1),
      0,
    );
  const sheet: Desk = {
    book,
    rows: async (tab) => {
      calls.push('read');
      hooks.onRead?.();
      return structuredClone(
        tabs[tab].map((row) => row.slice(0, lengthOf(row))),
      );
    },
    write: async (tab, row, column, values) => {
      calls.push('write');
      if (hooks.isWriteOff) throw new Error('Google is down');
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
    removeRow: async (row) => {
      calls.push('remove');
      tabs.Reports.splice(row - 1, 1);
    },
    newId: async () => {
      drive();
      ids.last += 1;
      return `file-${ids.last}`;
    },
    save: async (id, { name, type, base64 }) => {
      drive();
      calls.push('save');
      files.set(id, {
        name,
        type,
        body:
          type === 'text/plain'
            ? Buffer.from(base64, 'base64').toString('utf8')
            : base64,
      });
      const { onSave } = hooks;
      hooks.onSave = undefined;
      await onSave?.();
    },
    remove: async (id) => {
      drive();
      files.delete(id);
    },
    pause: async () => {},
  };
  const never = async () => {
    throw new Error('the desk never does this');
  };
  const store: ReportStore = {
    read: async (path) => structuredClone(at(path) ?? null),
    transaction: async (path, change) => {
      const next = change(structuredClone(at(path) ?? null));
      if (next === undefined) return false;
      set(path, next);
      return true;
    },
    update: async (values) => {
      Object.entries(values).forEach(([path, value]) => set(path, value));
    },
    readPicture: async () => '/9j/AAAA',
    savePicture: never,
    deletePicture: never,
    reportsWhere: never,
    reportsOf: never,
    reportsAbout: never,
    hasSignIn: never,
  };
  return {
    store,
    sheet,
    tabs,
    calls,
    hooks,
    files,
    fileNames: () => [...files.values()].map(({ name }) => name).sort(),
    kept: () => Object.keys((at((book ?? PROBLEMS).files) ?? {}) as Tree),
    stored: (number: string) =>
      readReport(at(`waybi/${node}/${number}`)),
    set: (number: string, value: Tree | null) =>
      set(`waybi/${node}/${number}`, value),
    copy: (number: string, zone = 'UTC') =>
      copyToDesk(store, sheet, number, zone),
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
  'a report gets a file of its own, its picture beside it, and one row that says neither who nor what',
  async () => {
    const s = setUp({ 'WB-1': report() });
    assert.equal(await s.copy('WB-1', 'America/New_York'), 'added');
    const saves = s.calls.filter((call) => call === 'save').length;
    assert.equal(await s.copy('WB-1', 'America/New_York'), 'nothing');
    assert.equal(
      s.calls.filter((call) => call === 'save').length,
      saves,
      'an unchanged report is not sent again',
    );
    assert.deepEqual(s.fileNames(), ['WB-1.jpg', 'WB-1.txt']);
    const words = [...s.files.values()].find(
      ({ type }) => type === 'text/plain',
    )!.body;
    assert.match(words, /From Sam, Dec 27, 2026.*2:14 PM/);
    assert.match(words, /The map opened zoomed out\./);
    assert.match(words, /phone: OnePlus 12/);
    assert.doesNotMatch(
      words,
      /\bsam\b/,
      'an account id has no place in Drive',
    );
    assert.deepEqual(s.tabs.Reports[0], [...HEADINGS.Reports]);
    assert.equal(s.tabs.Reports.length, 2);
    assert.doesNotMatch(JSON.stringify(s.tabs), /Sam|sam|zoomed|OnePlus/);
    const row = Object.fromEntries(
      HEADINGS.Reports.map((heading, i) => [heading, s.tabs.Reports[1][i]]),
    );
    assert.equal(row.Status, 'New');
    assert.equal(row.Screen, 'Map');
    assert.match(
      String(row['What they wrote']),
      /^https:\/\/drive\.google\.com\/file\/d\/file-\d+\/view$/,
    );
    assert.deepEqual(
      [lastColumn('Reports'), lastColumn('Answers')],
      ['G', 'E'],
    );
  },
);

await check(
  'what someone writes back joins the same file, and a picture leaves when the server drops it',
  async () => {
    const s = setUp({ 'WB-1': report() });
    await s.copy('WB-1');
    s.set(
      'WB-1',
      report({
        hasPicture: false,
        messages: {
          'their-key-1': { from: 'you', at: NOW, text: 'Still there today' },
        },
      }),
    );
    assert.equal(await s.copy('WB-1'), 'changed');
    assert.deepEqual(s.fileNames(), ['WB-1.txt']);
    assert.match([...s.files.values()][0].body, /Them, .*:\nStill there today/);
    assert.equal(s.tabs.Reports[1][6], 'None');
  },
);

await check(
  'files and row go with the report, and a day Google was down is made up for',
  async () => {
    const s = setUp({ 'WB-1': report() });
    await s.copy('WB-1');
    s.set('WB-1', null);
    s.hooks.isDriveOff = true;
    await assert.rejects(() => s.copy('WB-1'));
    assert.equal(s.files.size, 2);
    s.hooks.isDriveOff = false;
    await matchDesk(s.store, s.sheet, {}, 'UTC');
    assert.equal(s.files.size, 0);
    assert.deepEqual(s.numbers(), []);
    assert.deepEqual(s.kept(), []);
  },
);

await check(
  'a run that stops right after making a file still knows of it',
  async () => {
    const s = setUp({ 'WB-1': report() });
    s.hooks.onSave = () => {
      throw new Error('the server stopped');
    };
    await assert.rejects(() => s.copy('WB-1'), /stopped/);
    assert.equal(s.files.size, 1);
    s.set('WB-1', null);
    await s.copy('WB-1');
    assert.equal(s.files.size, 0);
  },
);

await check(
  'a report deleted while its file is being made leaves nothing behind',
  async () => {
    const s = setUp({ 'WB-1': report() });
    s.hooks.onSave = async () => {
      s.files.clear();
      s.set('WB-1', null);
      await s.copy('WB-1');
      s.files.set('file-1', { name: 'late', type: 'text/plain', body: 'late' });
    };
    assert.equal(await s.copy('WB-1'), 'nothing');
    assert.equal(s.files.size, 0);
    assert.deepEqual(s.kept(), []);
    assert.deepEqual(s.numbers(), []);
  },
);

await check(
  'two runs on one new report share its files, and both go with it',
  async () => {
    const reports = { 'WB-1': report() };
    const s = setUp(reports);
    await Promise.all([
      s.copy('WB-1'),
      matchDesk(s.store, s.sheet, reports, 'UTC'),
    ]);
    assert.deepEqual(s.fileNames(), ['WB-1.jpg', 'WB-1.txt']);
    s.set('WB-1', null);
    await matchDesk(s.store, s.sheet, {}, 'UTC');
    assert.equal(s.files.size, 0);
  },
);

await check(
  "a sheet that can't be read keeps no file past its time",
  async () => {
    const s = setUp({ 'WB-1': report(), 'WB-2': report() });
    await s.copy('WB-1');
    await s.copy('WB-2');
    s.tabs.Reports[0][1] = 'State';
    s.set('WB-1', null);
    const left = report({ hasPicture: false });
    s.set('WB-2', left);
    await assert.rejects(
      () => matchDesk(s.store, s.sheet, { 'WB-2': left }, 'UTC'),
      /headings/,
    );
    assert.deepEqual(s.fileNames(), ['WB-2.txt']);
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
    assert.equal(s.tabs.Reports[1][0], 'WB-2');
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
    s.tabs.Reports[2][3] = 'changed by hand';
    await matchDesk(s.store, s.sheet, reports, 'UTC');
    assert.deepEqual(s.numbers(), ['WB-1', 'WB-2', 'Something else', 'WB-3']);
    assert.equal(s.tabs.Reports[2][3], 'Map');
    s.calls.length = 0;
    assert.deepEqual(await matchDesk(s.store, s.sheet, reports, 'UTC'), {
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
    assert.equal((await matchDesk(s.store, s.sheet, reports, 'UTC')).failed, 1);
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
  "an answer whose tick couldn't come off isn't sent again when they write back first",
  async () => {
    const s = setUp({ 'WB-1': report() }, [
      ['WB-1', 'Which phone?', QUESTION, true],
    ]);
    s.hooks.isWriteOff = true;
    await assert.rejects(() => s.send());
    s.hooks.isWriteOff = false;
    const kept = s.stored('WB-1')!;
    s.set('WB-1', {
      ...kept,
      status: 'new',
      messages: {
        ...kept.messages,
        'their-key-1': { from: 'you', at: NOW + 50, text: 'The Fold' },
      },
    });
    await s.send(NOW + 99);
    assert.equal(texts(s.stored('WB-1')).length, 1);
    assert.equal(s.stored('WB-1')!.status, 'new');
    assert.equal(s.tabs.Answers[1][3], false);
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

/** A report about a person, as problemReports.ts stores one: nothing about the phone. */
const aboutAlex = (extra: Tree = {}): Tree => {
  const { details: _details, log: _log, ...rest } = report();
  return {
    ...rest,
    words: '',
    about: { uid: 'alex-uid', name: 'Alex', reason: 'scared' },
    ...extra,
  };
};

await check(
  'a report about a person goes in a sheet of its own that holds no name and no words',
  async () => {
    const s = setUp({ 'WP-2': aboutAlex({ words: 'All day long.' }) }, [], PEOPLE);
    assert.equal(await s.copy('WP-2'), 'added');
    assert.equal(await s.copy('WP-2'), 'nothing');
    assert.deepEqual(s.tabs.Reports[0], [...PEOPLE.headings.Reports]);
    assert.deepEqual(
      [...s.tabs.Reports[1].slice(0, 2), s.tabs.Reports[1][3]],
      ['WP-2', 'New', 'They scare me or follow me'],
    );
    assert.doesNotMatch(JSON.stringify(s.tabs), /Alex|alex|Sam|sam|All day/);
    const file = [...s.files.values()].find(({ name }) => name === 'WP-2.txt')!;
    assert.match(file.body, /Only the owner reads it/);
    assert.match(file.body, /About Alex/);
    assert.match(file.body, /What's wrong:\nThey scare me or follow me/);
    assert.match(file.body, /Their words:\nAll day long\./);
    assert.doesNotMatch(file.body, /alex-uid|Phone and app|counts/);
  },
);

await check(
  'nothing of the two sheets is shared, and neither takes a report of the other kind',
  async () => {
    assert.notEqual(PEOPLE.title, PROBLEMS.title);
    assert.notEqual(PEOPLE.files, PROBLEMS.files);
    assert.notEqual(PEOPLE.answer, PROBLEMS.answer);
    const both = { 'WB-1': report(), 'WP-2': aboutAlex() };
    const problems = setUp(both);
    await matchDesk(problems.store, problems.sheet, both, 'UTC');
    assert.deepEqual(problems.numbers(), ['WB-1']);
    assert.doesNotMatch(JSON.stringify([...problems.files.values()]), /Alex/);
    const people = setUp(both, [['WB-1', 'Hello', 'Answered', true]], PEOPLE);
    await matchDesk(people.store, people.sheet, both, 'UTC');
    assert.deepEqual(people.numbers(), ['WP-2']);
    assert.deepEqual(await people.send(), { sent: 0, heldBack: 1 });
    assert.match(String(people.tabs.Answers[1][4]), /Like WP-3/);
  },
);

await check(
  'a report about a person leaves its sheet and its files when it goes, and the daily match keeps them right',
  async () => {
    const reports = { 'WP-2': aboutAlex() };
    const s = setUp(reports, [], PEOPLE);
    await matchDesk(s.store, s.sheet, reports, 'UTC');
    assert.deepEqual([s.numbers(), s.kept()], [['WP-2'], ['WP-2']]);
    s.calls.length = 0;
    await matchDesk(s.store, s.sheet, reports, 'UTC');
    assert.deepEqual(s.calls, ['read']);
    s.set('WP-2', null);
    assert.equal(await s.copy('WP-2'), 'removed');
    assert.deepEqual([s.numbers(), s.fileNames(), s.kept()], [[], [], []]);
  },
);

await check(
  'one run at a time makes or clears the folder for reports about people, and never one that another run made',
  async () => {
    const place = { folderId: 'F1', sheetId: 'S1', reportsTabId: 0 };
    assert.deepEqual(holdToMake(null, NOW), { heldAt: NOW, oldFolderId: null });
    assert.equal(holdToMake({ heldAt: NOW - 1 }, NOW), undefined);
    assert.equal(holdToMake(place, NOW), undefined);
    assert.equal(holdToMake({ heldAt: NOW - HOLD_MS }, NOW)?.heldAt, NOW);
    const gone = { folderId: 'F1', isHidden: false };
    const held = holdToClear({ ...place, oldFolderId: 'F0' }, gone, NOW);
    assert.deepEqual(held, { heldAt: NOW, oldFolderId: 'F0' });
    assert.equal(holdToMake(held, NOW + 1), undefined, 'not while it clears');
    assert.equal(
      holdToClear({ ...place, folderId: 'F2' }, gone, NOW),
      undefined,
      'a new folder stays',
    );
    assert.equal(
      holdToClear(place, { ...gone, isHidden: true }, NOW)?.oldFolderId,
      'F1',
    );
    assert.equal(holdToClear(null, gone, NOW), null);
  },
);

await check(
  'an answer about a person reads as answered, never as staying the same',
  async () => {
    const s = setUp(
      { 'WP-2': aboutAlex(), 'WP-3': aboutAlex() },
      [
        ['WP-2', 'Thanks for telling us.', 'Answered', true],
        ['WP-3', 'Thanks.', SAME, true],
      ],
      PEOPLE,
    );
    assert.deepEqual(await s.send(), { sent: 1, heldBack: 1 });
    assert.equal(s.stored('WP-2')!.status, 'same');
    assert.deepEqual(
      s.tabs.Answers[1].slice(0, 4),
      ['WP-2', '', 'Answered', false],
      'what she wrote leaves the sheet once it is sent',
    );
    assert.equal(s.tabs.Answers[2][1], 'Thanks.', 'and stays when it is not');
    await s.copy('WP-2');
    assert.equal(s.tabs.Reports[1][1], 'Answered');
  },
);

await check(
  'the public workflow never moves a report about a person',
  async () => {
    const s = setUp({ 'WP-2': aboutAlex() }, [], PEOPLE);
    const fix = { status: 'fixed', fixedIn: '0.1.9' } as const;
    assert.equal(await changeReport(s.store, 'WP-2', fix, NOW), false);
    assert.equal(s.stored('WP-2')!.status, 'new');
    assert.throws(() =>
      readStatusRequest({ REPORTS: 'WB-1 WP-2', STATUS: 'fixing' }),
    );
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
      assert.throws(() => readStatusRequest(env), Error, JSON.stringify(env)),
    );
  },
);

const REPORTS_TAB_ID = 7;
type Request = Record<string, Record<string, never>>;
const requestsOf = (list: object[], kind: string) =>
  (list as Request[]).flatMap((one) => (kind in one ? [one[kind]] : [])) as unknown as Tree[];
/** Every value under `key`, however deep. */
const valuesOf = (from: unknown, key: string): unknown[] =>
  typeof from === 'object' && from !== null
    ? Object.entries(from).flatMap(([name, value]) => [
        ...(name === key ? [value] : []),
        ...valuesOf(value, key),
      ])
    : [];
const SHEETS: [string, Book, string[]][] = [
  ['problems', PROBLEMS, ['A question for them', 'Staying the same']],
  ['people', PEOPLE, ['A question for them', 'Answered']],
];

for (const [name, book, choices] of SHEETS) {
  const setup = setupRequests(book, REPORTS_TAB_ID);
  const look = lookRequests(book, REPORTS_TAB_ID);

  await check(`a new sheet of ${name} has the tabs, headings and choices the server works by`, async () => {
    assert.deepEqual(Object.keys(book.headings), ['Reports', 'Answers']);
    assert.deepEqual(valuesOf(setup, 'title'), ['Reports', 'Answers']);
    assert.deepEqual(
      requestsOf(setup, 'updateCells').map((cells) => valuesOf(cells, 'stringValue')),
      [book.headings.Reports, book.headings.Answers].map((row) => [...row]),
    );
    const lists = requestsOf(setup, 'setDataValidation').filter((one) =>
      valuesOf(one, 'type').includes('ONE_OF_LIST'),
    );
    assert.equal(lists.length, 1);
    assert.deepEqual(valuesOf(lists[0], 'userEnteredValue'), choices);
    assert.deepEqual(Object.keys(book.answers), choices);
    assert.deepEqual(valuesOf(lists[0], 'strict'), [true]);
  });

  await check(`how a sheet of ${name} looks changes no heading, name or choice`, async () => {
    assert.deepEqual(valuesOf(look, 'title'), [HOW_TAB]);
    assert.equal(requestsOf(look, 'updateCells').length, 1);
    const [cells] = requestsOf(look, 'updateCells');
    const [how] = requestsOf(look, 'addSheet').map(({ properties }) => properties as Tree);
    assert.equal((cells.start as Tree).sheetId, how.sheetId);
    assert.ok(![REPORTS_TAB_ID, 1].includes(how.sheetId as number));
    // Everything else changes only how cells look, never what is in them.
    for (const fields of valuesOf(look, 'fields') as string[])
      assert.ok(fields.startsWith('userEnteredValue,') === (fields === cells.fields), fields);
    // Only warnings: a lock would stop the server's own writes, or the owner's.
    assert.ok(requestsOf(look, 'addProtectedRange').every((one) => (one.protectedRange as Tree).warningOnly === true));
  });

  await check(`How to use in the sheet of ${name} names what is really there`, async () => {
    const words = howRows(book.howTo);
    const text = words.flat().join('\n');
    for (const heading of book.headings.Answers.slice(0, 5))
      assert.ok(words.some(([first]) => first?.replace(/^\d\. /, '') === heading), heading);
    for (const choice of choices) assert.ok(text.includes(choice), choice);
    assert.ok(text.includes(book.exampleNumber));
    assert.ok(words.every((row) => row.length <= 2));
  });
}

await check('people: How to use never says a session or GitHub can act on one', async () => {
  const text = howRows(PEOPLE.howTo).flat().join('\n');
  assert.ok(!/actions\/workflows|WB-|Being fixed|Staying the same/.test(text));
  assert.ok(text.includes('Claude never opens this folder or sheet.'));
});

await check('the server never writes to How to use', async () => {
  const s = setUp({ 'WB-1': report() }, [['WB-1', 'Which phone?', 'A question for them', true]]);
  const asked = new Set<string>();
  const seen: Desk = {
    ...s.sheet,
    rows: (tab) => (asked.add(tab), s.sheet.rows(tab)),
    write: (tab, ...rest) => (asked.add(tab), s.sheet.write(tab, ...rest)),
  };
  await copyToDesk(s.store, seen, 'WB-1', 'UTC');
  await sendAnswers(s.store, seen, NOW, 'UTC');
  await matchDesk(s.store, seen, { 'WB-1': report() }, 'UTC');
  assert.deepEqual([...asked].sort(), ['Answers', 'Reports']);
});

console.log(`Waybi report desk: ${passed} checks passed.`);
