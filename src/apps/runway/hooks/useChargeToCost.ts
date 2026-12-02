import { createElement, useMemo, useState } from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import type { RootState } from '@/store';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import { generateUuid } from '@/utils/idUtils';
import {
  CHECKLIST_R3_WORDS,
  MAX_HORIZON_COSTS,
  NEEDS_HOME_WORDS,
  PURCHASE_COST_WORDS,
} from '@apps/runway/constants';
import CostPartChoiceSheet from '@apps/runway/components/CostPartChoiceSheet';
import { getNextVersionId } from '@apps/runway/engine/horizon';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { rankCostChargeCandidates } from '@apps/runway/engine/autoPay';
import { findAccountPairs } from '@apps/runway/engine/matching';
import { countCostMarks } from '@apps/runway/engine/progress';
import { getFinishedHorizon } from '@apps/runway/hooks/useCostPaid';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  assignChargeToCost,
  unassignChargeFromCost,
  type ChargeOnCost,
  type NewCostVersion,
} from '@apps/runway/store/actions/purchaseActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectEmailTwins } from '@apps/runway/store/selectors/emailSelectors';
import {
  selectCostPayments,
  selectHorizonItems,
  selectIsLinkHistory,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { CostPayment } from '@apps/runway/engine/horizon';
import type {
  Cents,
  DateOnly,
  HorizonCost,
  OpenPurchase,
} from '@apps/runway/types';

export interface CostTarget {
  itemId: string;
  costId: string;
  dueOn: DateOnly;
}

/** Each of an item's costs' next payment not yet marked paid (a repeating cost offers only its earliest), paid inside the plan, with the cost's name; a one-time cost already paid is offered too, to add another charge to. `soFarCents` is what its charges came to so far. */
export function useUnpaidCostPayments(itemId: string) {
  const today = todayAsUtcDate();
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const payments = useAppSelector((state) => selectCostPayments(state, today))[
    itemId
  ];
  return useMemo(() => {
    const costs =
      horizons.find(({ item }) => item.id === itemId)?.version.payload.costs ??
      [];
    const all = payments ?? [];
    const soFarOf = (costId: string, dueOn: DateOnly) =>
      all
        .filter(
          (payment) =>
            payment.costId === costId &&
            payment.dueOn === dueOn &&
            payment.paid !== null,
        )
        .reduce((sum, payment) => sum + payment.totalCents, 0);
    const unpaid = [...all]
      .sort((a, b) => a.dueOn - b.dueOn)
      .flatMap((payment) => {
        const cost = costs.find(({ id }) => id === payment.costId);
        if (!cost || cost.isOutside || payment.paid?.isPart) return [];
        const isSettled = payment.paid !== null;
        if (isSettled && cost.schedule.kind !== 'once') return [];
        return [
          {
            ...payment,
            costName: cost.name,
            isSettled,
            soFarCents: soFarOf(payment.costId, payment.dueOn) as Cents,
          },
        ];
      })
      .sort((a, b) => Number(a.isSettled) - Number(b.isSettled));
    return unpaid.filter(
      (payment, index) =>
        unpaid.findIndex(({ costId }) => costId === payment.costId) === index,
    );
  }, [horizons, payments, itemId]);
}

/** The charges a person can pick as one cost payment's, closest first, with the payment's amount; empty until the payment is found. */
export function useCostChargeCandidates(target: CostTarget) {
  const today = todayAsUtcDate();
  const payment = useAppSelector((state) => selectCostPayments(state, today))[
    target.itemId
  ]?.find(
    ({ costId, dueOn, paid }) =>
      costId === target.costId && dueOn === target.dueOn && !paid?.isPart,
  );
  const purchases = useAppSelector((state) => state.runway.purchases);
  const needsHome = useAppSelector((state) => state.runway.needsHome);
  const isLinkHistory = useAppSelector(selectIsLinkHistory);
  const twins = useAppSelector(selectEmailTwins);
  const heldIds = useMemo(
    () => new Set([...twins.candidates.values()].flat()),
    [twins],
  );
  const moveIds = useMemo(
    () => new Set(findAccountPairs(needsHome, true).offers.keys()),
    [needsHome],
  );
  return useMemo(
    () =>
      payment
        ? {
            totalCents: payment.totalCents as Cents,
            candidates: rankCostChargeCandidates({
              payment,
              today,
              purchases: [...needsHome, ...purchases],
              isLinkHistory,
              moveIds,
              heldIds,
            }),
          }
        : { totalCents: null, candidates: [] },
    [payment, today, purchases, needsHome, isLinkHistory, moveIds, heldIds],
  );
}

export interface ChargeFailure {
  message: string;
  stack: string | null;
}

const toFailure = (error: unknown): ChargeFailure => ({
  message: getErrorMessage(error, ''),
  stack: error instanceof Error ? (error.stack ?? null) : null,
});

/** Why a charge can't add a cost to a Horizon item, or null when it can: the cost cap, or a change already scheduled after today (its first day). */
export function getNewCostBlock(
  state: RootState,
  itemId: string,
  today: DateOnly,
):
  | { kind: 'missing' }
  | { kind: 'full' }
  | { kind: 'later'; on: DateOnly }
  | null {
  const horizon = selectHorizonItems(state, today).find(
    ({ item }) => item.id === itemId,
  );
  if (!horizon) return { kind: 'missing' };
  if (horizon.version.payload.costs.length >= MAX_HORIZON_COSTS)
    return { kind: 'full' };
  const later = state.runway.versions
    .filter(
      (version) =>
        version.itemId === itemId && (version.effectiveFrom ?? 0) > today,
    )
    .map((version) => version.effectiveFrom ?? 0);
  return later.length === 0 ? null : { kind: 'later', on: Math.min(...later) };
}

export const canAddCostTo = (
  state: RootState,
  itemId: string,
  today: DateOnly,
) => getNewCostBlock(state, itemId, today) === null;

/** Ties an existing charge to a cost payment with an Undo toast; `send` resolves true once it is tied, and a charge of another amount than the payment asks first. `failure` holds the last error for the screen to show debug viewers. */
export function useSendChargeToCost() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const mask = useMaskedText();
  const [failure, setFailure] = useState<ChargeFailure | null>(null);
  const [asking, setAsking] = useState<{
    text: string;
    totalText: string;
    hasEarlier: boolean;
    answer: (isPart: boolean | null) => void;
  } | null>(null);
  const askIsPart = (text: string, totalText: string, hasEarlier: boolean) =>
    new Promise<boolean | null>((resolve) =>
      setAsking({
        text,
        totalText,
        hasEarlier,
        answer: (isPart) => {
          setAsking(null);
          resolve(isPart);
        },
      }),
    );
  const partChoice =
    asking === null
      ? null
      : createElement(CostPartChoiceSheet, {
          text: asking.text,
          totalText: asking.totalText,
          hasEarlier: asking.hasEarlier,
          onChoose: asking.answer,
          onClose: () => asking.answer(null),
        });

  const takeBack = async (
    uid: string,
    linked: ChargeOnCost,
    names: { item: string; cost: string },
  ) => {
    try {
      await inTurn(async () =>
        unassignChargeFromCost(
          uid,
          await getRunwayEncryption(uid),
          linked,
          names,
          PURCHASE_COST_WORDS.chargeUnlinkedSummary(names.cost, names.item),
          getFinishedHorizon(linked.paid.itemId),
        ),
      );
      addToast({ title: PURCHASE_COST_WORDS.chargeUndone, type: 'success' });
    } catch (error) {
      addToast({
        title: PURCHASE_COST_WORDS.chargeUndoFailed,
        description: getErrorMessage(error, ''),
        type: 'error',
      });
    }
  };

  const isOffline = () => {
    if (navigator.onLine) return false;
    addToast({
      title: PURCHASE_COST_WORDS.chargeFailed,
      description: CHECKLIST_R3_WORDS.needsConnection,
      type: 'error',
    });
    return true;
  };

  const write = async (
    uid: string,
    purchase: OpenPurchase,
    target: CostTarget,
    names: { item: string; cost: string },
    marks: number,
    newCost: NewCostVersion | null,
    isPart = false,
  ) => {
    const state = store.getState();
    const left = selectBalances(state).assignedByItem[target.itemId] ?? 0;
    try {
      const linked = await inTurn(async () =>
        assignChargeToCost(
          uid,
          await getRunwayEncryption(uid),
          purchase,
          {
            ref: target,
            itemName: names.item,
            costName: names.cost,
            fromFreeCents: Math.max(
              0,
              purchase.amountCents - Math.max(0, left),
            ),
            marks,
            isPart,
          },
          PURCHASE_COST_WORDS.chargeLinkedSummary(names.cost, names.item),
          newCost,
        ),
      );
      addToast({
        title: mask(
          newCost
            ? PURCHASE_COST_WORDS.newCostSent(names.cost, names.item)
            : isPart
              ? PURCHASE_COST_WORDS.partSent(names.item, names.cost)
              : PURCHASE_COST_WORDS.sentToCost(names.item, names.cost),
        ),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: NEEDS_HOME_WORDS.undo,
          onClick: () => void takeBack(uid, linked, names),
        },
      });
      return true;
    } catch (error) {
      setFailure(toFailure(error));
      addToast({
        title: PURCHASE_COST_WORDS.chargeFailed,
        description: getErrorMessage(error, ''),
        type: 'error',
      });
      return false;
    }
  };

  /** Adds the charge to the item as a cost of its own, paid once on its day at its amount, and marks it paid by the charge in the same write. */
  const sendAsNewCost = async (
    purchase: OpenPurchase,
    itemId: string,
    name: string,
  ) => {
    setFailure(null);
    if (!user) return false;
    const state = store.getState();
    const horizon = selectHorizonItems(state, todayAsUtcDate()).find(
      ({ item }) => item.id === itemId,
    );
    if (!horizon || !canAddCostTo(state, itemId, todayAsUtcDate()))
      return false;
    if (isOffline()) return false;
    const item = horizon.version.payload;
    const cost: HorizonCost = {
      id: generateUuid(),
      name,
      amount: {
        lowCents: purchase.amountCents,
        highCents: purchase.amountCents,
      },
      schedule: { kind: 'once', anchor: purchase.date, monthDays: [] },
      ending: { onDate: null, afterCount: null },
      isOutside: false,
      pricedOn: null,
      endsAfter: null,
      becameBillId: null,
      becameBillOn: null,
      priority: null,
      note: null,
      hasNoDate: false,
    };
    return write(
      user.uid,
      purchase,
      { itemId, costId: cost.id, dueOn: purchase.date },
      { item: item.name, cost: cost.name },
      0,
      {
        versionId: getNextVersionId(horizon.version.id),
        before: item,
        after: { ...item, costs: [...item.costs, cost] },
        on: todayAsUtcDate(),
        summary: PURCHASE_COST_WORDS.newCostSummary(cost.name, item.name),
        undoSummary: PURCHASE_COST_WORDS.newCostUndoSummary(
          cost.name,
          item.name,
        ),
      },
    );
  };

  const send = async (purchase: OpenPurchase, target: CostTarget) => {
    setFailure(null);
    if (!user) return false;
    const state = store.getState();
    const horizon = selectHorizonItems(state, todayAsUtcDate()).find(
      ({ item }) => item.id === target.itemId,
    );
    const cost = horizon?.version.payload.costs.find(
      ({ id }) => id === target.costId,
    );
    if (!horizon || !cost) return false;
    if (isOffline()) return false;
    const names = { item: horizon.version.payload.name, cost: cost.name };
    const costRows = (
      selectCostPayments(state, todayAsUtcDate())[target.itemId] ?? []
    ).filter(
      ({ costId, dueOn }) => costId === target.costId && dueOn === target.dueOn,
    );
    const payment = costRows.find(({ paid }) => !paid?.isPart);
    const earlierCents = costRows
      .filter(({ paid }) => paid?.isPart)
      .reduce((sum, row) => sum + row.totalCents, 0);
    const isPart = await choosePart(
      cost,
      payment,
      purchase,
      names.cost,
      earlierCents,
    );
    if (isPart === null) return false;
    return write(
      user.uid,
      purchase,
      target,
      names,
      countCostMarks(
        state.runway.moves,
        target.itemId,
        target.costId,
        target.dueOn,
      ),
      null,
      isPart,
    );
  };

  /** Whether the charge is one part of the payment (true), settles it (false) or was called off (null); a one-time cost asks when the charge isn't what is left, and one already paid takes it as another part. */
  const choosePart = async (
    cost: HorizonCost,
    payment: CostPayment | undefined,
    purchase: OpenPurchase,
    costName: string,
    earlierCents: number,
  ) => {
    if (payment === undefined) return false;
    const total = payment.totalCents;
    if (cost.schedule.kind === 'once') {
      if (payment.paid !== null) return true;
      if (total === purchase.amountCents) return false;
      return askIsPart(
        PURCHASE_COST_WORDS.partText(
          formatCents(purchase.amountCents),
          costName,
          formatCents(total),
          cost.amount.lowCents !== cost.amount.highCents &&
            total + earlierCents === cost.amount.highCents,
        ),
        formatCents(earlierCents + purchase.amountCents),
        earlierCents > 0,
      );
    }
    if (total !== purchase.amountCents) {
      const isAccepted = await confirm({
        title: PURCHASE_COST_WORDS.differentTitle,
        message: PURCHASE_COST_WORDS.differentText(
          formatCents(purchase.amountCents),
          costName,
          formatCents(total),
        ),
        confirmText: PURCHASE_COST_WORDS.differentConfirm(
          formatCents(purchase.amountCents),
        ),
        cancelText: PURCHASE_COST_WORDS.differentCancel,
      });
      if (!isAccepted) return null;
    }
    return false;
  };
  return [send, failure, sendAsNewCost, partChoice] as const;
}
