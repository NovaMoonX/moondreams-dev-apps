import { store, type RootState } from '@/store';
import {
  getHeldFor,
  getMarkCardId,
  toHandMark,
  toMarkPayload,
  toMatchNext,
  toPaidPayload,
  toWrittenMark,
} from '@apps/runway/engine/autoPayWrite';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import { countMarks, getUndoMoveId } from '@apps/runway/engine/progress';
import {
  selectBillCover,
  selectFreeToSpend,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { stateWithMoves } from '@apps/runway/store/selectors/lateBillSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, DateOnly, OpenPurchase } from '@apps/runway/types';
import { getPaidEffect } from '@apps/runway/utils/billFill';

type PaidMarks = Parameters<typeof getPaidEffect>[0]['marks'];
type PaidSide = Parameters<typeof getPaidEffect>[0]['before'];

const toSide = (state: RootState, today: DateOnly): PaidSide => ({
  payments: selectBillPayments(state, today),
  freeCents: selectFreeToSpend(state),
  cover: selectBillCover(state),
});

/** A payment marked paid by hand today, from the store as it stands. */
export const readHandMark = (
  billId: string,
  payment: BillPayment,
  amountCents: Cents,
  moves: Parameters<typeof countMarks>[0] = store.getState().runway.moves,
) => {
  const state = store.getState();
  return toHandMark({
    level: selectLevel(state),
    versions: state.runway.versions,
    moves,
    billId,
    payment,
    amountCents,
    today: todayAsUtcDate(),
  });
};

/** What marking these payments paid today would do to the store's figures; `before` is them as a screen already holds them. */
export const readPaidEffect = (marks: PaidMarks, before?: PaidSide) => {
  const state = store.getState();
  const today = todayAsUtcDate();
  const next = stateWithMoves(
    state,
    marks.map(({ billId, payment, amountCents }) => ({
      id: `paid_preview_${billId}_${payment.dueOn}`,
      kind: 'billPaid' as const,
      date: payment.dueOn,
      refId: billId,
      reversesMoveId: null,
      createdAt: today,
      payload: toMarkPayload({
        ...readHandMark(billId, payment, amountCents),
        auto: null,
      }),
    })),
  );
  return getPaidEffect({
    marks,
    before: before ?? toSide(state, today),
    after: toSide(next, today),
  });
};

/** What matching a charge to a payment writes it with, from the store as it stands. */
export const readMatchInput = (
  purchase: OpenPurchase,
  billId: string,
  dueOn: DateOnly,
) => {
  const state = store.getState();
  const payment =
    selectBillPayments(state, todayAsUtcDate())[billId]?.find(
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

/** What picking this charge for a payment would do to the store's figures: its mark written, the charge no longer spending. */
export const readMatchEffect = (
  purchase: OpenPurchase,
  billId: string,
  dueOn: DateOnly,
) => {
  const { found, payment, cardId } = readMatchInput(purchase, billId, dueOn);
  if (found === null) return null;
  const state = store.getState();
  const today = todayAsUtcDate();
  const replace = payment.paid;
  const moveId = `paid_preview_${billId}_${dueOn}`;
  const move = {
    kind: 'billPaid' as const,
    date: dueOn,
    refId: billId,
    createdAt: today,
  };
  const withMarks = stateWithMoves(state, [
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
  ]);
  const matched: OpenPurchase = {
    ...purchase,
    needsHome: false,
    lines: [],
    ruleId: null,
    assignedBy: 'person',
    billRef: { billId, dueOn, moveId },
  };
  const next: RootState = {
    ...withMarks,
    runway: {
      ...withMarks.runway,
      purchases: withMarks.runway.purchases.map((entry) =>
        entry.id === purchase.id ? matched : entry,
      ),
      needsHome: withMarks.runway.needsHome.filter(
        (entry) => entry.id !== purchase.id,
      ),
    },
  };
  return getPaidEffect({
    marks: [{ billId, payment: found, amountCents: purchase.amountCents }],
    before: toSide(state, today),
    after: toSide(next, today),
  });
};
