import { createElement, useMemo, useRef, useState } from 'react';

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
  COVER_WORDS,
  MAX_HORIZON_COSTS,
  NEEDS_HOME_WORDS,
  PURCHASE_COST_WORDS,
} from '@apps/runway/constants';
import CostPartChoiceSheet from '@apps/runway/components/CostPartChoiceSheet';
import CoverShortfallSheet, {
  type CoverChoice,
} from '@apps/runway/components/CoverShortfallSheet';
import { getNextVersionId } from '@apps/runway/engine/horizon';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { rankCostChargeCandidates } from '@apps/runway/engine/autoPay';
import { findAccountPairs } from '@apps/runway/engine/matching';
import { countCostMarks } from '@apps/runway/engine/progress';
import { getFinishedHorizon } from '@apps/runway/hooks/useCostPaid';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useShortfallMove } from '@apps/runway/hooks/useShortfallMove';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  assignChargeToCost,
  unassignChargeFromCost,
  type ChargeOnCost,
  type NewCostVersion,
} from '@apps/runway/store/actions/purchaseActions';
import {
  selectBalances,
  selectSpokenFree,
} from '@apps/runway/store/selectors/billCoverSelectors';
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

/** Each of an item's costs' next payment not yet marked paid (a repeating cost offers only its earliest), paid inside the plan, with the cost's name; a one-time cost already paid is offered too, to add another charge to. `soFarCents` is what its charges came to so far; `isUpTo` is a range's figure standing at its high end. */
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
        const soFarCents = soFarOf(payment.costId, payment.dueOn) as Cents;
        const isRange = cost.amount.lowCents !== cost.amount.highCents;
        return [
          {
            ...payment,
            costName: cost.name,
            isSettled,
            soFarCents,
            isRange,
            isUpTo:
              isRange &&
              payment.totalCents + soFarCents === cost.amount.highCents,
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

interface Covering {
  name: string;
  leftCents: number;
  shortCents: number;
  isBusy: boolean;
  error: string | null;
  choose: (choice: CoverChoice) => void;
  close: () => void;
}

interface WriteOptions {
  /** What comes out of Free to Spend; worked out from the item's balance when missing. */
  fromFreeCents?: number;
  /** Money moved into the item just before, which an Undo moves back. */
  moved?: { takeBack: () => Promise<unknown>; cents: number } | null;
  /** Shows a failure where the caller asked, in place of a toast. */
  onFailed?: () => void;
}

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
    isOver: boolean;
    answer: (isPart: boolean | null) => void;
  } | null>(null);
  const [covering, setCovering] = useState<Covering | null>(null);
  const pendingCoverRef = useRef<((isSent: boolean) => void) | null>(null);
  const moveShortfall = useShortfallMove();
  const askIsPart = (
    text: string,
    totalText: string,
    hasEarlier: boolean,
    isOver = false,
  ) =>
    new Promise<boolean | null>((resolve) =>
      setAsking({
        text,
        totalText,
        hasEarlier,
        isOver,
        answer: (isPart) => {
          setAsking(null);
          resolve(isPart);
        },
      }),
    );
  const partSheet =
    asking === null
      ? null
      : createElement(CostPartChoiceSheet, {
          text: asking.text,
          totalText: asking.totalText,
          hasEarlier: asking.hasEarlier,
          isOver: asking.isOver,
          onChoose: asking.answer,
          onClose: () => asking.answer(null),
        });
  const coverSheet =
    covering === null
      ? null
      : createElement(CoverShortfallSheet, {
          name: covering.name,
          leftCents: covering.leftCents,
          shortCents: covering.shortCents,
          isGoOverHidden: true,
          isBusy: covering.isBusy,
          error: covering.error,
          onChoose: covering.choose,
          onClose: () => {
            if (!covering.isBusy) covering.close();
          },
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
      return true;
    } catch (error) {
      addToast({
        title: PURCHASE_COST_WORDS.chargeUndoFailed,
        description: getErrorMessage(error, ''),
        type: 'error',
      });
      return false;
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
    options: WriteOptions = {},
  ) => {
    const state = store.getState();
    const left = selectBalances(state).assignedByItem[target.itemId] ?? 0;
    const fromFreeCents =
      options.fromFreeCents ??
      Math.max(0, purchase.amountCents - Math.max(0, left));
    const { moved = null, onFailed } = options;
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
            fromFreeCents,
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
        description: moved
          ? mask(COVER_WORDS.movedIn(formatCents(moved.cents), names.item))
          : fromFreeCents > 0 && selectSpokenFree(store.getState()) !== null
            ? mask(PURCHASE_COST_WORDS.fromFreeNote(formatCents(fromFreeCents)))
            : undefined,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: NEEDS_HOME_WORDS.undo,
          onClick: () =>
            void takeBack(uid, linked, names).then((isBack) =>
              isBack && moved ? moved.takeBack() : null,
            ),
        },
      });
      return true;
    } catch (error) {
      setFailure(toFailure(error));
      if (onFailed) onFailed();
      else
        addToast({
          title: PURCHASE_COST_WORDS.chargeFailed,
          description: getErrorMessage(error, ''),
          type: 'error',
        });
      return false;
    }
  };

  /** Writes the charge, first asking how to cover what the event's balance can't: take it from Free to Spend, or move that much in first. Closing the sheet sends nothing and resolves false. */
  const writeCovered = (
    uid: string,
    purchase: OpenPurchase,
    target: CostTarget,
    names: { item: string; cost: string },
    marks: number,
    newCost: NewCostVersion | null,
    isPart = false,
  ) => {
    const leftCents = Math.max(
      0,
      selectBalances(store.getState()).assignedByItem[target.itemId] ?? 0,
    );
    const shortCents = purchase.amountCents - leftCents;
    if (shortCents <= 0)
      return write(uid, purchase, target, names, marks, newCost, isPart);
    pendingCoverRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      const guard = { isChoosing: false };
      const update = (patch: Partial<Covering>) =>
        setCovering((prev) => prev && { ...prev, ...patch });
      const finish = (isSent: boolean) => {
        if (pendingCoverRef.current === finish) {
          pendingCoverRef.current = null;
          setCovering(null);
        }
        resolve(isSent);
      };
      pendingCoverRef.current = finish;
      const showFailure = (error: string) => update({ isBusy: false, error });
      const choose = async (choice: CoverChoice) => {
        if (choice === 'goOver' || guard.isChoosing) return;
        guard.isChoosing = true;
        update({ isBusy: true, error: null });
        const onFailed = () => showFailure(PURCHASE_COST_WORDS.chargeFailed);
        if (choice === 'useRest') {
          const isSent = await write(
            uid,
            purchase,
            target,
            names,
            marks,
            newCost,
            isPart,
            { onFailed },
          );
          guard.isChoosing = false;
          if (isSent) finish(true);
          return;
        }
        const nowShortCents =
          purchase.amountCents -
          Math.max(
            0,
            selectBalances(store.getState()).assignedByItem[target.itemId] ?? 0,
          );
        const takeBackMove = await moveShortfall(
          target.itemId,
          nowShortCents,
          names.item,
        ).catch((error: unknown) => {
          setFailure(toFailure(error));
          showFailure(getErrorMessage(error, COVER_WORDS.moveFailed));
          return null;
        });
        if (takeBackMove === null) {
          guard.isChoosing = false;
          return;
        }
        const isSent = await write(
          uid,
          purchase,
          target,
          names,
          marks,
          newCost,
          isPart,
          {
            fromFreeCents: 0,
            moved: { takeBack: takeBackMove, cents: nowShortCents },
            onFailed: () =>
              void takeBackMove().then(onFailed, () =>
                showFailure(
                  `${PURCHASE_COST_WORDS.chargeFailed} ${COVER_WORDS.moveStays}`,
                ),
              ),
          },
        );
        guard.isChoosing = false;
        if (isSent) finish(true);
      };
      setCovering({
        name: names.item,
        leftCents,
        shortCents,
        isBusy: false,
        error: null,
        choose: (choice) => void choose(choice),
        close: () => finish(false),
      });
    });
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
    return writeCovered(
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
    return writeCovered(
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
      const isUpTo =
        cost.amount.lowCents !== cost.amount.highCents &&
        total + earlierCents === cost.amount.highCents;
      const allText = formatCents(earlierCents + purchase.amountCents);
      if (purchase.amountCents > total)
        return askIsPart(
          PURCHASE_COST_WORDS.partOverText(
            formatCents(purchase.amountCents - total),
            formatCents(total),
            costName,
            isUpTo,
          ),
          allText,
          earlierCents > 0,
          true,
        );
      return askIsPart(
        PURCHASE_COST_WORDS.partText(
          formatCents(purchase.amountCents),
          costName,
          formatCents(total),
          isUpTo,
        ),
        allText,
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
  return [send, failure, sendAsNewCost, partSheet ?? coverSheet] as const;
}
