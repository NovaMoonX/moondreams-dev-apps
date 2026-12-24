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
  previewConfirm,
  previewCorrection,
} from '../../src/apps/runway/utils/savedPreview.ts';
import {
  buildCorrection,
  getEffectiveSplit,
} from '../../src/apps/runway/engine/correct.ts';
import {
  getGiveBack,
  readLacks,
} from '../../src/apps/runway/utils/giveBack.ts';
import { selectProposedRecord } from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { selectPlanWithoutPay } from '../../src/apps/runway/store/selectors/billCoverSelectors.ts';
import { getMissedPay } from '../../src/apps/runway/utils/missedPay.ts';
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

mock.timers.enable({ apis: ['Date'], now: today + DAY_MS / 2 });

const BLANK_DAY = {
  confirmedAt: today,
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
};

// What the confirm sheet and the correction's review show, against a state saved by hand.
const sheets = Array.from({ length: 3_000 }, (_, index) => {
  const { state, pick } = planAt(index);
  const [first] = selectComingDays(state, today);
  if (!first || first.on !== today) return null;
  const view = selectDraft(state, first.dayKey, today);
  if (!view) return null;
  const { day, draft } = view;
  const lines = toRecordLines(draft, view.items);
  const arrivedCents = Math.max(
    100,
    draft.moneyCents + (pick(40, 30) - 20) * 2_500,
  );
  const lowered = Object.fromEntries(
    lines
      .filter((line, n) => line.cents > 0 && pick(41 + n, 3) === 0)
      .map((line) => [line.lineId, Math.floor(line.cents / 2)]),
  );
  const input = {
    dayId: first.dayKey,
    day,
    draft,
    names: view.items,
    stance: 'conservative' as const,
    fingerprint: view.fingerprint,
    arrivedOn: today,
    arrivedCents,
    note: null,
    edits: lowered,
  };
  const { proposed, confirmed } = buildRecords(input);
  const savedDay = {
    ...BLANK_DAY,
    id: first.dayKey,
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
    arrivedOn: today,
    status: 'confirmed',
  };
  const record = (
    id: string,
    kind: string,
    payload: unknown,
    supersedesId: string | null,
  ) => ({
    id,
    dayId: first.dayKey,
    kind,
    createdAt: today,
    payload,
    supersedesId,
  });
  const proposedRecord = record('p', 'proposed', proposed, null);
  const withRecords = (records: unknown[]) =>
    ({
      ...state,
      runway: { ...state.runway, days: [savedDay], records },
    }) as unknown as RootState;
  const after = withRecords([
    proposedRecord,
    record(`${first.dayKey}_confirmed`, 'confirmed', confirmed, null),
  ]);
  assert.equal(
    previewConfirm(state, input).freeAfterCents,
    selectBalances(after).freeToSpendCents,
    `plan ${index}: confirm sheet`,
  );

  const base = getEffectiveSplit(
    after.runway.records.filter((entry) => entry.kind !== 'proposed'),
  )!;
  const correctedTo = Math.max(
    100,
    base.arrivedCents + (pick(50, 30) - 8) * 2_500,
  );
  const stored = selectProposedRecord(after, first.dayKey)!;
  const back = getGiveBack({
    base,
    proposed: stored,
    arrivedCents: correctedTo,
    edits: {},
    items: after.runway.items,
    moves: after.runway.moves,
    today,
    lacks: readLacks(
      after,
      today,
      { dayId: first.dayKey, on: day.on },
      base.lines,
    ),
  });
  const payload = buildCorrection({
    base,
    arrivedCents: correctedTo,
    edits: back,
    note: null,
  });
  if (payload.lines.some((line) => line.cents < 0)) return null;
  const corrected = withRecords([
    ...after.runway.records,
    record('c', 'correction', payload, base.recordId),
  ]);
  assert.equal(
    previewCorrection(after, base, payload).freeAfterCents,
    selectBalances(corrected).freeToSpendCents,
    `plan ${index}: correction review`,
  );
  const next = getEffectiveSplit(
    corrected.runway.records.filter((entry) => entry.kind !== 'proposed'),
  )!;
  Object.entries(back).forEach(([lineId, cents]) =>
    assert.equal(
      next.lines.find((line) => line.lineId === lineId)?.cents,
      cents,
      `plan ${index}: given back`,
    ),
  );
  return { isGivingBack: Object.keys(back).length > 0 };
}).filter((entry) => entry !== null);

assert.ok(sheets.length > 1_000, `only ${sheets.length} pays`);
assert.ok(sheets.some((entry) => entry.isGivingBack));

// The missed-pay page: what it says each bill lacks and what Free to Spend holds, against saving it.
const transfer = (
  id: string,
  fromId: string | null,
  toId: string,
  cents: number,
  date: number,
) =>
  ({
    id,
    kind: 'transfer',
    date,
    refId: null,
    reversesMoveId: null,
    createdAt: date,
    payload: {
      fromId,
      toId,
      cents,
      note: null,
      isOutside: false,
      route: null,
    },
  }) as unknown as OpenMove;

const missed = Array.from({ length: 3_000 }, (_, index) => {
  const { state: bare, envelopes } = planAt(index);
  const set = Math.max(0, selectBalances(bare).freeToSpendCents);
  const holder = envelopes[0]?.id;
  const state = {
    ...bare,
    runway: {
      ...bare.runway,
      moves: [
        ...bare.runway.moves,
        ...(holder && set > 0
          ? [transfer('set', null, holder, set, today - DAY_MS)]
          : []),
      ],
    },
  } as unknown as RootState;
  const [first] = selectComingDays(state, today);
  if (!first) return null;
  const plan = selectPlanWithoutPay(state, first.dayKey);
  const facts = { isReady: true, sinceByBill: {} };
  const read = (of: typeof plan) =>
    getMissedPay(
      first,
      of.comingDays,
      of.payments,
      of.cover,
      today,
      of.freeCents,
      facts,
    ).bills;
  const save = (moves: OpenMove[]) =>
    ({
      ...state,
      runway: {
        ...state.runway,
        moves: [...state.runway.moves, ...moves],
        days: [
          {
            ...BLANK_DAY,
            id: first.dayKey,
            payLineId: first.payLineId,
            sourceId: first.sourceId,
            expectedOn: first.on,
            arrivedOn: null,
            status: 'notArrived',
          },
        ],
      },
    }) as unknown as RootState;
  assert.equal(
    selectBalances(save([])).freeToSpendCents,
    plan.freeCents,
    `plan ${index}: missed pay, Free to Spend`,
  );
  const short = read(plan).filter(
    (bill) => bill.shortCents > 0 && bill.isReachable,
  )[0];
  const given = Math.min(
    short?.shortCents ?? 0,
    holder ? (selectBalances(state).assignedByItem[holder] ?? 0) : 0,
  );
  if (!short || given <= 0 || !holder) return { isMoved: false };
  const saved = save([transfer('cover', holder, short.id, given, today)]);
  const now = selectPlanWithoutPay(saved, first.dayKey);
  const left = read(now).find(
    (bill) => bill.id === short.id && bill.dueOn === short.dueOn,
  );
  assert.equal(
    left?.shortCents,
    short.shortCents - given,
    `plan ${index}: missed pay, still short`,
  );
  assert.equal(
    selectBalances(saved).freeToSpendCents,
    now.freeCents,
    `plan ${index}: missed pay, Free to Spend after`,
  );
  return { isMoved: true };
}).filter((entry) => entry !== null);

assert.ok(missed.some((entry) => entry.isMoved));
mock.timers.reset();
console.log(
  `saved previews: ${sheets.length} confirms and corrections and ${missed.length} missed pays (${missed.filter((entry) => entry.isMoved).length} covering a bill) match what saving gives`,
);
