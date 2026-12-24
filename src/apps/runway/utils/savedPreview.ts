import type { RootState } from '@/store';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { LIGHT_PAY_WORDS, MOVE_WORDS } from '@apps/runway/constants';
import {
  buildRecords,
  type BuildRecordsInput,
} from '@apps/runway/engine/confirm';
import {
  getCorrectionId,
  type EffectiveSplit,
} from '@apps/runway/engine/correct';
import { DAY_MS, payLineIdOfDayKey } from '@apps/runway/engine/dates';
import { getCoveredCents } from '@apps/runway/engine/billCover';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectBillFillFacts } from '@apps/runway/store/selectors/billFillSelectors';
import { stateWithMoves } from '@apps/runway/store/selectors/lateBillSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBills,
  selectLinkedDeposit,
  selectListedDays,
  selectPendingHolds,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getPaymentShortCents,
  getPaymentStanding,
} from '@apps/runway/utils/billFill';
import type {
  Cents,
  CorrectionSealed,
  DateOnly,
  OpenDay,
  OpenMove,
  OpenRecord,
} from '@apps/runway/types';

export interface SavedDay {
  dayId: string;
  day: { on: DateOnly; payLineId: string; sourceId: string | null };
  arrivedOn: DateOnly;
}

export interface SavedPreview {
  freeAfterCents: Cents;
  held: { billId: string; name: string; cents: Cents }[];
}

/** Keeps the last answer while the ledger is the same object and the inputs read the same, so a redraw doesn't simulate the save again. */
export const createLedgerMemo = <T>() => {
  const last = new WeakMap<object, { key: string; value: T }>();
  return (ledger: object, inputs: unknown, make: () => T): T => {
    const key = JSON.stringify(inputs);
    const found = last.get(ledger);
    if (found?.key === key) return found.value;
    const value = make();
    last.set(ledger, { key, value });
    return value;
  };
};

const withRecord = (state: RootState, record: OpenRecord): RootState => ({
  ...state,
  runway: { ...state.runway, records: [...state.runway.records, record] },
});

/** The store as it will read once the pay is confirmed; nothing is written. */
export const stateWithConfirmed = (
  state: RootState,
  input: BuildRecordsInput & SavedDay,
): RootState => {
  const { confirmed } = buildRecords(input);
  const existing = state.runway.days.find((day) => day.id === input.dayId);
  const day: OpenDay = {
    override: {
      pairings: null,
      holdResolutions: {},
      payloads: {},
      billCents: {},
      horizonCents: null,
    },
    moveNotes: {},
    handDoneLineIds: [],
    handUndoneLineIds: [],
    doneLineIds: [],
    ...existing,
    id: input.dayId,
    payLineId: input.day.payLineId,
    sourceId: input.day.sourceId,
    expectedOn: input.day.on,
    arrivedOn: input.arrivedOn,
    confirmedAt: Number.MAX_SAFE_INTEGER,
    status: 'confirmed',
  };
  return withRecord(
    {
      ...state,
      runway: {
        ...state.runway,
        days: [
          ...state.runway.days.filter((entry) => entry.id !== day.id),
          day,
        ],
      },
    },
    {
      id: `${input.dayId}_confirmed`,
      dayId: input.dayId,
      kind: 'confirmed',
      createdAt: Number.MAX_SAFE_INTEGER,
      payload: confirmed,
    } as OpenRecord,
  );
};

export const getNewlyHeld = (before: RootState, after: RootState) => {
  const cover = selectBillCover(before);
  return selectBillCover(after).payments.flatMap((payment) => {
    const cents =
      payment.coveredCents -
      getCoveredCents(cover, payment.billId, payment.dueOn);
    return cents > 0
      ? [{ billId: payment.billId, name: payment.name, cents }]
      : [];
  });
};

const readSaved = (before: RootState, after: RootState): SavedPreview => ({
  held: getNewlyHeld(before, after),
  freeAfterCents: selectBalances(after).freeToSpendCents,
});

/** The sentences for what Free to Spend holds: one for bills given less here, one for the rest. */
export const describeHeld = (
  held: SavedPreview['held'],
  givenLess: ReadonlySet<string>,
  isHidden: boolean,
): string[] =>
  (
    [
      [held.filter((entry) => givenLess.has(entry.billId)), 'freeGives'],
      [held.filter((entry) => !givenLess.has(entry.billId)), 'freeAlso'],
    ] as const
  ).flatMap(([entries, words]) =>
    entries.length === 0
      ? []
      : [
          LIGHT_PAY_WORDS[words](
            entries.map((entry) => entry.name),
            isHidden
              ? null
              : formatCentsShort(
                  entries.reduce((sum, entry) => sum + entry.cents, 0),
                ),
          ),
        ],
  );

export const previewConfirm = (
  state: RootState,
  input: BuildRecordsInput & SavedDay,
) => readSaved(state, stateWithConfirmed(state, input));

// Two measures, since a payment can read short of its pace while Free to Spend still has it covered.
const readBillShorts = (state: RootState, today: DateOnly) => {
  const facts = selectBillFillFacts(state, today, null);
  return selectBills(state, today).map(({ item, version }) => {
    const unpaid = (facts.payments[item.id] ?? []).filter(
      (payment) => payment.paid === null,
    );
    return {
      billId: item.id,
      name: version.payload.name,
      payments: unpaid.map((payment) => ({
        dueOn: payment.dueOn,
        pace: getPaymentShortCents(item.id, payment, facts),
        uncovered:
          getPaymentStanding(item.id, payment, facts).cover?.shortCents ?? 0,
      })),
    };
  });
};

export interface CoverPreview {
  /** The most of the day's gap Free to Spend can give; below zero or zero when it has none. */
  roomCents: Cents;
  freeAfterCents: Cents;
}

// The cover itself, since a day only simulated here has no records read for the fill facts to run on.
const readUncovered = (state: RootState) =>
  selectBillCover(state).payments.map(({ billId, dueOn, shortCents }) => ({
    key: `${billId}_${dueOn}`,
    cents: shortCents,
  }));

// Read from the day saved with its lines whole, never from today's figure: at Link the bank decides what moves.
const readCover = (
  before: RootState,
  after: RootState,
  gapCents: Cents,
): CoverPreview => {
  const { isStarted, hasMoney, freeToSpendCents } = selectBalances(after);
  const was = new Map(
    readUncovered(before).map(({ key, cents }) => [key, cents]),
  );
  const newlyUncovered = readUncovered(after).reduce(
    (sum, { key, cents }) => sum + Math.max(0, cents - (was.get(key) ?? 0)),
    0,
  );
  return {
    roomCents:
      isStarted && hasMoney ? gapCents + freeToSpendCents - newlyUncovered : 0,
    freeAfterCents: freeToSpendCents,
  };
};

const stateWithCorrection = (
  state: RootState,
  base: EffectiveSplit,
  payload: CorrectionSealed,
) =>
  withRecord(state, {
    id: getCorrectionId(base.recordId),
    dayId: base.dayId,
    kind: 'correction',
    createdAt: Number.MAX_SAFE_INTEGER,
    supersedesId: base.recordId,
    payload,
  } as OpenRecord);

export const previewCorrection = (
  state: RootState,
  base: EffectiveSplit,
  payload: CorrectionSealed,
) => readSaved(state, stateWithCorrection(state, base, payload));

export const previewConfirmCover = (
  state: RootState,
  input: BuildRecordsInput & SavedDay,
  gapCents: Cents,
) => readCover(state, stateWithConfirmed(state, input), gapCents);

export const previewCorrectionCover = (
  state: RootState,
  base: EffectiveSplit,
  payload: CorrectionSealed,
  gapCents: Cents,
) => readCover(state, stateWithCorrection(state, base, payload), gapCents);

// Any money in that is near the day and large enough to be some of this pay leaves it untold, however it was sorted.
const PAY_REACH_MS = 14 * DAY_MS;
const PAY_PART = 0.1;

// A deposit tied to a day that is gone, or to another unconfirmed day of this pay line, may be this pay after its day moved.
const getStrandedCheck = (state: RootState, pay: PayAsked) => {
  const listed = selectListedDays(state, pay.today);
  const known = new Set([
    ...[...listed.open, ...listed.confirmed].map((day) => day.dayKey),
    ...state.runway.days.map((day) => day.id),
  ]);
  const confirmed = new Set(
    state.runway.days
      .filter((day) => day.status === 'confirmed')
      .map((day) => day.id),
  );
  return (dayKey: string) =>
    !confirmed.has(dayKey) &&
    (!known.has(dayKey) ||
      payLineIdOfDayKey(dayKey) === payLineIdOfDayKey(pay.dayKey));
};

const isPayMaybeIn = (state: RootState, pay: PayAsked) => {
  if (selectLinkedDeposit(state, pay.dayKey) !== null) return true;
  const from = Math.min(pay.dayOn ?? pay.today, pay.today) - PAY_REACH_MS;
  const isStranded = getStrandedCheck(state, pay);
  const held = selectPendingHolds(state);
  return state.runway.purchases.some(
    (purchase) =>
      purchase.source === 'link' &&
      purchase.accountId !== null &&
      !isOwnMoveKind(purchase) &&
      !held.has(purchase.id) &&
      (purchase.incomeDayId === null || isStranded(purchase.incomeDayId)) &&
      purchase.pairedWithId === null &&
      -purchase.amountCents >= Math.max(1, pay.arrivedCents * PAY_PART) &&
      purchase.date >= from,
  );
};

interface PayAsked {
  dayKey: string;
  dayOn: DateOnly | null;
  /** What the person says came in. */
  arrivedCents: Cents;
  today: DateOnly;
}

/** Whether this day's pay is surely missing from what Free to Spend reads; only ever at Link, where it follows the bank. */
export const selectIsPayAway = (state: RootState, pay: PayAsked) =>
  selectLevel(state) === 'link' && !isPayMaybeIn(state, pay);

/** Whether a Free to Spend that drops further than the cover takes needs the reason that the pay is not in the bank. */
export const isPayAwayDrop = (
  isPayAway: boolean,
  beforeCents: Cents,
  afterCents: Cents,
  coverCents: Cents,
) => isPayAway && beforeCents - afterCents > coverCents;

/** What a saved pay takes off Free to Spend beyond what the sheet's rows account for; only at Link, and never beside the not-in-bank reason. */
export const getPayPlanCents = (
  isLink: boolean,
  isPayAway: boolean,
  beforeCents: Cents,
  afterCents: Cents,
  rowsCents: Cents,
) =>
  isLink && !isPayAway
    ? Math.max(
        0,
        Math.max(0, beforeCents) - Math.max(0, afterCents) - rowsCents,
      )
    : 0;

export interface FreeMovePreview {
  /** Both as Home says Free to Spend, what it holds for bills taken off. */
  freeBeforeCents: Cents;
  freeAfterCents: Cents;
  short: { billId: string; name: string; cents: Cents; isMore: boolean }[];
}

const readFreeMoveMemo = createLedgerMemo<FreeMovePreview>();

const workOutFreeMove = (
  state: RootState,
  moves: readonly OpenMove[],
  today: DateOnly,
): FreeMovePreview => {
  const after = stateWithMoves(state, moves);
  const was = new Map(
    readBillShorts(state, today).map((bill) => [bill.billId, bill]),
  );
  return {
    freeBeforeCents: selectBalances(state).freeToSpendCents,
    freeAfterCents: selectBalances(after).freeToSpendCents,
    short: readBillShorts(after, today).flatMap((bill) => {
      const before = was.get(bill.billId)?.payments ?? [];
      // Payment by payment: one getting better never hides another getting worse.
      const rises = bill.payments.map((payment) => {
        const earlier = before.find((entry) => entry.dueOn === payment.dueOn);
        return Math.max(
          0,
          payment.pace - (earlier?.pace ?? 0),
          payment.uncovered - (earlier?.uncovered ?? 0),
        );
      });
      const cents = rises.reduce((sum, rise) => sum + rise, 0);
      const isMore = before.some((entry) => entry.uncovered > 0);
      return cents > 0
        ? [{ billId: bill.billId, name: bill.name, cents, isMore }]
        : [];
    }),
  };
};

/** What moving money does to Free to Spend and to the bills, before it is saved. */
export const previewFreeMove = (
  state: RootState,
  moves: readonly OpenMove[],
  today: DateOnly,
): FreeMovePreview =>
  readFreeMoveMemo(state.runway, [moves, today], () =>
    workOutFreeMove(state, moves, today),
  );

export const describeShort = (
  short: FreeMovePreview['short'],
  isHidden: boolean,
): string | null =>
  short.length === 0
    ? null
    : MOVE_WORDS.leavesShort(
        short.map(({ name, cents, isMore }) =>
          MOVE_WORDS.shortBill(
            name,
            isHidden ? null : formatCents(cents),
            isMore,
          ),
        ),
      );
