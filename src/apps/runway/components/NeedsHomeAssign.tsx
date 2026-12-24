import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { LayoutGrid, Loader } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import { PillGroup } from '@/components/PillGroup';
import CoverShortfallSheet, {
  type CoverChoice,
} from '@apps/runway/components/CoverShortfallSheet';
import ChargeCostPickSheet from '@apps/runway/components/ChargeCostPickSheet';
import EnvelopePickSheet from '@apps/runway/components/EnvelopePickSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import ItemRow from '@apps/runway/components/ItemRow';
import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import { formatList } from '@/utils/formatUtils';
import {
  COVER_WORDS,
  NEEDS_HOME_WORDS,
  PLACE_WORDS,
  PURCHASE_COST_WORDS,
  RULE_WORDS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import { FREE_NAME } from '@apps/runway/engine/doneText';
import { splitAtShortfall } from '@apps/runway/engine/spill';
import {
  canAddCostTo,
  getNewCostBlock,
  useSendChargeToCost,
  type CostTarget,
} from '@apps/runway/hooks/useChargeToCost';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useShortfallMove } from '@apps/runway/hooks/useShortfallMove';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { toMerchantKey, wouldRulePlace } from '@apps/runway/engine/rules';
import { useRuleNames } from '@apps/runway/hooks/useRuleNames';
import { createRule, deleteRule } from '@apps/runway/store/actions/ruleActions';
import { canOfferRule } from '@apps/runway/engine/matching';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  assignPurchase,
  readPurchaseNow,
  undoPlacement,
} from '@apps/runway/store/actions/purchaseActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectGoalCovers } from '@apps/runway/store/selectors/overviewSelectors';
import { getHorizonStatus } from '@apps/runway/utils/horizonText';
import {
  selectCostPaid,
  selectCostPayments,
  selectEnvelopes,
  selectHorizonItems,
  selectItemLooks,
  selectRules,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getPickEffect,
  getSpilledLines,
  type PickEffect,
} from '@apps/runway/store/selectors/spillSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectLedgerOnlyBalances } from '@apps/runway/store/selectors/balanceSelectors';
import type { OpenPurchase, OpenRule, PurchaseLine } from '@apps/runway/types';
import { rankLikelyEnvelopes } from '@apps/runway/utils/likelyEnvelopes';
import { isRuleDeclined } from '@apps/runway/utils/ruleDeclined';
import {
  describePickEffect,
  describePurchaseAssigned,
  describePickDetail,
  getPurchaseTitle,
} from '@apps/runway/utils/purchaseText';
import { UNDO_WINDOW_MS } from '@/lib/undo';

const LIKELY_SHOWN = 3;
const CHIPS_SHOWN = 4;
const ANOTHER = 'another';

interface NeedsHomeAssignProps {
  purchase: OpenPurchase;
  onDone: () => void;
  onStart?: () => void;
  /** Called with the purchase as sent when the sheet should stay open to offer a rule for it (the third time in a row); then `onDone` is not called. */
  onSuggestRule?: (placed: OpenPurchase) => void;
  /** Offers only this envelope, for a sheet that already knows where the purchase goes. */
  envelopeId?: string;
  /** One purchase at a time: the pick waits for the footer's button, with `more` above it. */
  step?: { onSkip: () => void; more: ReactNode };
  moveDoor?: ReactNode;
}

interface StepShown {
  chips: string[];
  picked: string | null;
  reason: string | null;
  effectLine: string | null;
  canAlways: boolean;
  hasAnother: boolean;
}

/** The likeliest envelopes for an unplaced purchase, then every envelope; never a split. */
function NeedsHomeAssign({
  purchase,
  onDone,
  onStart,
  onSuggestRule,
  envelopeId: onlyEnvelopeId,
  step,
  moveDoor = null,
}: NeedsHomeAssignProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const today = todayAsUtcDate();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const history = useAppSelector((state) => state.runway.purchases);
  const looks = useAppSelector(selectItemLooks);
  const { isHidden } = useValuesHidden();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [costFor, setCostFor] = useState<string | null>(null);
  const [held, setHeld] = useState<StepShown | null>(null);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [isAlways, setIsAlways] = useState(false);
  const rules = useAppSelector(selectRules);
  const level = useAppSelector(selectLevel);
  const { describe } = useRuleNames();
  const [asking, setAsking] = useState<{
    envelopeId: string;
    effect: PickEffect;
  } | null>(null);
  const moveShortfall = useShortfallMove();
  const [sendToCost, sendFailure, sendAsNewCost, partChoice] =
    useSendChargeToCost();
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const costPayments = useAppSelector((state) =>
    selectCostPayments(state, today),
  );
  const effectOf = (envelopeId: string) =>
    getPickEffect(
      store.getState(),
      envelopeId,
      purchase.amountCents,
      null,
      purchase.date,
    );
  useAppSelector(selectLedgerOnlyBalances);
  const horizonEffectOf = (itemId: string) => {
    const state = store.getState();
    const balances = selectBalances(state);
    const version = horizons.find(({ item }) => item.id === itemId)?.version;
    const leftCents = version
      ? getHorizonStatus(
          version.payload,
          balances.assignedByItem[itemId] ?? 0,
          today,
          selectStance(state),
          selectCostPaid(state)[itemId],
          balances.costPaidByItem[itemId] ?? 0,
          balances.costFromFreeByItem[itemId] ?? 0,
          selectGoalCovers(state, today)[itemId] ?? null,
        ).figures.leftCents
      : 0;
    return {
      leftCents,
      afterCents: leftCents - purchase.amountCents,
      spillTo: [],
    };
  };

  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const likely =
    onlyEnvelopeId !== undefined
      ? [onlyEnvelopeId]
      : rankLikelyEnvelopes(
          purchase.merchant,
          history,
          envelopes.map(({ item }) => item.id),
          LIKELY_SHOWN,
        );

  const merchantKey = toMerchantKey(purchase.merchant);
  const merchantName = purchase.merchant?.trim() ?? '';
  const heldRule =
    step === undefined
      ? null
      : wouldRulePlace(
          purchase,
          rules,
          new Set(envelopes.map(({ item }) => item.id)),
          new Set(),
        );
  const suggested = heldRule?.target ?? likely[0] ?? null;
  const picked = chosen === undefined ? suggested : chosen;
  const canAlways =
    step !== undefined &&
    isTrackingLevel(level) &&
    canOfferRule(purchase) &&
    merchantKey !== null &&
    heldRule?.target !== picked &&
    !rules.some((rule) => rule.merchantKey === merchantKey) &&
    (purchase.costRef ?? null) === null &&
    picked !== null &&
    envelopes.some(({ item }) => item.id === picked);

  const makeRule = async (uid: string, envelopeId: string) => {
    const input = {
      merchantKey,
      merchantName,
      category: null,
      cardId: null,
      target: envelopeId,
    };
    const made = await createRule(
      uid,
      await getRunwayEncryption(uid),
      input,
      RULE_WORDS.changeMade(describe(input)),
    ).catch(() => null);
    if (made === null) {
      addToast({ title: PLACE_WORDS.ruleFailed, type: 'warning' });
    }
    return made;
  };

  const removeRule = async (uid: string, made: OpenRule) => {
    await deleteRule(
      uid,
      await getRunwayEncryption(uid),
      made,
      RULE_WORDS.changeRemoved(describe(made)),
    ).catch(() => addToast({ title: RULE_WORDS.removeFailed, type: 'error' }));
  };

  const putBack = async (uid: string, sent: OpenPurchase) => {
    try {
      await undoPlacement(
        uid,
        await getRunwayEncryption(uid),
        sent,
        purchase,
        nameOf,
      );
      return true;
    } catch (undoError) {
      addToast({
        title: NEEDS_HOME_WORDS.undoFailed,
        description: getErrorMessage(undoError, ''),
        type: 'error',
      });
      return false;
    }
  };

  const send = (envelopeId: string) => {
    if (!user || busyId !== null) return;
    const effect = effectOf(envelopeId);
    if (effect.shortCents > 0) {
      setError(null);
      setAsking({ envelopeId, effect });
      return;
    }
    void commit(envelopeId, spilledFor(envelopeId), null);
  };

  const sendToHorizon = (itemId: string) => {
    if (!user || busyId !== null) return;
    const costs =
      horizons.find(({ item }) => item.id === itemId)?.version.payload.costs ??
      [];
    const hasOfferedCost = (costPayments[itemId] ?? []).some((payment) =>
      costs.some(
        (cost) =>
          cost.id === payment.costId &&
          !cost.isOutside &&
          (payment.paid === null || cost.schedule.kind === 'once'),
      ),
    );
    if (hasOfferedCost || canAddCost(itemId)) {
      setError(null);
      setCostFor(itemId);
      return;
    }
    void commit(itemId, spilledFor(itemId), null);
  };

  const canAddCost = (itemId: string) =>
    canAddCostTo(store.getState(), itemId, today);

  const newCostNoteFor = (itemId: string) => {
    const block = getNewCostBlock(store.getState(), itemId, today);
    if (block?.kind === 'full')
      return PURCHASE_COST_WORDS.newCostFull(nameOf(itemId));
    if (block?.kind === 'later')
      return PURCHASE_COST_WORDS.newCostLater(nameOf(itemId));
    return null;
  };

  const sendNewCost = async (itemId: string) => {
    if (busyId !== null) return;
    onStart?.();
    setBusyId(itemId);
    setError(null);
    const isSent = await sendAsNewCost(
      purchase,
      itemId,
      getPurchaseTitle(purchase, nameOf),
    );
    if (isSent) {
      setCostFor(null);
      onDone();
    } else setBusyId(null);
  };

  const sendCharge = async (target: CostTarget) => {
    if (busyId !== null) return;
    onStart?.();
    setBusyId(target.itemId);
    setError(null);
    const isSent = await sendToCost(purchase, target);
    if (isSent) {
      setCostFor(null);
      onDone();
    } else setBusyId(null);
  };

  const spilledFor = (envelopeId: string) =>
    getSpilledLines(
      store.getState(),
      [{ envelopeId, cents: purchase.amountCents, via: 'chosen' }],
      null,
      purchase.date,
    );

  const cover = async (choice: CoverChoice) => {
    if (!asking || busyId !== null) return;
    const { envelopeId } = asking;
    const effect = effectOf(envelopeId);
    if (effect.shortCents === 0 || choice === 'goOver') {
      await commit(envelopeId, spilledFor(envelopeId), null);
      return;
    }
    if (choice === 'useRest') {
      await commit(
        envelopeId,
        splitAtShortfall(envelopeId, purchase.amountCents, effect.shortCents),
        null,
      );
      return;
    }
    setHeld(live);
    setBusyId(envelopeId);
    setError(null);
    const takeBack = await moveShortfall(
      envelopeId,
      effect.shortCents,
      nameOf(envelopeId),
    ).catch((moveError: unknown) => {
      setError(getErrorMessage(moveError, COVER_WORDS.moveFailed));
      setHeld(null);
      setBusyId(null);
      return null;
    });
    if (takeBack === null) return;
    setBusyId(null);
    await commit(
      envelopeId,
      [{ envelopeId, cents: purchase.amountCents, via: 'chosen' }],
      { takeBack, cents: effect.shortCents },
    );
  };

  const commit = async (
    envelopeId: string,
    lines: PurchaseLine[],
    moved: { takeBack: () => Promise<unknown>; cents: number } | null,
  ) => {
    if (!user || busyId !== null) return;
    onStart?.();
    setHeld((current) => current ?? live);
    setBusyId(envelopeId);
    setError(null);
    try {
      const updatedAt = await assignPurchase(
        user.uid,
        await getRunwayEncryption(user.uid),
        purchase,
        lines,
        describePurchaseAssigned(purchase, lines, nameOf),
      );
      const placed = { ...purchase, lines, needsHome: false, updatedAt };
      const made =
        canAlways && isAlways && envelopeId === picked
          ? await makeRule(user.uid, envelopeId)
          : null;
      setAsking(null);
      addToast({
        title: moved
          ? mask(
              COVER_WORDS.movedAndSent(
                formatCents(moved.cents),
                nameOf(envelopeId),
              ),
            )
          : NEEDS_HOME_WORDS.sentTo(nameOf(envelopeId)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: NEEDS_HOME_WORDS.undo,
          onClick: () =>
            void putBack(user.uid, placed).then(async (isBack) => {
              if (!isBack) return;
              if (made) await removeRule(user.uid, made);
              if (moved) await moved.takeBack();
            }),
        },
      });
      const hasRule = store
        .getState()
        .runway.rules.some((rule) => rule.merchantKey === merchantKey);
      if (
        onSuggestRule &&
        isTrackingLevel(selectLevel(store.getState())) &&
        canOfferRule(placed) &&
        !horizons.some(({ item }) => item.id === envelopeId) &&
        (placed.costRef ?? null) === null &&
        merchantKey !== null &&
        !hasRule &&
        !isRuleDeclined(user.uid, merchantKey)
      ) {
        onSuggestRule(placed);
      } else {
        onDone();
      }
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : '';
      if (
        message === SPEND_WORDS.changedElsewhere ||
        message === SPEND_WORDS.notFound
      ) {
        const fresh = await getRunwayEncryption(user.uid)
          .then((encryption) =>
            readPurchaseNow(user.uid, encryption, purchase.id),
          )
          .catch(() => null);
        const home = fresh?.lines.find((line) => line.via === 'chosen');
        if (
          fresh &&
          !fresh.needsHome &&
          fresh.ruleId !== null &&
          home?.envelopeId
        ) {
          addToast({
            title: NEEDS_HOME_WORDS.alreadySent(nameOf(home.envelopeId)),
            type: 'success',
            duration: UNDO_WINDOW_MS,
            action: {
              label: NEEDS_HOME_WORDS.undo,
              onClick: () => void putBack(user.uid, fresh),
            },
          });
          onDone();
          return;
        }
      }
      if (moved) void moved.takeBack();
      setError(getErrorMessage(sendError, NEEDS_HOME_WORDS.failed));
      setHeld(null);
      setBusyId(null);
    }
  };

  const canOfferHorizon =
    horizons.length > 0 &&
    purchase.amountCents > 0 &&
    purchase.status !== 'pending' &&
    (purchase.billRef ?? null) === null &&
    (purchase.costRef ?? null) === null;
  if (envelopes.length === 0 && step === undefined) return <>{moveDoor}</>;
  const otherEnvelopeLabel = canOfferHorizon
    ? NEEDS_HOME_WORDS.otherEnvelopeHorizon
    : NEEDS_HOME_WORDS.otherEnvelope;
  const otherLabel =
    likely.length === 0 ? NEEDS_HOME_WORDS.chooseEnvelope : otherEnvelopeLabel;
  const chipIds = [
    ...new Set([...likely, ...envelopes.map(({ item }) => item.id)]),
  ].slice(0, CHIPS_SHOWN);
  const chips = [
    ...chipIds,
    ...(picked !== null && !chipIds.includes(picked) ? [picked] : []),
  ];
  const getReason = () => {
    if (chosen !== undefined) return null;
    if (heldRule !== null) return PLACE_WORDS.yourRule(merchantName);
    return likely.length > 0 ? PLACE_WORDS.lastTime(merchantName) : null;
  };
  const reason = getReason();
  const pickedEffect = picked === null ? null : effectOf(picked);
  const getEffectLine = () => {
    if (pickedEffect === null || picked === null || isHidden) return null;
    const isTakenElsewhere =
      pickedEffect.spillTo.length > 0 || pickedEffect.shortCents > 0;
    if (pickedEffect.leftCents <= 0 && isTakenElsewhere) {
      return PLACE_WORDS.nothingLeft(
        nameOf(picked),
        pickedEffect.shortCents > 0
          ? null
          : formatList([
              ...new Set(
                pickedEffect.spillTo.map((id) =>
                  id === null ? FREE_NAME : nameOf(id),
                ),
              ),
            ]),
      );
    }
    const detail = describePickDetail(pickedEffect, nameOf, isHidden);
    const effect = describePickEffect(pickedEffect, isHidden);
    return mask(
      [
        ...(effect === null ? [] : [`${nameOf(picked)} ${effect.text}`]),
        ...(detail === null ? [] : [detail]),
      ].join(' · '),
    );
  };
  const live = {
    chips,
    picked,
    reason,
    effectLine: step === undefined ? null : getEffectLine(),
    canAlways,
    hasAnother: chips.length < envelopes.length || canOfferHorizon,
  };
  // The write lands in the lists before the step moves on, so the step shows what was picked from.
  const shown = held ?? live;
  const isBusy = busyId !== null;

  const renderStep = () => (
    <div className='space-y-3'>
      {envelopes.length > 0 && (
        <p className='text-sm font-medium'>{NEEDS_HOME_WORDS.whichTitle}</p>
      )}
      <PillGroup
        label={NEEDS_HOME_WORDS.whichTitle}
        options={[
          ...shown.chips.map((id) => ({
            value: id,
            label: nameOf(id),
            emoji: looks.get(id)?.emoji ?? undefined,
          })),
          ...(shown.hasAnother
            ? [{ value: ANOTHER, label: PLACE_WORDS.another }]
            : []),
        ]}
        value={shown.picked}
        onChange={(value) => {
          if (isBusy) return;
          if (value === ANOTHER) setIsPicking(true);
          else setChosen(value);
        }}
      />
      {shown.reason !== null && (
        <p className='text-muted-foreground text-sm'>{shown.reason}</p>
      )}
      {shown.effectLine !== null && !isHidden && (
        <p className='text-muted-foreground text-sm tabular-nums'>
          {shown.effectLine}
        </p>
      )}
      {shown.canAlways && (
        <div className='border-border bg-card flex items-center justify-between gap-3 rounded-2xl border p-3'>
          <span className='min-w-0'>
            <span className='block text-sm font-medium break-words'>
              {PLACE_WORDS.always(merchantName)}
            </span>
            <span className='text-muted-foreground block text-xs'>
              {PLACE_WORDS.alwaysSub}
            </span>
          </span>
          <AppToggle
            checked={isAlways}
            onCheckedChange={setIsAlways}
            aria-label={PLACE_WORDS.always(merchantName)}
          />
        </div>
      )}
      {error && asking === null && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
      <div inert={isBusy}>
        {moveDoor}
        {step?.more}
      </div>
      <ModalFooterActions
        cancelAction={
          <Button
            type='button'
            variant='tertiary'
            disabled={isBusy}
            onClick={step?.onSkip}
          >
            <span>
              {PLACE_WORDS.skipShort}
              <span className='max-[359px]:sr-only'>
                {PLACE_WORDS.skipRest}
              </span>
            </span>
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='gap-2'
            disabled={shown.picked === null || isBusy}
            aria-busy={isBusy}
            onClick={() => shown.picked !== null && send(shown.picked)}
          >
            {isBusy && (
              <Loader className='h-4 w-4 animate-spin' aria-hidden='true' />
            )}
            <span>
              {shown.picked === null
                ? PLACE_WORDS.pick
                : PLACE_WORDS.put(nameOf(shown.picked))}
            </span>
          </Button>
        }
      />
    </div>
  );

  const renderList = () => (
    <>
      {onlyEnvelopeId === undefined && (
        <p className='text-sm font-medium'>{NEEDS_HOME_WORDS.whichTitle}</p>
      )}
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {likely.map((id) => {
          const effect = effectOf(id);
          const lead = describePickEffect(effect, isHidden);
          const detail = describePickDetail(effect, nameOf, isHidden);
          return (
            <ItemRow
              key={id}
              name={nameOf(id)}
              emoji={looks.get(id)?.emoji ?? null}
              detailLead={lead}
              detail={detail ?? NEEDS_HOME_WORDS.sendHere}
              hiddenAriaLabel={`${nameOf(id)}, ${NEEDS_HOME_WORDS.sendHere}`}
              ariaLabel={`${nameOf(id)}, ${lead?.text ?? detail}, ${NEEDS_HOME_WORDS.sendHere}`}
              isAction
              onOpen={() => send(id)}
            />
          );
        })}
        {onlyEnvelopeId === undefined && (
          <ItemRow
            leading={
              <span
                className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                aria-hidden='true'
              >
                <LayoutGrid className='h-5 w-5' />
              </span>
            }
            name={otherLabel}
            isPrivate={false}
            ariaLabel={otherLabel}
            onOpen={() => setIsPicking(true)}
          />
        )}
      </ul>
      {moveDoor}
      {error && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
    </>
  );

  return (
    <div className='space-y-2'>
      {step === undefined ? renderList() : renderStep()}
      {isPicking && (
        <EnvelopePickSheet
          subtitle={NEEDS_HOME_WORDS.pickFor(
            getPurchaseTitle(purchase, nameOf),
          )}
          effectOf={effectOf}
          horizon={
            canOfferHorizon
              ? {
                  effectOf: horizonEffectOf,
                  onPick: (itemId) => {
                    setIsPicking(false);
                    sendToHorizon(itemId);
                  },
                }
              : undefined
          }
          onPick={(envelopeId) => {
            setIsPicking(false);
            if (step === undefined) send(envelopeId);
            else setChosen(envelopeId);
          }}
          onClose={() => setIsPicking(false)}
        />
      )}
      {partChoice}
      {costFor !== null && (
        <ChargeCostPickSheet
          purchase={purchase}
          itemId={costFor}
          itemName={nameOf(costFor)}
          isBusy={busyId !== null}
          failure={sendFailure}
          onPick={(target) => void sendCharge(target)}
          newCostName={
            canAddCost(costFor) ? getPurchaseTitle(purchase, nameOf) : null
          }
          newCostNote={newCostNoteFor(costFor)}
          onNewCost={() => void sendNewCost(costFor)}
          onNone={() => {
            const itemId = costFor;
            setCostFor(null);
            void commit(itemId, spilledFor(itemId), null);
          }}
          onBack={() => {
            setCostFor(null);
            setIsPicking(true);
          }}
          onClose={() => setCostFor(null)}
        />
      )}
      {asking && (
        <CoverShortfallSheet
          name={nameOf(asking.envelopeId)}
          leftCents={asking.effect.leftCents}
          shortCents={asking.effect.shortCents}
          isBusy={busyId !== null}
          error={error}
          onChoose={(choice) => void cover(choice)}
          onClose={() => {
            setAsking(null);
            setError(null);
          }}
        />
      )}
    </div>
  );
}

export default NeedsHomeAssign;
