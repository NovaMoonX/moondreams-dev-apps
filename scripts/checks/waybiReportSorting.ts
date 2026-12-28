import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { HEADINGS } from '../../functions/src/apps/waybi/reportDesk.ts';
import { reportsToSort, SORTED_RANGE } from '../waybi/reportsToSort.ts';

// The morning session sorts problem reports and never a report about a person: only the owner reads and acts on those.

let passed = 0;
function check(title: string, run: () => void) {
  try {
    run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const link = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const row = (number: string, status = 'New', words = link(`w-${number}`)) => [
  number,
  status,
  'Dec 28, 2026',
  'Map',
  '0.1.7',
  words,
  'None',
];
const read = (rows: unknown[][], range = 'Reports!A1:G40') => ({
  range,
  majorDimension: 'ROWS',
  values: [[...HEADINGS.Reports], ...rows],
});
const numbers = (from: unknown) =>
  reportsToSort(from).map(({ number }) => number);

check(
  'new problem reports are sorted, and ones already looked at are not',
  () => {
    assert.deepEqual(
      numbers(
        read([
          row('WB-1'),
          row('WB-2', 'Being fixed'),
          row('WB-3', 'Fixed in 0.1.8'),
          row('WB-4', 'A question for them'),
          row('WB-5'),
        ]),
      ),
      ['WB-1', 'WB-5'],
    );
    assert.deepEqual(numbers(read([])), []);
    assert.deepEqual(numbers({ ...read([row('WB-1')]), range: SORTED_RANGE }), [
      'WB-1',
    ]);
  },
);

check(
  'the People tab is refused, however its range is written and whatever its rows look like',
  () => {
    for (const range of [
      'People!A1:G40',
      "'People'!A1:G40",
      "'People '!A1:G",
      "'Reports about people'!A1:G40",
      "'Reports!People'!A1:G40",
      'Reports',
      '',
    ])
      assert.throws(
        () => reportsToSort(read([row('WB-1')], range)),
        /Read only/,
      );
    assert.throws(() => reportsToSort({ values: [row('WB-1')] }), /Read only/);
  },
);

check('a read of more than the one tab is refused whole', () => {
  const both = [read([row('WB-1')]), read([row('WB-2')], 'People!A1:G40')];
  assert.throws(() => reportsToSort(both), /Read only/);
  assert.throws(() => reportsToSort({ valueRanges: both }), /Read only/);
  assert.throws(
    () => reportsToSort({ ...both[0], valueRanges: both }),
    /Read only/,
  );
});

check('a row about a person that lands in Reports is never picked up', () => {
  const about = [
    row('WP-7'),
    row('P-7'),
    row('WB-7 Kai'),
    row('Kai'),
    row(''),
    row('WB-8', 'New', 'Kai keeps asking where I am'),
    row('WB-9', 'New', 'https://example.com/file/d/x/view'),
  ];
  assert.deepEqual(numbers(read([...about, row('WB-1')])), ['WB-1']);
});

check('rows under other headings are refused', () => {
  const values = [['Number', 'Who', 'By'], row('WB-1')];
  assert.throws(
    () => reportsToSort({ range: 'Reports!A1:G40', values }),
    /headings/,
  );
});

check('the session is told to read only this range', () => {
  const steps = readFileSync('docs/waybi/report-sorting.md', 'utf8');
  assert.ok(
    steps.includes(`\`${SORTED_RANGE}\``),
    'the steps name another range',
  );
});

console.log(`${passed} passed`);
