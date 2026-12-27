// A coming pay reads the same on the day page, the preview, Days, the Plan lane and the warning: `npm run check:runway-payday-steps`.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import { toFiguresInput } from '../../src/apps/runway/engine/figures.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import { runNow } from '../../src/apps/runway/engine/lookahead.ts';
import { toRecordLines } from '../../src/apps/runway/engine/confirm.ts';
import {
  getComingView,
  selectComingDraft,
  selectLookahead,
} from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import {
  previewChange,
  walkedInputSteps,
  type PreviewChange,
} from '../../src/apps/runway/store/selectors/previewSelectors.ts';
import {
  computeDraftView,
  selectBillProgress,
  selectComingDays,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { selectShortItems } from '../../src/apps/runway/utils/shortItems.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  OpenMove,
  OpenVersion,
  PlanItemDoc,
  Schedule,
} from '../../src/apps/runway/types.ts';

const d = (month: number, day: number) =>
  Date.UTC(month > 6 ? 2026 : 2027, month - 1, day);
const today = d(11, 20);
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
const ITEM = 'groceries';

interface Plan {
  jobs: { cents: number; on: number; paired: number | null }[];
  maxCents: number | null;
  heldCents: number;
  wantCents: number;
  rentCents: number;
  beforeCents: number;
  afterCents: number;
}

const item = (
  id: string,
  kind: PlanItemDoc['kind'],
  parentId: string | null = null,
): PlanItemDoc => ({
  id,
  kind,
  parentId,
  createdAt: today,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
});

const version = (itemId: string, kind: string, payload: object) =>
  ({
    id: `v_${itemId}`,
    itemId,
    kind,
    createdAt: today,
    effectiveFrom: today,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

const envelopeOf = (o: Plan, cents: number) => ({
  name: 'Groceries',
  emoji: null,
  priority: 'must',
  orderIndex: 2,
  groupId: null,
  funding: {
    amount: { kind: 'exact', cents },
    cadence: { kind: 'everyIncomeDay' },
  },
  extras: o.wantCents
    ? [{ tier: 'want', cents: o.wantCents, orderIndex: 9 }]
    : [],
  maxCents: o.maxCents,
  refillBelow: null,
  spillTo: [],
});

const stateOf = (o: Plan, cents: number) => {
  const input = toFiguresInput({
    today,
    zone: null,
    plan: { startDate: today, stance: 'conservative', trackingPeriods: [] },
    items: [
      ...o.jobs.flatMap((_, index) => [
        item(`job${index}`, 'source'),
        item(`line${index}`, 'payLine', `job${index}`),
      ]),
      item(ITEM, 'envelope'),
      ...(o.rentCents ? [item('rent', 'envelope')] : []),
    ],
    versions: [
      ...o.jobs.flatMap((job, index) => [
        version(`job${index}`, 'source', {
          name: `Job ${index}`,
          pairings: [],
        }),
        version(`line${index}`, 'payLine', {
          name: 'Pay',
          accountId: null,
          schedule: {
            kind: 'weekly',
            anchor: job.on,
            monthDays: [],
          } satisfies Schedule,
          amount: exact(job.cents),
          ending: { onDate: job.on + 14 * DAY_MS, afterCount: null },
          stanceOverride: null,
          pairings:
            job.paired === null
              ? []
              : [
                  {
                    targetItemId: ITEM,
                    amount: { kind: 'exact', cents: job.paired },
                    topUpFromAnySource: false,
                    onShort: 'leaveShort',
                  },
                ],
        }),
      ]),
      version(ITEM, 'envelope', envelopeOf(o, cents)),
      ...(o.rentCents
        ? [
            version('rent', 'envelope', {
              ...envelopeOf(o, o.rentCents),
              name: 'Rent',
              orderIndex: 1,
              extras: [],
              maxCents: null,
            }),
          ]
        : []),
    ],
    days: [],
    records: [],
    moves: o.heldCents
      ? [
          {
            id: 'held',
            kind: 'transfer',
            date: today,
            refId: ITEM,
            reversesMoveId: null,
            createdAt: today,
            payload: {
              fromId: null,
              toId: ITEM,
              cents: o.heldCents,
              note: null,
              isOutside: false,
              route: null,
            },
          } as unknown as OpenMove,
        ]
      : [],
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  });
  return {
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: today, closing: null, startDate: today },
      recordsFor: '',
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    },
  } as unknown as RootState;
};

const aloneOf = (state: RootState, dayKey: string) =>
  computeDraftView(
    state.runway.items,
    state.runway.versions,
    selectStance(state),
    state.runway.days,
    dayKey,
    today,
    selectDraftHeldByItem(state),
    selectRefillWaitingIds(state),
    selectSettledKey(state),
    selectBillProgress(state),
  )!;

const readPlan = (state: RootState) => {
  const lookahead = selectLookahead(state, today);
  const days = selectComingDays(state, today).map((day) => {
    const alone = aloneOf(state, day.dayKey);
    const view = getComingView(lookahead, day, today, () => alone);
    return { day, view, alone };
  });
  return { lookahead, days };
};

type Read = ReturnType<typeof readPlan>;

const shortOf = (view: Read['days'][number]['view'], isMustOnly = false) =>
  view.draft.lines
    .filter(
      (line) => line.itemId === ITEM && (!isMustOnly || line.tier === 'must'),
    )
    .reduce((sum, line) => sum + line.shortBy, 0);

const assertAgrees = (name: string, { lookahead, days }: Read) => {
  days.forEach(({ day, view }) => {
    const said = lookahead.problems
      .filter(
        (problem) =>
          problem.kind === 'short' &&
          problem.dayKey === day.dayKey &&
          problem.itemId === ITEM,
      )
      .reduce(
        (sum, problem) =>
          sum + (problem.kind === 'short' ? problem.shortBy : 0),
        0,
      );
    assert.equal(said, shortOf(view, true), `${name}: warning and day page`);
    const walked = lookahead.steps.find((step) => step.dayKey === day.dayKey);
    assert.deepEqual(
      walked?.lines.map(({ itemId, cents, shortBy }) => [
        itemId,
        cents,
        shortBy,
      ]),
      view.draft.lines.map(({ itemId, cents, shortBy }) => [
        itemId,
        cents,
        shortBy,
      ]),
      `${name}: walk and day page`,
    );
  });
  const lane = selectShortItems({ lookahead, billShorts: [] }).find(
    (row) => row.itemId === ITEM,
  );
  const first = days.find(({ view }) => shortOf(view, true) > 0);
  assert.equal(lane?.on, first?.day.on, `${name}: Plan lane day`);
  assert.equal(
    lane?.shortCents,
    first && shortOf(first.view, true),
    `${name}: Plan lane`,
  );
};

const changeOf = (o: Plan): PreviewChange =>
  ({
    kind: 'versions',
    versions: [
      {
        itemId: ITEM,
        kind: 'envelope',
        effectiveFrom: today,
        effectiveUntil: null,
        changeId: 'what-if',
        payload: envelopeOf(o, o.afterCents),
      },
    ],
  }) as unknown as PreviewChange;

const counts = {
  alreadyShort: 0,
  newlyShort: 0,
  lessShort: 0,
  noLongerShort: 0,
  sameAsAlone: 0,
};

const checkPlan = (name: string, o: Plan) => {
  const state = stateOf(o, o.beforeCents);
  const before = readPlan(state);
  const after = readPlan(stateOf(o, o.afterCents));
  assertAgrees(`${name} before`, before);
  assertAgrees(`${name} after`, after);
  const change = changeOf(o);
  const rows = previewChange(
    runNow(walkedInputSteps(state, today, change)),
    change,
  );
  after.days.forEach(({ day, view }, index) => {
    const was = shortOf(before.days[index].view);
    const now = shortOf(view);
    if (was > 0 && now === was) counts.alreadyShort += 1;
    if (was === 0 && now > 0) counts.newlyShort += 1;
    if (now > 0 && now < was) counts.lessShort += 1;
    if (was > 0 && now === 0) counts.noLongerShort += 1;
    const row = rows.find((entry) => entry.dayKey === day.dayKey);
    const entries = row
      ? [...row.effect.lines, ...row.effect.shortened].filter(
          (entry) => entry.itemId === ITEM,
        )
      : [];
    if (entries.length === 0) {
      assert.equal(now, was, `${name}: a short that moved has a preview row`);
      return;
    }
    const sum = (key: 'beforeShortCents' | 'afterShortCents') =>
      entries.reduce((total, entry) => total + (entry[key] ?? 0), 0);
    assert.equal(sum('beforeShortCents'), was, `${name}: preview before`);
    assert.equal(sum('afterShortCents'), now, `${name}: preview after`);
  });
  // With nothing short or paired before it, drafting a pay alone was already right.
  if (o.jobs.every((job) => job.paired === null)) {
    const firstShort = before.days.findIndex(({ view }) =>
      view.draft.lines.some((line) => line.shortBy > 0),
    );
    before.days
      .slice(0, firstShort === -1 ? before.days.length : firstShort + 1)
      .forEach(({ view, alone }) => {
        counts.sameAsAlone += 1;
        assert.deepEqual(
          view.draft.lines,
          alone.draft.lines,
          `${name}: same as drafted alone`,
        );
      });
  }
};

// Park-Miller, so a failing plan is the same on every run.
const random = (seed: number) => {
  const state = { value: seed };
  return <T>(choices: readonly T[]) => {
    state.value = (state.value * 48_271) % 2_147_483_647;
    return choices[state.value % choices.length];
  };
};

const madeUp = (seed: number): Plan => {
  const pick = random(seed * 7_919 + 1);
  return {
    jobs: [d(11, 27), d(11, 30)].slice(0, pick([1, 2, 2])).map((on) => ({
      cents: pick([12_000, 40_000, 90_000, 200_000]),
      on,
      paired: pick([null, null, 10_000, 30_000]),
    })),
    maxCents: pick([null, 50_000, 90_000, 150_000]),
    heldCents: pick([0, 20_000, 37_800]),
    wantCents: pick([0, 0, 5_000]),
    rentCents: pick([0, 10_000, 60_000]),
    beforeCents: pick([5_000, 15_000, 50_000, 60_000]),
    afterCents: pick([5_000, 15_000, 50_000, 60_000]),
  };
};

const payB = (o: Plan) => {
  const { days } = readPlan(stateOf(o, o.afterCents));
  return days[1].view.draft.lines
    .filter((line) => line.itemId === ITEM)
    .map(({ demandCents, cents, shortBy }) => [demandCents, cents, shortBy]);
};

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

// Cap and rule $500, pay A pairs $100: pay B asks the $400 of room that is left.
assert.deepEqual(
  payB({
    jobs: [
      { cents: 200_000, on: d(11, 27), paired: 10_000 },
      { cents: 100_000, on: d(11, 30), paired: null },
    ],
    maxCents: 50_000,
    heldCents: 0,
    wantCents: 0,
    rentCents: 0,
    beforeCents: 50_000,
    afterCents: 50_000,
  }),
  [[40_000, 40_000, 0]],
);
// $378 held and $300 paired leave $222 of room under $900; pay B's $120 is spoken for.
assert.deepEqual(
  payB({
    jobs: [
      { cents: 214_000, on: d(11, 27), paired: 30_000 },
      { cents: 12_000, on: d(11, 30), paired: null },
    ],
    maxCents: 90_000,
    heldCents: 37_800,
    wantCents: 0,
    rentCents: 12_000,
    beforeCents: 15_000,
    afterCents: 60_000,
  }),
  [[22_200, 0, 22_200]],
);

const figures = (
  lines: readonly { itemId: string; cents: number; shortBy: number }[],
) => lines.map(({ itemId, cents, shortBy }) => [itemId, cents, shortBy]);

const openDayOf = (
  dayKey: string,
  payloads: Record<string, unknown>,
  doneLineIds: string[] = [],
) => ({
  id: dayKey,
  payLineId: 'line1',
  sourceId: 'job1',
  expectedOn: d(11, 30),
  arrivedOn: null,
  confirmedAt: null,
  status: 'draft',
  doneLineIds,
  handDoneLineIds: doneLineIds,
  handUndoneLineIds: [],
  moveNotes: {},
  override: {
    pairings: null,
    holdResolutions: {},
    payloads,
    billCents: {},
    horizonCents: {},
  },
});

const withDays = (state: RootState, days: unknown[]) =>
  ({ runway: { ...state.runway, days } }) as unknown as RootState;

// An earlier pay still open, light and paired, leaving the later one short.
const open: Plan = {
  jobs: [
    { cents: 12_000, on: d(11, 27), paired: 30_000 },
    { cents: 40_000, on: d(11, 30), paired: null },
  ],
  maxCents: 90_000,
  heldCents: 37_800,
  wantCents: 0,
  rentCents: 10_000,
  beforeCents: 60_000,
  afterCents: 60_000,
};
const openState = stateOf(open, open.afterCents);
const later = selectComingDays(openState, today)[1];
const page = selectComingDraft(openState, later.dayKey, today, {
  lookahead: selectLookahead(openState, today),
})!;
const reader = selectComingDraft(openState, later.dayKey, today)!;
assert.equal(page, reader, 'page, walk, editor and light pay read one draft');
assert.notDeepEqual(
  figures(page.draft.lines),
  figures(aloneOf(openState, later.dayKey).draft.lines),
);
assert.ok(shortOf(page) > 0);
assert.ok(page.fingerprint);
assert.deepEqual(
  figures(toRecordLines(reader.draft, reader.items)),
  figures(page.draft.lines),
  'saved lines',
);

const edited = [openDayOf(later.dayKey, { [ITEM]: envelopeOf(open, 4_000) })];
const preview = selectComingDraft(openState, later.dayKey, today, {
  openDays: edited as unknown as RootState['runway']['days'],
})!;
const stored = selectComingDraft(
  withDays(openState, edited),
  later.dayKey,
  today,
)!;
assert.deepEqual(figures(preview.draft.lines), figures(stored.draft.lines));
assert.notDeepEqual(figures(preview.draft.lines), figures(page.draft.lines));

const ticked = withDays(openState, [
  openDayOf(later.dayKey, {}, [page.draft.lines[0].lineId]),
]);
assert.deepEqual(
  selectComingDraft(ticked, later.dayKey, today)!.draft.lines,
  aloneOf(ticked, later.dayKey).draft.lines,
  'a half-ticked pay is unchanged',
);

const PLANS = 400;
Array.from({ length: PLANS }, (_, seed) => {
  const state = stateOf(madeUp(seed), madeUp(seed).afterCents);
  const [first] = selectComingDays(state, today);
  assert.deepEqual(
    selectComingDraft(state, first.dayKey, today)!.draft.lines,
    aloneOf(state, first.dayKey).draft.lines,
    `plan ${seed}: the nearest pay is unchanged`,
  );
});
Array.from({ length: PLANS }, (_, seed) =>
  checkPlan(`plan ${seed}`, madeUp(seed)),
);

mock.timers.reset();
Object.entries(counts).forEach(([kind, count]) => assert.ok(count > 0, kind));
console.log(`Coming drafts: ${PLANS} plans agree`, counts);
