// A light pay's sheet against what confirming it saves, over random plans.
import assert from 'node:assert/strict';
import { mock } from 'node:test';

import { toFiguresInput } from '../../src/apps/runway/engine/figures.ts';
import {
  buildRecords,
  toRecordLines,
} from '../../src/apps/runway/engine/confirm.ts';
import { getCoveredCents } from '../../src/apps/runway/engine/billCover.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import { sumLines } from '../../src/apps/runway/engine/differences.ts';
import {
  selectBalances,
  selectBillCover,
} from '../../src/apps/runway/store/selectors/billCoverSelectors.ts';
import {
  selectComingDays,
  selectDraft,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { previewLightPay } from '../../src/apps/runway/utils/lightPayPreview.ts';
import {
  getRoom,
  takeForPicks,
  type PickPlace,
} from '../../src/apps/runway/utils/setAmounts.ts';
import type { RootState } from '../../src/store/index.ts';
import type {
  OpenMove,
  OpenVersion,
  PlanItemDoc,
} from '../../src/apps/runway/types.ts';

const today = Date.UTC(2026, 11, 1);
const start = today - 10 * DAY_MS;
const never = { onDate: null, afterCount: null };
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });

const item = (
  id: string,
  kind: PlanItemDoc['kind'],
  parentId: string | null = null,
): PlanItemDoc => ({
  id,
  kind,
  parentId,
  createdAt: start,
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
    createdAt: start,
    effectiveFrom: start,
    effectiveUntil: null,
    payload,
  }) as unknown as OpenVersion;

const random = (seed: number) => {
  const next = (state: number) => (state * 48_271) % 2_147_483_647;
  const states = Array.from({ length: 60 }).reduce<number[]>(
    (acc) => [...acc, next(acc[acc.length - 1])],
    [next(seed)],
  );
  return (at: number, below: number) => states[at] % below;
};

const planAt = (index: number) => {
  const pick = random(1_000 + index * 7_919);
  const payCents = 100_000 + pick(0, 12) * 10_000;
  const every = ['weekly', 'everyOtherWeek', 'monthly'][pick(1, 3)];
  const bills = Array.from({ length: 1 + pick(2, 3) }, (_, n) => ({
    id: `bill${n}`,
    cents: (1 + pick(3 + n, 14)) * 5_000,
    due: today + [0, 1, 3, 9, 20, 40][pick(8 + n, 6)] * DAY_MS,
    priority: ['must', 'should', 'want'][pick(12 + n, 3)],
  }));
  const envelopes = Array.from({ length: pick(16, 4) }, (_, n) => ({
    id: `env${n}`,
    cents: (1 + pick(17 + n, 8)) * 5_000,
    priority: ['must', 'should', 'want'][pick(21 + n, 3)],
  }));
  const startCents = pick(25, 40) * 2_500;
  const input = toFiguresInput({
    today,
    zone: null,
    plan: { startDate: start, stance: 'conservative', trackingPeriods: [] },
    items: [
      item('job', 'source'),
      item('line', 'payLine', 'job'),
      ...bills.map((bill) => item(bill.id, 'bill')),
      ...envelopes.map((envelope) => item(envelope.id, 'envelope')),
    ],
    versions: [
      version('job', 'source', { name: 'Job', pairings: [] }),
      version('line', 'payLine', {
        name: 'Pay',
        accountId: null,
        schedule: {
          kind: every,
          anchor: today,
          monthDays: every === 'monthly' ? [1] : [],
        },
        amount: exact(payCents),
        ending: never,
        stanceOverride: null,
        pairings: [],
      }),
      ...bills.map((bill, n) =>
        version(bill.id, 'bill', {
          name: `Bill ${n}`,
          emoji: null,
          priority: bill.priority,
          orderIndex: n + 1,
          amount: exact(bill.cents),
          timing: {
            kind: 'date',
            schedule: {
              kind: 'monthly',
              anchor: bill.due,
              monthDays: [new Date(bill.due).getUTCDate()],
            },
          },
          ending: never,
          fundedBy: { kind: 'suggested' },
          stanceOverride: null,
          groupId: null,
          payOnDay: null,
        }),
      ),
      ...envelopes.map((envelope, n) =>
        version(envelope.id, 'envelope', {
          name: `Envelope ${n}`,
          emoji: null,
          priority: envelope.priority,
          orderIndex: 10 + n,
          funding: {
            amount: { kind: 'fixed', ...exact(envelope.cents) },
            cadence: { kind: 'everyIncomeDay' },
          },
          ending: never,
          groupId: null,
        }),
      ),
    ],
    days: [],
    records: [],
    moves: [
      {
        id: 'start',
        kind: 'start',
        date: start,
        refId: null,
        reversesMoveId: null,
        createdAt: start,
        payload: { amountCents: startCents, holding: 'money' },
      } as unknown as OpenMove,
    ],
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  });
  const state = {
    runway: {
      ...input,
      isLoaded: true,
      isCardsLoaded: true,
      shown: { from: start, closing: null, startDate: start },
      recordsFor: '',
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: today,
      failedRebuild: null,
    },
  } as unknown as RootState;
  return { state, pick, envelopes, payCents };
};

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

const tally = Array.from({ length: 8_000 }, (_, index) => {
  const { state, pick } = planAt(index);
  const [first] = selectComingDays(state, today);
  if (!first || first.on !== today) return null;
  const view = selectDraft(state, first.dayKey, today);
  if (!view) return null;
  const { day, draft } = view;
  const lines = toRecordLines(draft, view.items);
  const arrivedCents = Math.max(
    100,
    draft.moneyCents - (1 + pick(30, 40)) * 2_500,
  );
  const need = Math.max(0, sumLines(lines) - arrivedCents);
  if (need === 0) return null;
  const freeCents = Math.max(0, selectBalances(state).freeToSpendCents);
  const places: PickPlace[] = [
    ...lines
      .filter((line) => line.cents > 0 && !line.repaysFree)
      .map((line) => ({
        id: line.lineId,
        hasCents: line.cents,
        floor: 0,
        suggestedCents: 0,
        isWant: false,
      })),
    {
      id: 'free',
      hasCents: freeCents,
      floor: 0,
      suggestedCents: 0,
      isWant: false,
    },
  ];
  const picked = places
    .filter((place, n) => getRoom(place) > 0 && pick(32 + n, 2) === 0)
    .map((place) => place.id);
  const asked = takeForPicks(places, need, picked);
  const total = (amounts: Readonly<Record<string, number>>) =>
    Object.values(amounts).reduce((sum, cents) => sum + cents, 0);
  if (total(asked) !== need) return null;

  const shared = {
    day,
    draft,
    names: view.items,
    stance: 'conservative' as const,
    fingerprint: view.fingerprint,
    arrivedCents,
    note: null,
  };
  const preview = previewLightPay(state, {
    ...shared,
    dayId: first.dayKey,
    arrivedOn: today,
    freeId: 'free',
    amounts: asked,
  });
  assert.equal(total(preview.amounts), need, `plan ${index}: total`);

  const save = (amounts: Readonly<Record<string, number>>) => {
    const edits = Object.fromEntries(
      lines.flatMap((line) =>
        (amounts[line.lineId] ?? 0) > 0
          ? [[line.lineId, line.cents - amounts[line.lineId]] as const]
          : [],
      ),
    );
    const { confirmed } = buildRecords({ ...shared, edits });
    const next = {
      ...state,
      runway: {
        ...state.runway,
        days: [
          {
            id: first.dayKey,
            payLineId: day.payLineId,
            sourceId: day.sourceId,
            expectedOn: day.on,
            arrivedOn: today,
            confirmedAt: today,
            status: 'confirmed',
            doneLineIds: [],
            handDoneLineIds: [],
            handUndoneLineIds: [],
            moveNotes: {},
            override: {
              pairings: null,
              holdResolutions: {},
              payloads: {},
              billCents: {},
              horizonCents: null,
            },
          },
        ],
        records: [
          {
            id: `${first.dayKey}_confirmed`,
            dayId: first.dayKey,
            kind: 'confirmed',
            createdAt: today,
            payload: confirmed,
          },
        ],
      },
    } as unknown as RootState;
    const before = selectBillCover(state);
    const after = selectBillCover(next);
    // What Free to Spend starts paying into a bill the person was told gives money up.
    const paidBack = draft.lines.reduce((sum, line) => {
      if (!line.bill || (amounts[line.lineId] ?? 0) === 0) return sum;
      const more =
        getCoveredCents(after, line.itemId, line.bill.dueOn) -
        getCoveredCents(before, line.itemId, line.bill.dueOn);
      return sum + Math.max(0, Math.min(amounts[line.lineId], more));
    }, 0);
    return {
      free: selectBalances(next).freeToSpendCents,
      expected: selectBalances(state).freeToSpendCents - (amounts.free ?? 0),
      paidBack,
    };
  };
  const saved = save(preview.amounts);
  assert.equal(saved.free, preview.freeAfterCents, `plan ${index}: figure`);
  assert.equal(
    saved.free,
    saved.expected - preview.also.reduce((sum, entry) => sum + entry.cents, 0),
    `plan ${index}: Free to Spend`,
  );
  assert.equal(saved.paidBack, 0, `plan ${index}: a bill paid back`);
  const unsettled = save(asked);
  return {
    isMoved: preview.moved.length > 0,
    wasWrong: unsettled.free !== unsettled.expected,
  };
}).filter((entry) => entry !== null);

assert.ok(tally.length > 1_000, `only ${tally.length} light pays`);
assert.ok(tally.some((entry) => entry.isMoved));
mock.timers.reset();
console.log(
  `light pay preview: ${tally.length} light pays match what saving gives (${tally.filter((entry) => entry.wasWrong).length} would not have)`,
);
