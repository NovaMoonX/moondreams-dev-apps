import type { RootState } from '@/store';
import {
  getHeldFor,
  getMarkCardId,
  toHandMark,
  toMarkPayload,
  toMatchNext,
  toPaidPayload,
  toReplacement,
  toWrittenMark,
} from '@apps/runway/engine/autoPayWrite';
import type { BillPayment } from '@apps/runway/engine/demands';
import { countMarks, getUndoMoveId } from '@apps/runway/engine/progress';
import {
  selectBillCover,
  selectSpokenFree,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { stateWithMoves } from '@apps/runway/store/selectors/lateBillSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type {
  Cents,
  DateOnly,
  OpenMove,
  OpenPurchase,
} from '@apps/runway/types';
import { getPaidEffect } from '@apps/runway/utils/billFill';

type PaidMarks = Parameters<typeof getPaidEffect>[0]['marks'];
type PaidSide = Parameters<typeof getPaidEffect>[0]['before'];

const toSide = (state: RootState, today: DateOnly): PaidSide => ({
  payments: selectBillPayments(state, today),
  freeCents: selectSpokenFree(state),
  cover: selectBillCover(state),
});

/** A payment marked paid by hand today, as the state given would write it. */
export const readHandMark = (
  state: RootState,
  today: DateOnly,
  billId: string,
  payment: BillPayment,
  amountCents: Cents,
  moves: Parameters<typeof countMarks>[0] = state.runway.moves,
) =>
  toHandMark({
    level: selectLevel(state),
    versions: state.runway.versions,
    moves,
    billId,
    payment,
    amountCents,
    today,
  });

/** The moves marking these payments paid by hand today would write. */
export const toHandMoves = (
  state: RootState,
  today: DateOnly,
  marks: PaidMarks,
) =>
  marks.map(({ billId, payment, amountCents }) => ({
    id: `paid_preview_${billId}_${payment.dueOn}`,
    kind: 'billPaid' as const,
    date: payment.dueOn,
    refId: billId,
    reversesMoveId: null,
    createdAt: today,
    payload: toMarkPayload({
      ...readHandMark(state, today, billId, payment, amountCents),
      auto: null,
    }),
  }));

/** What marking these payments paid today would do to the store's figures; `before` is them as a screen already holds them. */
export const readPaidEffect = (
  state: RootState,
  today: DateOnly,
  marks: PaidMarks,
  before?: PaidSide,
) => {
  const next = stateWithMoves(state, toHandMoves(state, today, marks));
  return getPaidEffect({
    marks,
    before: before ?? toSide(state, today),
    after: toSide(next, today),
  });
};

/** What matching a charge to a payment writes it with, as the state given has it. */
export const readMatchInput = (
  state: RootState,
  today: DateOnly,
  purchase: OpenPurchase,
  billId: string,
  dueOn: DateOnly,
) => {
  const payment =
    selectBillPayments(state, today)[billId]?.find(
      (entry) => entry.dueOn === dueOn,
    ) ?? null;
  return {
    found: payment,
    payment: {
      dueOn,
      paid: payment?.paid ? toWrittenMark(billId, payment.paid) : null,
      marks: countMarks(state.runway.moves, billId, dueOn),
      fundedCents: payment ? getHeldFor(payment, purchase.amountCents) : 0,
    },
    cardId: getMarkCardId(
      selectLevel(state),
      state.runway.versions,
      billId,
      dueOn,
    ),
  };
};

/** The moves picking this charge for a payment would write, and the charge as it would read after; null with no such payment. */
export const toMatchMoves = (
  state: RootState,
  today: DateOnly,
  purchase: OpenPurchase,
  billId: string,
  dueOn: DateOnly,
) => {
  const { found, payment, cardId } = readMatchInput(
    state,
    today,
    purchase,
    billId,
    dueOn,
  );
  if (found === null) return null;
  const replace = payment.paid;
  const moveId = `paid_preview_${billId}_${dueOn}`;
  const move = {
    kind: 'billPaid' as const,
    date: dueOn,
    refId: billId,
    createdAt: today,
  };
  const moves = [
    ...(replace
      ? [
          {
            ...move,
            id: getUndoMoveId(replace.moveId),
            reversesMoveId: replace.moveId,
            payload: toPaidPayload(replace),
          },
        ]
      : []),
    {
      ...move,
      id: moveId,
      reversesMoveId: null,
      payload: toPaidPayload({
        ...toMatchNext({
          purchase,
          billId,
          dueOn,
          replace,
          fundedCents: payment.fundedCents,
          cardId,
        }),
        moveId,
      }),
    },
  ];
  const matched: OpenPurchase = {
    ...purchase,
    needsHome: false,
    lines: [],
    ruleId: null,
    assignedBy: 'person',
    billRef: { billId, dueOn, moveId },
  };
  return { found, moves, matched };
};

/** What picking this charge for a payment would do to the store's figures: its mark written, the charge no longer spending. */
export const readMatchEffect = (
  state: RootState,
  today: DateOnly,
  purchase: OpenPurchase,
  billId: string,
  dueOn: DateOnly,
) => {
  const match = toMatchMoves(state, today, purchase, billId, dueOn);
  if (match === null) return null;
  const withMarks = stateWithMoves(state, match.moves);
  const next = {
    ...withMarks,
    runway: {
      ...withMarks.runway,
      purchases: withMarks.runway.purchases.map((entry) =>
        entry.id === purchase.id ? match.matched : entry,
      ),
      needsHome: withMarks.runway.needsHome.filter(
        (entry) => entry.id !== purchase.id,
      ),
    },
  };
  return getPaidEffect({
    marks: [
      { billId, payment: match.found, amountCents: purchase.amountCents },
    ],
    before: toSide(state, today),
    after: toSide(next, today),
  });
};

/** What a mark that only draws on Free to Spend does to it, from the moves writing it would add. */
const toFreeEffect = (
  state: RootState,
  moves: Parameters<typeof stateWithMoves>[1],
  fromFreeCents: Cents,
): ReturnType<typeof getPaidEffect> => {
  const before = selectSpokenFree(state);
  const after = selectSpokenFree(stateWithMoves(state, moves));
  const isSpoken = before !== null && after !== null;
  return {
    fromFreeCents: isSpoken ? fromFreeCents : 0,
    freeChangeCents: isSpoken ? after - before : 0,
    freeAfterCents: isSpoken ? after : 0,
    uses: [],
    unheld: [],
  };
};

export const readCostEffect = (
  state: RootState,
  today: DateOnly,
  itemId: string,
  payload: Extract<OpenMove, { kind: 'costPaid' }>['payload'],
) =>
  toFreeEffect(
    state,
    [
      {
        id: `paid_preview_${payload.costId}_${payload.dueOn}`,
        kind: 'costPaid',
        date: payload.dueOn,
        refId: itemId,
        reversesMoveId: null,
        createdAt: today,
        payload,
      },
    ],
    payload.fromFreeCents,
  );

/** What saying a paid bill came to `amountCents` would do to Free to Spend; only the part beyond what it was marked with draws more. */
export const readCorrectionEffect = (
  state: RootState,
  today: DateOnly,
  billId: string,
  payment: BillPayment,
  amountCents: Cents,
) => {
  if (payment.paid === null) return toFreeEffect(state, [], 0);
  const old = toWrittenMark(billId, payment.paid);
  const next = toReplacement(old, amountCents, {
    isEstimate: false,
    purchaseId: null,
  });
  const move = {
    kind: 'billPaid' as const,
    date: payment.dueOn,
    refId: billId,
    createdAt: today,
  };
  return toFreeEffect(
    state,
    [
      {
        ...move,
        id: getUndoMoveId(old.moveId),
        reversesMoveId: old.moveId,
        payload: toPaidPayload(old),
      },
      {
        ...move,
        id: `paid_preview_${billId}_${payment.dueOn}`,
        reversesMoveId: null,
        payload: toPaidPayload({
          ...next,
          moveId: `paid_preview_${billId}_${payment.dueOn}`,
        }),
      },
    ],
    Math.max(0, next.fromFreeCents - old.fromFreeCents),
  );
};
