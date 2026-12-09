import assert from 'node:assert/strict';

import {
  buildComparison,
  valuesDiffer,
} from '../../src/lib/compare/compare.ts';
import {
  describeStanding,
  markCandidate,
  rankCandidates,
  type RankContext,
  type RankItem,
} from '../../src/lib/compare/rank.ts';
import type {
  CompareCandidate,
  CompareCriterion,
  CompareMark,
} from '../../src/lib/compare/types.ts';

const typed = (state: CompareMark['state']): CompareMark => ({
  state,
  source: { kind: 'TYPED', byUid: 'u', at: 1, isConfirmed: true },
});

const candidate = (
  marks: CompareCandidate['marks'] = {},
): CompareCandidate => ({
  linkUrl: null,
  priceMinor: null,
  pricePeriod: null,
  currency: null,
  facts: {},
  location: null,
  marks,
  isShortlisted: false,
  pickedAt: null,
});

const item = (
  id: string,
  marks: CompareCandidate['marks'] = {},
  votes = 0,
): RankItem => ({ id, candidate: candidate(marks), votes });

const criterion = (
  id: string,
  overrides: Partial<CompareCriterion> = {},
): CompareCriterion => ({
  id,
  text: id,
  tier: 'MUST',
  kind: 'YES_NO',
  factKey: null,
  limit: null,
  place: null,
  order: 0,
  createdBy: 'u',
  createdAt: 1,
  lastEditedAt: 1,
  ...overrides,
});

const facts: Record<string, Record<string, number | null>> = {};
const ctx: RankContext = {
  readFact: (row, key) => facts[row.id]?.[key] ?? null,
  timeTo: {},
};

const yesNo = criterion('yn');
const atMost = criterion('am', {
  kind: 'AT_MOST',
  factKey: 'price',
  limit: 100,
});
const atLeast = criterion('al', {
  kind: 'AT_LEAST',
  factKey: 'beds',
  limit: 3,
});
const timeTo = criterion('tt', { kind: 'TIME_TO', limit: 20 });

assert.equal(markCandidate(item('a', { yn: typed('MET') }), yesNo, ctx), 'MET');
assert.equal(
  markCandidate(item('a', { yn: typed('NOT_MET') }), yesNo, ctx),
  'NOT_MET',
);
assert.equal(
  markCandidate(item('a'), yesNo, ctx),
  null,
  'no mark is not known',
);
assert.equal(
  markCandidate(
    item('a', { yn: typed('MAYBE' as unknown as CompareMark['state']) }),
    yesNo,
    ctx,
  ),
  null,
  'an unexpected mark state is not known',
);

facts.a = { price: 100, beds: 3 };
facts.b = { price: 101, beds: 2 };
assert.equal(
  markCandidate(item('a'), atMost, ctx),
  'MET',
  'at the limit meets an at-most',
);
assert.equal(markCandidate(item('b'), atMost, ctx), 'NOT_MET');
assert.equal(
  markCandidate(item('a'), atLeast, ctx),
  'MET',
  'at the limit meets an at-least',
);
assert.equal(markCandidate(item('b'), atLeast, ctx), 'NOT_MET');
assert.equal(
  markCandidate(item('c'), atMost, ctx),
  null,
  'a missing value is not known',
);
assert.equal(
  markCandidate(
    item('c'),
    criterion('x', { kind: 'AT_MOST', factKey: null, limit: 1 }),
    ctx,
  ),
  null,
  'a test with no fact reads not known',
);

const timed: RankContext = {
  ...ctx,
  timeTo: { a: { tt: 20 }, b: { tt: 21 }, c: { tt: null } },
};
assert.equal(markCandidate(item('a'), timeTo, timed), 'MET');
assert.equal(markCandidate(item('b'), timeTo, timed), 'NOT_MET');
assert.equal(
  markCandidate(item('c'), timeTo, timed),
  null,
  'a null time is not known',
);
assert.equal(
  markCandidate(item('d'), timeTo, timed),
  null,
  'a missing time is not known',
);

for (const kind of ['AT_MOST', 'AT_LEAST', 'TIME_TO'] as const) {
  assert.equal(
    markCandidate(
      item('a'),
      criterion('n', { kind, factKey: 'beds', limit: null }),
      timed,
    ),
    null,
    `a null limit reads not known for ${kind}`,
  );
}

const mixed = [
  criterion('m1'),
  criterion('m2'),
  criterion('m3', { kind: 'AT_MOST', factKey: 'price', limit: 100 }),
  criterion('n1', { tier: 'NICE' }),
  criterion('n2', { tier: 'NICE' }),
];
const standing = describeStanding(
  item('a', { m1: typed('MET'), m2: typed('NOT_MET'), n1: typed('MET') }),
  mixed,
  ctx,
);
assert.equal(standing.mustTotal, 3);
assert.equal(standing.mustMet, 2);
assert.deepEqual(standing.mustMissedIds, ['m2']);
assert.deepEqual(standing.mustUnknownIds, []);
assert.equal(standing.niceTotal, 2);
assert.equal(
  standing.niceMet,
  1,
  'a nice that is not known never counts as met',
);
assert.deepEqual(standing.marks, {
  m1: 'MET',
  m2: 'NOT_MET',
  m3: 'MET',
  n1: 'MET',
  n2: null,
});

const musts = [criterion('m1'), criterion('m2')];
const niceOne = criterion('n1', { tier: 'NICE' });
const idsOf = (rows: ReturnType<typeof rankCandidates>) =>
  rows.map((row) => row.item.id);
const noPrice = () => null;

const groups = rankCandidates(
  [
    item('misses', { m1: typed('NOT_MET'), m2: typed('MET') }),
    item('unknown', { m1: typed('MET') }),
    item('meets', { m1: typed('MET'), m2: typed('MET') }),
  ],
  musts,
  ctx,
  noPrice,
);
assert.deepEqual(idsOf(groups), ['meets', 'unknown', 'misses']);
assert.deepEqual(
  groups.map((row) => row.group),
  ['MEETS', 'UNKNOWN', 'MISSES'],
);

assert.deepEqual(
  idsOf(
    rankCandidates(
      [
        item('one', { m1: typed('MET') }),
        item('two', { m1: typed('MET'), m2: typed('NOT_MET') }),
        item('none'),
      ],
      musts,
      ctx,
      noPrice,
    ),
  ),
  ['one', 'none', 'two'],
  'a miss outranks nothing, and within a group the most musts met first',
);

assert.deepEqual(
  idsOf(
    rankCandidates(
      [
        item('few', { m1: typed('MET'), m2: typed('MET') }, 9),
        item(
          'more',
          { m1: typed('MET'), m2: typed('MET'), n1: typed('MET') },
          0,
        ),
      ],
      [...musts, niceOne],
      ctx,
      noPrice,
    ),
  ),
  ['more', 'few'],
  'nice met beats votes',
);

assert.deepEqual(
  idsOf(rankCandidates([item('a', {}, 1), item('b', {}, 3)], [], ctx, noPrice)),
  ['b', 'a'],
  'zero criteria rank by votes',
);

const prices: Record<string, number | null> = {
  a: 300,
  b: 100,
  c: null,
  d: 100,
};
const byPrice = (row: RankItem) => prices[row.id] ?? null;
assert.deepEqual(
  idsOf(
    rankCandidates(
      [item('c'), item('a'), item('b'), item('d')],
      [],
      ctx,
      byPrice,
    ),
  ),
  ['b', 'd', 'a', 'c'],
  'equal votes rank by the lowest price, no price last, then the input order',
);

assert.deepEqual(
  idsOf(rankCandidates([item('z'), item('y')], musts, ctx, noPrice)),
  ['z', 'y'],
  'a full tie keeps the input order',
);

const compared = buildComparison(
  [item('a', { yn: typed('MET') }), item('b')],
  [
    criterion('nice', { tier: 'NICE', order: 0 }),
    criterion('second', { order: 2 }),
    criterion('yn', { order: 0 }),
    criterion('first', {
      order: 1,
      kind: 'AT_MOST',
      factKey: 'price',
      limit: 100,
    }),
  ],
  ctx,
);
assert.deepEqual(
  compared.map((row) => row.criterion.id),
  ['yn', 'first', 'second', 'nice'],
  'musts first, then nices, each by order',
);
assert.deepEqual(
  compared[0]?.cells,
  [
    { state: 'MET', figure: null },
    { state: 'UNKNOWN', figure: null },
  ],
  'a words-only row with a missing mark is unknown',
);
assert.equal(compared[0]?.differs, true);
assert.deepEqual(
  compared[1]?.cells,
  [
    { state: 'MET', figure: 100 },
    { state: 'NOT_MET', figure: 101 },
  ],
  'a limit row carries its figure',
);
assert.equal(
  buildComparison([item('a'), item('a')], [yesNo, atMost], ctx).every(
    (row) => !row.differs,
  ),
  true,
  'two equal columns do not differ',
);
assert.equal(valuesDiffer([1, 1, 1]), false);
assert.equal(valuesDiffer([1, null]), true);
assert.equal(valuesDiffer([]), false);

console.log('compareRank: all cases pass');
