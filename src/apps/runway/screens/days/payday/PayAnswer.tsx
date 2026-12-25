import { useEffect, useEffectEvent, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import FoldedDateField from '@/components/FoldedDateField';
import InlineNotice from '@/components/InlineNotice';
import { MASK } from '@/components/SensitiveValue';
import RevealChip from '@/components/RevealChip';
import StepGuide from '@/components/StepGuide';
import { useAuth } from '@/hooks/useAuth';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { store, useAppSelector } from '@/store';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  formatCentsShort,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import PlanShareNote from '@apps/runway/components/PlanShareNote';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PayHoursField from '@apps/runway/components/PayHoursField';
import PayWorkingLine from '@apps/runway/components/PayWorkingLine';
import {
  CONFIRM_COVER_WORDS,
  CONFIRM_WORDS,
  PAY_MORE_WORDS,
  DEPOSIT_WORDS,
  PAYDAY_WORDS,
} from '@apps/runway/constants';
import { countUnresolvedHolds } from '@apps/runway/engine/confirm';
import { effectiveStance } from '@apps/runway/engine/stance';
import { describeDepositLinked } from '@apps/runway/engine/pairing';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { confirmDay } from '@apps/runway/store/actions/dayActions';
import { unlinkDeposit } from '@apps/runway/store/actions/purchaseActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectLinkedDeposit,
  selectResolvedPlan,
  selectStance,
  type DraftView,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents } from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { selectPayLineOn, toPayHours } from '@apps/runway/utils/payHours';
import { formatRange } from '@apps/runway/utils/rangeText';
import {
  createLedgerMemo,
  getPayPlanCents,
  isPayAwayDrop,
  previewConfirm,
  selectIsPayAway,
} from '@apps/runway/utils/savedPreview';

const readSaved = createLedgerMemo<ReturnType<typeof previewConfirm>>();

export interface LightPay {
  dayKey: string;
  cents: Cents;
  arrivedOn: number;
}

/** What the person has said about a pay, kept by the walk because confirming it takes this step away while the write is on its way. */
export interface KeptAnswer {
  dayKey: string;
  typed: string | null;
  arrivedOn: string;
  isDifferent: boolean;
  hours: string;
  /** The typed amount is the one the hours filled, so it stays behind the mask. */
  isFromHours: boolean;
  error: string | null;
}

interface QueuedTap {
  kind: 'answer' | 'place';
  step: string;
  cents: Cents | null;
}

interface PayAnswerProps {
  view: DraftView;
  /** The view is still the pay alone: nothing here may be saved from it, and only the pay shows. */
  isWorkingOut: boolean;
  today: number;
  kept: KeptAnswer | null;
  onKeep: (answer: KeptAnswer) => void;
  onLight: (light: LightPay) => void;
  /** More came in than planned: opens the sheet that places it. */
  onPlace: (pay: LightPay, view: DraftView, isTyped: boolean) => void;
  onConfirmed: () => void;
  /** Opens the page for a pay that never came. */
  onNotArrived: () => void;
  onExit?: () => void;
  exitLabel?: string;
  children: React.ReactNode;
}

function PayAnswer({
  view,
  isWorkingOut,
  today,
  kept,
  onKeep,
  onLight,
  onPlace,
  onConfirmed,
  onNotArrived,
  onExit,
  exitLabel,
  children,
}: PayAnswerProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden, toggle } = useValuesHidden();
  const { day, draft } = view;
  const deposit = useAppSelector((state) =>
    selectLinkedDeposit(state, day.dayKey),
  );
  const planStance = useAppSelector(selectStance);
  const isVarying = day.amount.lowCents !== day.amount.highCents;
  const [isDifferent, setIsDifferent] = useState(kept?.isDifferent ?? false);
  const [typed, setTyped] = useState<string | null>(kept?.typed ?? null);
  const [hours, setHours] = useState(kept?.hours ?? '');
  const [isFromHours, setIsFromHours] = useState(kept?.isFromHours ?? false);
  const payLine = useAppSelector((state) =>
    selectPayLineOn(state, day.payLineId, day.on),
  );
  const [arrivedOn, setArrivedOn] = useState(
    kept?.arrivedOn ?? toDateInputValue(today),
  );
  const [isSaving, setIsSaving] = useState(false);
  // A tap made while the split is still being worked out, run once it lands if it still means the same.
  const [queued, setQueued] = useState<QueuedTap | null>(null);
  const isHeldBusy = useSteadyBusy(queued !== null);
  const isAsking = isDifferent || isVarying || deposit !== null;
  const bankText =
    deposit === null ? '' : centsToInputValue(-deposit.amountCents);
  // A linked deposit wins over what the hours filled in.
  const isHoursAmount = isFromHours && deposit === null;
  const text = isFromHours && deposit !== null ? bankText : (typed ?? bankText);
  const arrivedCents = isAsking ? parseMoneyToCents(text) : draft.moneyCents;
  const hasAmount = arrivedCents !== null && arrivedCents > 0;
  const isLess = hasAmount && arrivedCents < draft.moneyCents;
  const isMore = hasAmount && arrivedCents > draft.moneyCents;
  // A figure filled in from the bank stays behind the mask; one that differs from the plan is never saved unseen.
  const isMasked =
    isHidden &&
    (isHoursAmount
      ? text !== ''
      : deposit !== null && (typed === null || isFromHours));
  const isAwaitingReveal = isMasked && arrivedCents !== draft.moneyCents;
  const date = fromDateInputValue(arrivedOn) ?? null;
  const hasHolds = !isWorkingOut && countUnresolvedHolds(draft) > 0;
  const money = (cents: Cents) => (isHidden ? null : formatCentsShort(cents));

  const ledger = useAppSelector((state) => state.runway);
  const balances = useAppSelector(selectBalances);
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const isLink = useAppSelector((state) => selectLevel(state) === 'link');
  const isPayAway = useAppSelector((state) =>
    selectIsPayAway(state, day.dayKey),
  );
  const stance = effectiveStance(planStance, day.stanceOverride);
  const getDrop = () => {
    const nothing = { planCents: 0, isAwayNoted: false };
    if (isWorkingOut || !isLink || !hasAmount) return nothing;
    if (isLess || isAwaitingReveal) return nothing;
    if (date === null || date > today || hasHolds) return nothing;
    const saved = readSaved(
      ledger,
      [day, stance, view.fingerprint, date, arrivedCents],
      () =>
        previewConfirm(store.getState(), {
          dayId: day.dayKey,
          day,
          draft,
          names: view.items,
          stance,
          fingerprint: view.fingerprint,
          arrivedOn: date,
          arrivedCents,
          note: null,
          edits: {},
        }),
    );
    const heldCents = saved.held.reduce((sum, entry) => sum + entry.cents, 0);
    return {
      planCents: getPayPlanCents(
        isLink,
        balances.freeToSpendCents,
        saved.freeAfterCents,
        heldCents,
      ),
      isAwayNoted: isPayAwayDrop(
        isPayAway,
        balances.freeToSpendCents,
        saved.freeAfterCents,
        heldCents,
      ),
    };
  };
  const { planCents, isAwayNoted } = getDrop();

  const keep = (error: string | null = null) =>
    onKeep({
      dayKey: day.dayKey,
      typed,
      arrivedOn,
      isDifferent,
      hours,
      isFromHours,
      error,
    });
  const sendTo = (open: (pay: LightPay) => void) => {
    if (isWorkingOut || arrivedCents === null || date === null) return;
    keep();
    open({ dayKey: day.dayKey, cents: arrivedCents, arrivedOn: date });
  };

  const confirm = async () => {
    if (isWorkingOut || !user) return;
    if (arrivedCents === null || date === null) return;
    keep();
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await confirmDay(user.uid, encryption, {
        day: {
          payLineId: day.payLineId,
          sourceId: day.sourceId,
          expectedOn: day.on,
        },
        draft,
        names: view.items,
        stance,
        fingerprint: view.fingerprint,
        overrideFingerprint: view.overrideFingerprint,
        arrivedOn: date,
        arrivedCents,
        note: null,
        edits: {},
        lineNotes: {},
        coverCents: 0,
      });
      setIsSaving(false);
      onConfirmed();
    } catch (confirmError) {
      const message = isOfflineFailure(confirmError)
        ? CONFIRM_WORDS.offline
        : getErrorMessage(
            confirmError,
            'This did not confirm. Nothing was changed.',
          );
      keep(message);
      addToast({
        title: CONFIRM_WORDS.failedTitle,
        description: message,
        type: 'error',
      });
      setIsSaving(false);
    }
  };

  const notThis = async () => {
    if (!user || !deposit) return;
    setQueued(null);
    try {
      await unlinkDeposit(
        user.uid,
        await getRunwayEncryption(user.uid),
        deposit,
        describeDepositLinked(deposit, day.on, true),
      );
      setTyped(null);
      setIsFromHours(false);
      setHours('');
      addToast({ title: DEPOSIT_WORDS.unlinked, type: 'success' });
    } catch (unlinkError) {
      addToast({
        title: PAYDAY_WORDS.notThisFailed,
        description: getErrorMessage(unlinkError, DEPOSIT_WORDS.unlinkFailed),
        type: 'error',
      });
    }
  };

  const getPrimary = () => {
    const isDisabled = isSaving || hasHolds || date === null || date > today;
    if (!isAsking)
      return {
        step: 'here',
        label: PAYDAY_WORDS.allHere(money(draft.moneyCents)),
        onClick: () => void confirm(),
        isDisabled,
      };
    if (isAwaitingReveal)
      return {
        step: 'show',
        label: CONFIRM_COVER_WORDS.show,
        onClick: toggle,
        isShow: true,
        isDisabled: false,
      };
    if (isLess)
      return {
        step: 'less',
        label: PAYDAY_WORDS.lessNext,
        onClick: () => sendTo(onLight),
        isDisabled,
      };
    return {
      step: 'confirm',
      label: PAYDAY_WORDS.confirm(
        arrivedCents === null ? null : money(arrivedCents),
      ),
      onClick: () => void confirm(),
      isDisabled: isDisabled || !hasAmount,
    };
  };

  const note = kept?.error ?? (hasHolds ? CONFIRM_WORDS.holds : null);
  const primary = getPrimary();
  const placeIt = () =>
    sendTo((pay) => onPlace(pay, view, typed !== null && !isFromHours));
  const tap = (kind: 'answer' | 'place', act: () => void) => () => {
    if (queued !== null) return;
    if (isWorkingOut)
      setQueued({ kind, step: primary.step, cents: arrivedCents });
    else act();
  };
  const runQueued = useEffectEvent(() => {
    setQueued(null);
    if (queued?.step !== primary.step || queued.cents !== arrivedCents) return;
    if (queued.kind === 'place') placeIt();
    else if (!primary.isShow && !primary.isDisabled) primary.onClick();
  });
  useEffect(() => {
    if (isWorkingOut || queued === null) return;
    const timer = window.setTimeout(runQueued, 0);
    return () => window.clearTimeout(timer);
  }, [isWorkingOut, queued]);
  const isBusyShown = (kind: 'answer' | 'place') =>
    queued?.kind === kind || (isSaving && isHeldBusy && kind === 'answer');
  const spinner = (
    <LoaderCircle
      className='size-4 shrink-0 animate-spin motion-reduce:[animation-duration:2.5s]'
      aria-hidden='true'
    />
  );
  const primaryButton = (
    <>
      <Button
        type='button'
        className='h-auto min-h-11 w-full gap-2 whitespace-normal'
        disabled={primary.isDisabled}
        onClick={
          primary.isShow ? primary.onClick : tap('answer', primary.onClick)
        }
      >
        {isBusyShown('answer') && spinner}
        {primary.label}
      </Button>
      {isAsking && !hasAmount && !isAwaitingReveal && (
        <div className='text-center'>
          <p className='text-muted-foreground text-sm'>
            {CONFIRM_WORDS.needsAmount}
          </p>
          <Button
            type='button'
            variant='link'
            className='min-h-10'
            disabled={isSaving}
            onClick={() => {
              setQueued(null);
              onNotArrived();
            }}
          >
            {PAY_MORE_WORDS.withoutSub}
          </Button>
        </div>
      )}
    </>
  );

  const dateField = (
    <FoldedDateField
      label={PAYDAY_WORDS.arrivedOn}
      value={arrivedOn}
      onChange={(value) => {
        setQueued(null);
        setArrivedOn(value);
      }}
      todayValue={toDateInputValue(today)}
      max={toDateInputValue(today)}
      disabled={isSaving}
    />
  );

  return (
    <StepGuide
      title={
        <MaskedText>
          {isVarying && deposit === null
            ? PAYDAY_WORDS.payFrom(day.sourceName ?? day.payLineName)
            : PAYDAY_WORDS.payTitle(
                formatCentsShort(draft.moneyCents),
                day.sourceName ?? day.payLineName,
              )}
        </MaskedText>
      }
    >
      <div className='space-y-3'>
        {children}
        {!isAsking && primaryButton}
        {isAsking ? (
          <div className='space-y-3'>
            <PayHoursField
              pay={deposit === null ? toPayHours(payLine) : null}
              hours={hours}
              onHours={(worked, amount) => {
                setQueued(null);
                setHours(worked);
                setTyped(amount);
                setIsFromHours(true);
              }}
              isDisabled={isSaving}
            >
              {(isByHours) => (
                <AmountHero
                  label={PAYDAY_WORDS.howMuch}
                  value={isMasked ? '' : text}
                  emptyText={isMasked ? MASK : undefined}
                  onChange={(amount) => {
                    setQueued(null);
                    setTyped(amount);
                    setIsFromHours(false);
                    setHours('');
                  }}
                  focusOnOpen={isDifferent && typed === null && !isByHours}
                  disabled={isSaving}
                  hint={
                    deposit !== null ? (
                      PAYDAY_WORDS.fromBank
                    ) : isVarying ? (
                      <MaskedText>
                        {PAYDAY_WORDS.usually(formatRange(day.amount))}
                      </MaskedText>
                    ) : undefined
                  }
                />
              )}
            </PayHoursField>
            {deposit !== null && (
              <div className='flex justify-center'>
                <RevealChip onClick={() => void notThis()}>
                  {PAYDAY_WORDS.notThis}
                </RevealChip>
              </div>
            )}
            {isMore && !isAwaitingReveal && (
              <InlineNotice
                tone='success'
                title={
                  isHidden ? undefined : (
                    <MaskedText>
                      {PAYDAY_WORDS.moreTitle(
                        formatCents(arrivedCents - draft.moneyCents),
                      )}
                    </MaskedText>
                  )
                }
              >
                <p>{PAYDAY_WORDS.moreBody}</p>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  className='mt-2 min-h-10 gap-2'
                  onClick={tap('place', placeIt)}
                >
                  {isBusyShown('place') && spinner}
                  {PAYDAY_WORDS.placeIt}
                </Button>
              </InlineNotice>
            )}
            {dateField}
            {primaryButton}
          </div>
        ) : (
          <Button
            type='button'
            variant='secondary'
            className='min-h-11 w-full'
            disabled={isSaving}
            onClick={() => {
              setQueued(null);
              setIsDifferent(true);
            }}
          >
            {PAYDAY_WORDS.different}
          </Button>
        )}
        {isWorkingOut ? (
          <PayWorkingLine />
        ) : (
          <>
            <PlanShareNote
              planCents={planCents}
              isOneTime={getOneTimePayIds(plan).has(day.payLineId)}
              isUnmatched={isAwayNoted}
              className='flex justify-center text-center'
            />
            {!isAsking && dateField}
            {note && (
              <p role='alert' className='text-sm'>
                {note}
              </p>
            )}
            {onExit && (
              <Button
                type='button'
                variant='tertiary'
                className='min-h-10 w-full'
                onClick={onExit}
              >
                {exitLabel}
              </Button>
            )}
          </>
        )}
      </div>
    </StepGuide>
  );
}

export default PayAnswer;
