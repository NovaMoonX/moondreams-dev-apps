import { useRef, useState, type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Eye, Ruler, Scale } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import AppToggle from '@/components/AppToggle';
import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import DateInput from '@/components/DateInput';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import RevealChip from '@/components/RevealChip';
import SettingsRow from '@/components/SettingsRow';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatList } from '@/utils/formatUtils';
import { generateUuid } from '@/utils/idUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CONVERT_WORDS,
  GOAL_DATE_WORDS,
  FORM_FLOW_WORDS,
  LOOKAHEAD_MONTHS,
  MAX_PURCHASE_CENTS,
  ITEM_TILE_WORDS,
} from '@apps/runway/constants';
import {
  getBillMonthlyCents,
  getEnvelopeBillCents,
  isReachedAtOnce,
  toBillPayload,
  toBillSchedule,
  toEnvelopePayload,
  toEnvelopePayloadFromBill,
  toGoalPayload,
  toGoalPayloadFromHorizon,
  toHorizonPayload,
  type BillFrequency,
  type ConvertKind,
} from '@apps/runway/engine/convertItem';
import { addUtcMonths } from '@apps/runway/engine/dates';
import { getLastGoalDate } from '@apps/runway/engine/goalTimeline';
import { useConvertItemToast } from '@apps/runway/hooks/useConvertItemToast';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useRuleNames } from '@apps/runway/hooks/useRuleNames';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  convertItem,
  type ConvertItemInput,
} from '@apps/runway/store/actions/convertActions';
import { newTransferMoveId } from '@apps/runway/store/actions/transferActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectEnvelopes,
  selectResolvedPlan,
  selectRules,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  BillSealed,
  Cents,
  DateOnly,
  EnvelopeSealed,
  GoalSealed,
  HorizonSealed,
} from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { setRulesLanding } from '@apps/runway/utils/rulesLanding';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

export type ConvertSource =
  | { kind: 'envelope'; payload: EnvelopeSealed }
  | { kind: 'goal'; payload: GoalSealed }
  | { kind: 'bill'; payload: BillSealed }
  /** An event's costs come to `totalCents`, which is what a goal made from it aims at. */
  | { kind: 'horizon'; payload: HorizonSealed; totalCents: Cents };

const getDefaultCents = (source: ConvertSource, to: ConvertKind) => {
  if (source.kind === 'envelope') {
    return to === 'bill'
      ? getEnvelopeBillCents(source.payload)
      : source.payload.maxCents;
  }
  if (source.kind === 'bill') return getBillMonthlyCents(source.payload);
  return source.kind === 'goal'
    ? source.payload.targetCents
    : source.totalCents;
};

const getDefaultDay = (source: ConvertSource): DateOnly | null => {
  if (source.kind === 'goal') return source.payload.targetDate;
  return source.kind === 'horizon' ? source.payload.happensOn : null;
};

/** What the sheet's action says for the kind it makes. */
const ACTION_WORDS: Record<ConvertKind, string> = {
  goal: CONVERT_WORDS.toGoal,
  envelope: CONVERT_WORDS.toEnvelope,
  bill: CONVERT_WORDS.toBill,
  horizon: CONVERT_WORDS.toEvent,
};

interface ConvertItemViewProps {
  itemId: string;
  source: ConvertSource;
  /** The kind it becomes; an envelope or goal can become either of two. */
  to: ConvertKind;
  /** What the item holds, as the sheet reads it. */
  heldCents: Cents;
  isPinned: boolean;
  /** Planned changes ahead on the item, which stay with the closed one. */
  plannedCount: number;
  today: number;
  onBack: () => void;
  onClose: () => void;
  /** Opens the view that sets what it holds, the fix for an item that is over. */
  onSetHeld: () => void;
  /** Filled with this view's guarded close while it is open, for the sheet's own close. */
  closeRef: RefObject<(() => void) | null>;
}

/** The view an item's sheet swaps in to make it another kind: what is asked (a goal's target, a bill's due date), what changes, and the shop rules that will need a new envelope. */
function ConvertItemView({
  itemId,
  source,
  to,
  heldCents,
  isPinned,
  plannedCount,
  today,
  onBack,
  onClose,
  onSetHeld,
  closeRef,
}: ConvertItemViewProps) {
  const { user } = useAuth();
  const { isHidden, toggle: showAmounts } = useValuesHidden();
  const { announce, undo } = useConvertItemToast();
  const { openView } = useRunwayUrlState();
  const level = useAppSelector(selectLevel);
  const accounts = useAppSelector(selectAccounts);
  const rules = useAppSelector(selectRules);
  const { describe } = useRuleNames();
  const mask = useMaskedText();
  const [moveId] = useState(newTransferMoveId);
  const [newItemId] = useState(generateUuid);
  const [costId] = useState(generateUuid);
  const [amount, setAmount] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<BillFrequency>('monthly');
  const [isLimited, setIsLimited] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty =
    amount !== null || date !== null || frequency !== 'monthly' || !isLimited;
  const requestBack = useDiscardGuard({
    isDirty,
    isBusy: isSaving,
    onClose: onBack,
  });

  useDiscardGuard({ isDirty, isBusy: isSaving, onClose, closeRef });

  const name = source.payload.name;

  const isFromEnvelope = source.kind === 'envelope';
  const asksAmount = !(source.kind === 'goal' && to === 'envelope');
  const goalTargetCents =
    source.kind === 'goal' &&
    to === 'envelope' &&
    source.payload.targetCents > 0
      ? source.payload.targetCents
      : null;
  const stopsAtTarget = goalTargetCents !== null && isLimited;
  const hasDate = to === 'goal' || to === 'bill' || to === 'horizon';
  const isDateRequired = to === 'bill' || to === 'horizon';
  const lastDate =
    to === 'goal'
      ? getLastGoalDate(today)
      : addUtcMonths(today, LOOKAHEAD_MONTHS);
  const defaultCents = getDefaultCents(source, to);
  const amountValue =
    amount ?? (defaultCents ? centsToInputValue(defaultCents) : '');
  const parsedTarget = parseMoneyToCents(amountValue);
  const targetCents =
    parsedTarget !== null &&
    parsedTarget > 0 &&
    parsedTarget <= MAX_PURCHASE_CENTS
      ? parsedTarget
      : null;
  const defaultDay = getDefaultDay(source);
  const dateValue =
    date ??
    (defaultDay !== null && defaultDay >= today && defaultDay <= lastDate
      ? toDateInputValue(defaultDay)
      : '');
  const targetDate =
    dateValue === '' ? null : (fromDateInputValue(dateValue) ?? null);
  const isDateBad = dateValue !== '' && targetDate === null;
  const payLines = useAppSelector((state) => selectResolvedPlan(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const openDays = useAppSelector((state) => state.runway.days);
  const pairingNames = payLines.flatMap(({ payLines: lines }) =>
    lines
      .filter(({ version }) =>
        version.payload.pairings.some((pair) => pair.targetItemId === itemId),
      )
      .map(({ version }) => version.payload.name),
  );
  const spillNames = isFromEnvelope
    ? envelopes
        .filter(({ version }) => version.payload.spillTo.includes(itemId))
        .map(({ version }) => version.payload.name)
    : [];
  const dayOverrideCount = openDays.filter(
    ({ expectedOn, confirmedAt, override }) =>
      expectedOn >= today &&
      confirmedAt === null &&
      (override.pairings?.some((pair) => pair.targetItemId === itemId) ===
        true ||
        itemId in override.holdResolutions ||
        itemId in override.payloads ||
        itemId in override.billCents ||
        (override.horizonCents !== null && itemId in override.horizonCents)),
  ).length;
  const heldRules =
    isFromEnvelope && level === 'link'
      ? rules.filter((rule) => rule.target === itemId)
      : [];

  const getDateBlocker = () => {
    if (!hasDate) return null;
    if (isDateRequired && dateValue === '') {
      return to === 'bill'
        ? CONVERT_WORDS.needsDueDate
        : CONVERT_WORDS.needsDate;
    }
    if (isDateBad) return FORM_FLOW_WORDS.pastDay;
    if (targetDate !== null && targetDate > lastDate) {
      return to === 'goal'
        ? GOAL_DATE_WORDS.tooFar
        : CONVERT_WORDS.farDay(LOOKAHEAD_MONTHS);
    }
    if (targetDate !== null && targetDate < today) {
      return FORM_FLOW_WORDS.pastDay;
    }
    return null;
  };
  const getBlocker = () => {
    if (isHidden) return CONVERT_WORDS.showToConvert;
    if (heldCents < 0) return CONVERT_WORDS.blockedOver;
    const amountBlocker =
      asksAmount && targetCents === null ? FORM_FLOW_WORDS.badAmount : null;
    const dateBlocker = getDateBlocker();
    return to === 'bill'
      ? (dateBlocker ?? amountBlocker)
      : (amountBlocker ?? dateBlocker);
  };
  const blocker = getBlocker();
  const isReached =
    to === 'goal' &&
    !isHidden &&
    targetCents !== null &&
    isReachedAtOnce(targetCents, heldCents);

  const getCarriedParts = () => {
    if (source.kind === 'envelope') {
      return [
        ...(to === 'bill' ? [CONVERT_WORDS.fundingRule] : []),
        ...(source.payload.maxCents === null ? [] : [CONVERT_WORDS.limit]),
        ...(source.payload.spillTo.length === 0
          ? []
          : [CONVERT_WORDS.overflow]),
        ...(to === 'bill' && (source.payload.extras ?? []).length > 0
          ? [CONVERT_WORDS.extras]
          : []),
        ...(isPinned ? [CONVERT_WORDS.homePin] : []),
      ];
    }
    if (source.kind === 'bill') {
      return [
        CONVERT_WORDS.dueDatesAhead,
        ...(source.payload.paysItself === true ? [CONVERT_WORDS.learned] : []),
        ...((source.payload.paidByCardId ?? null) === null
          ? []
          : [CONVERT_WORDS.card]),
      ];
    }
    if (source.kind === 'horizon') {
      return [
        ...(source.payload.costs.length > 1
          ? [CONVERT_WORDS.separateCosts]
          : []),
        ...(source.payload.happensUntil === null
          ? []
          : [CONVERT_WORDS.dateRange]),
        CONVERT_WORDS.restFrom,
      ];
    }
    if (to === 'horizon') {
      return [
        CONVERT_WORDS.fundingRule,
        ...((source.payload.extras ?? []).length > 0
          ? [CONVERT_WORDS.extras]
          : []),
        ...(source.payload.groupId === null ? [] : [CONVERT_WORDS.group]),
      ];
    }
    if (stopsAtTarget) {
      return source.payload.targetDate === null ? [] : [CONVERT_WORDS.dateOnly];
    }
    return [
      source.payload.targetDate === null
        ? CONVERT_WORDS.targetOnly
        : CONVERT_WORDS.targetAndDate,
    ];
  };
  const carriedParts = getCarriedParts();
  const lines = [
    ...(heldRules.length === 0 || (to !== 'goal' && to !== 'bill')
      ? []
      : [CONVERT_WORDS.rulesPause(heldRules.map((rule) => describe(rule)))]),
    ...(carriedParts.length === 0
      ? []
      : [CONVERT_WORDS.wontCarry(formatList(carriedParts))]),
    ...(source.kind === 'goal' &&
    source.payload.state === 'paused' &&
    to === 'envelope'
      ? [CONVERT_WORDS.paused]
      : []),
    ...(plannedCount > 0 ? [CONVERT_WORDS.plannedAhead(plannedCount)] : []),
    ...(pairingNames.length === 0
      ? []
      : [CONVERT_WORDS.payWontCarry(formatList(pairingNames))]),
    ...(dayOverrideCount > 0
      ? [CONVERT_WORDS.daysWontCarry(dayOverrideCount)]
      : []),
    ...(spillNames.length === 0
      ? []
      : [CONVERT_WORDS.spillWontCarry(spillNames)]),
    // While hidden one sentence stands for both, so it never tells an empty or negative balance apart.
    isHidden || heldCents > 0
      ? CONVERT_WORDS.moneyStays(formatCents(Math.max(heldCents, 0)))
      : CONVERT_WORDS.historyStays,
  ];

  const toInput = (base: {
    moveId: string;
    newItemId: string;
    itemId: string;
    name: string;
    heldCents: Cents;
    accountIds: string[];
  }): ConvertItemInput => {
    const cents = targetCents ?? 0;
    if (source.kind === 'envelope' && to === 'bill') {
      return {
        ...base,
        from: 'envelope',
        to: 'bill',
        payload: toBillPayload(source.payload, {
          amount: { lowCents: cents, highCents: cents },
          schedule: toBillSchedule(frequency, targetDate ?? today),
        }),
      };
    }
    if (source.kind === 'envelope') {
      return {
        ...base,
        from: 'envelope',
        to: 'goal',
        payload: toGoalPayload(source.payload, {
          targetCents: cents,
          targetDate,
        }),
      };
    }
    if (source.kind === 'bill') {
      return {
        ...base,
        from: 'bill',
        to: 'envelope',
        payload: toEnvelopePayloadFromBill(source.payload, {
          monthlyCents: cents,
        }),
      };
    }
    if (source.kind === 'horizon') {
      return {
        ...base,
        from: 'horizon',
        to: 'goal',
        payload: toGoalPayloadFromHorizon(source.payload, {
          targetCents: cents,
          targetDate,
        }),
      };
    }
    if (to === 'horizon') {
      return {
        ...base,
        from: 'goal',
        to: 'horizon',
        payload: toHorizonPayload(source.payload, {
          happensOn: targetDate ?? today,
          cents,
          costId,
        }),
      };
    }
    return {
      ...base,
      from: 'goal',
      to: 'envelope',
      payload: toEnvelopePayload(source.payload, {
        maxCents: stopsAtTarget ? goalTargetCents : null,
      }),
    };
  };

  const convert = async () => {
    if (isSavingRef.current || !user || blocker !== null) return;
    if (!navigator.onLine) {
      setError(CONVERT_WORDS.offline);
      return;
    }
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const written = await convertItem(
        user.uid,
        encryption,
        toInput({
          moveId,
          newItemId,
          itemId,
          name,
          heldCents,
          accountIds: accounts.map((account) => account.id),
        }),
      );
      onClose();
      if (heldRules.length === 0) {
        announce(written);
        return;
      }
      setRulesLanding({
        name,
        ruleIds: heldRules.map((rule) => rule.id),
        undo: () => undo(written),
      });
      openView('rules');
    } catch (saveError) {
      setError(
        isOfflineFailure(saveError)
          ? CONVERT_WORDS.offline
          : getErrorMessage(saveError, CONVERT_WORDS.failed),
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const action = ACTION_WORDS[to];
  const getAmountLabel = () => {
    if (to === 'bill') return CONVERT_WORDS.howMuch;
    if (to === 'envelope') return CONVERT_WORDS.monthly;
    if (to === 'horizon') return CONVERT_WORDS.cost;
    return source.kind === 'horizon'
      ? CONVERT_WORDS.goalAmount
      : CONVERT_WORDS.target;
  };
  const amountAsk = !isHidden && asksAmount && (
    <AmountHero
      label={getAmountLabel()}
      value={amountValue}
      onChange={setAmount}
      disabled={isSaving}
    />
  );
  const dateCaption =
    to === 'bill'
      ? CONVERT_WORDS.whenDue
      : to === 'horizon'
        ? CONVERT_WORDS.whenIs
        : CONVERT_WORDS.byWhen;
  const dateAsk = hasDate && (
    <ActionSection caption={dateCaption}>
      <div className='space-y-3'>
        <DateInput
          variant='outline'
          aria-label={dateCaption}
          min={toDateInputValue(today)}
          max={toDateInputValue(lastDate)}
          value={dateValue}
          onChange={(event) => setDate(event.target.value)}
          disabled={isSaving}
        />
        {!isDateRequired && dateValue !== '' && (
          <div>
            <RevealChip onClick={() => setDate('')}>
              {CONVERT_WORDS.noDate}
            </RevealChip>
          </div>
        )}
      </div>
    </ActionSection>
  );
  const frequencyAsk = to === 'bill' && (
    <ActionSection caption={CONVERT_WORDS.howOften}>
      <PillGroup
        label={CONVERT_WORDS.howOften}
        options={CONVERT_WORDS.frequencies}
        value={frequency}
        onChange={(value) => !isSaving && setFrequency(value)}
      />
    </ActionSection>
  );

  const stopAtAsk = goalTargetCents !== null && (
    <ul className='border-border rounded-2xl border px-3'>
      <SettingsRow
        icon={<Ruler className='size-5' />}
        title={mask(CONVERT_WORDS.stopAt(formatCents(goalTargetCents)))}
        control={
          <AppToggle
            aria-label={mask(
              CONVERT_WORDS.stopAt(formatCents(goalTargetCents)),
            )}
            checked={isLimited}
            onCheckedChange={setIsLimited}
            disabled={isSaving}
          />
        }
      />
    </ul>
  );

  return (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={requestBack} />
      <ActionTitle>{action}</ActionTitle>
      {!isHidden && heldCents < 0 && (
        <ActionRow
          icon={<Scale />}
          label={ITEM_TILE_WORDS.setAmount}
          subtitle={CONVERT_WORDS.blockedOver}
          hasChevron
          onClick={onSetHeld}
        />
      )}
      {isHidden && (
        <Button
          type='button'
          variant='secondary'
          className='text-foreground! relative h-auto min-h-11 w-full justify-between rounded-2xl px-3! py-2 font-normal'
          onClick={showAmounts}
        >
          <span>{CONVERT_WORDS.showAmounts}</span>
          <Eye className='text-muted-foreground h-5 w-5' aria-hidden='true' />
        </Button>
      )}
      {to === 'bill' ? (
        <>
          {dateAsk}
          {frequencyAsk}
          {amountAsk}
        </>
      ) : (
        <>
          {amountAsk}
          {stopAtAsk}
          {isReached && (
            <InlineNotice tone='info'>
              {CONVERT_WORDS.reachedAtOnce(name)}
            </InlineNotice>
          )}
          {dateAsk}
        </>
      )}
      <ActionSection caption={CONVERT_WORDS.changesHeading}>
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {lines.map((line) => (
            <li key={line} className='px-3 py-2 text-sm'>
              <MaskedText>{line}</MaskedText>
            </li>
          ))}
        </ul>
      </ActionSection>
      <ModalFooterActions
        note={error ?? (!isHidden && heldCents < 0 ? null : blocker)}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={requestBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void convert()}
          >
            {action}
          </Button>
        }
      />
    </div>
  );
}

export default ConvertItemView;
