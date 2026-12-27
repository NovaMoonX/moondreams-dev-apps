import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { toAddedChange } from '@apps/runway/store/selectors/previewSelectors';
import { useGoalPaces } from '@apps/runway/hooks/useGoalPaces';
import { useWalkedGoalPace } from '@apps/runway/hooks/useWalkedGoalPace';
import {
  getGoalPaceFunding,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import { readReachLine } from '@apps/runway/utils/walkedPace';
import { generateUuid } from '@/utils/idUtils';
import EffectPreview from '@apps/runway/components/EffectPreview';
import AvailableAmountChip from '@/components/AvailableAmountChip';
import { useMemo, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';

import AmountField from '@/components/AmountField';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import FormSheet from '@/components/FormSheet';
import SuggestionChips from '@/components/SuggestionChips';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import RevealChip from '@/components/RevealChip';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import HelpTip from '@/components/HelpTip';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import {
  useQuestionFlow,
  type QuestionControls,
  type QuestionStep,
} from '@/hooks/useQuestionFlow';
import { useAuth } from '@/hooks/useAuth';
import { clearFormDraft } from '@lib/app/formDrafts';
import { store, useAppSelector } from '@/store';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getEventLink } from '@apps/runway/utils/eventLink';
import { getOpenQuickPicks } from '@apps/runway/utils/quickPicks';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import AccountPicker from '@apps/runway/components/AccountPicker';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import {
  selectAccounts,
  selectAllHorizonItems,
  selectResolvedPlan,
  selectHeldByItem,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import {
  centsToInputValue,
  parseMoneyToCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  ACCOUNT_WORDS,
  CHANGE_WORDS,
  FORM_DRAFT_PREFIX,
  HOLDS_PROMPT_WORDS,
  EDIT_PAGE_WORDS,
  FORM_FLOW_WORDS,
  CALENDAR_PERIOD_UNITS,
  HOW_OFTEN_WORDS,
  GOAL_DATE_WORDS,
  PACE_WORDS,
  MAX_EMOJI_LENGTH,
  GOAL_QUICK_PICKS,
  QUICK_PICK_COUNT,
  QUICK_PICK_FILLER_WORDS,
  MAX_NAME_LENGTH,
  PRIORITIES,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  PART_OF_WORDS,
} from '@apps/runway/constants';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { createGoal } from '@apps/runway/store/actions/itemActions';
import {
  fundingFieldChecks,
  isNullableOneOf,
  isNullableText,
  isPickOrCreate,
  isText,
  readDraftFields,
  readKeptWithChange,
  withDraftDefaults,
} from '@apps/runway/forms/draftParse';
import type { DraftSink } from '@apps/runway/forms/draftSink';
import {
  buildExtras,
  buildExtrasSteps,
  getExtrasBlocker,
  INITIAL_EXTRAS_FORM,
  isExtrasAnswer,
  toExtrasForm,
  withExtrasDefault,
  type ExtrasFormData,
} from '@apps/runway/forms/extrasFlow';
import {
  withStartOver,
  type StartOverProps,
} from '@apps/runway/forms/withStartOver';
import EmojiField from '@/components/EmojiField';
import { recordHolding } from '@apps/runway/store/actions/moveActions';
import { getAmountToReach, getPace } from '@apps/runway/engine/pace';
import { extendComingDays } from '@apps/runway/engine/comingDays';
import { getLastGoalDate } from '@apps/runway/engine/goalTimeline';
import { getNextTierRank } from '@apps/runway/engine/priorities';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import ChangeReason from '@apps/runway/components/ChangeReason';
import BackLink from '@/components/BackLink';
import QuickChange from '@apps/runway/components/QuickChange';
import type {
  FormSubpage,
  RenderFormPage,
} from '@apps/runway/forms/edit/EditPageParts';
import { EditShell } from '@apps/runway/forms/edit/EditPageParts';
import { useKeptInDraft } from '@apps/runway/forms/edit/useKeptInDraft';
import ChangeSection from '@apps/runway/components/ChangeSection';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import {
  useChangeStart,
  useDayEditing,
  useFollowingData,
  usePayloadOn,
} from '@apps/runway/forms/useStartFields';
import {
  DATA_GROUPS,
  getPayloadKeys,
  holdUntouched,
  withFields,
} from '@apps/runway/utils/startFields';
import { getStartOn } from '@apps/runway/utils/fromWhen';
import { useChangeFlow } from '@apps/runway/forms/useChangeFlow';
import {
  NEW_GROUP_ID,
  getGroupChoices,
  resolveGroupChoice,
} from '@apps/runway/utils/groupChoice';
import {
  buildFundingRule,
  buildFundingSteps,
  getFundingBlocker,
  INITIAL_FUNDING_FORM,
  toFundingForm,
  type FundingFormData,
} from '@apps/runway/forms/fundingFlow';
import {
  selectComingDays,
  selectEnvelopes,
  selectBills,
  selectGoals,
  selectGroups,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, GoalSealed, Priority } from '@apps/runway/types';
import { maskSummaries } from '@apps/runway/utils/maskSummaries';
import { describeFundingShort } from '@apps/runway/utils/fundingText';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import DateInput from '@/components/DateInput';

const NO_ACCOUNT_VALUE = 'none';

interface GoalFormData extends FundingFormData, ExtrasFormData {
  name: string;
  priority: Priority | null;
  target: string;
  /** Null until the person adds a date. */
  date: string | null;
  /** What is in it now, as typed; empty is $0. */
  current: string;
  /** Null until the person adds one. */
  emoji: string | null;
  /** An existing group's id, `NEW_CHOICE` while naming one, or '' for none. */
  group: { choice: string; newText: string };
  /** The open account whose money waits here, asked only when a goal is added; null is not chosen. */
  keptInAccountId: string | null;
}

const parseGoalDraftFields = (stored: unknown) =>
  readDraftFields<GoalFormData>(
    withDraftDefaults(withExtrasDefault(stored), {
      pay: null,
      keptInAccountId: null,
    }),
    {
      ...fundingFieldChecks,
      name: isText,
      priority: isNullableOneOf(PRIORITIES),
      target: isText,
      date: isNullableText,
      current: isText,
      emoji: isNullableText,
      group: isPickOrCreate,
      keptInAccountId: isNullableText,
      extras: isExtrasAnswer,
    },
  );

const parseGoalDraft = (stored: unknown) =>
  readKeptWithChange(stored, parseGoalDraftFields);

interface GoalFormProps {
  page?: RenderFormPage;
  subpage?: FormSubpage;
  isOpen: boolean;
  onClose: () => void;
  /** Where Cancel and Discard go, when that is not where a save goes (back to the sheet the form came from). */
  onCancel?: () => void;
  title: string;
  /** The goal to change; its saved values start the form and a save adds a version from a date. */
  editing?: { itemId: string; payload: GoalSealed };
  /** The income day whose screen opened the edit; "this income day" then means it. */
  presetDayKey?: string;
  /** The open event a change from here is part of when the form opens. */
  presetEventId?: string;
  /** The change is for a later day: its "When it starts" opens on that question. */
  planAhead?: 'date' | 'stretch';
  /** A later day a new goal starts taking money; it is listed from today and gets its funding from this day. */
  startsOn?: DateOnly;
  /** The open event a new goal (or its later start) is part of. */
  eventId?: string;
  /** A question to open first when changing a goal ("target", "amount"); every answer starts folded otherwise. */
  openStep?: GoalStepId | null;
  /** Hands the built goal over instead of writing it, for a person who has no plan yet. */
  draft?: DraftSink<GoalSealed>;
  /** A group the new goal starts in, already answered (the add action on a group's sheet). */
  presetGroupId?: string;
  preset?: { name: string; priority: Priority; emoji: string | null };
}

export type GoalStepId =
  | 'name'
  | 'target'
  | 'current'
  | 'byWhen'
  | 'often'
  | 'amount'
  | 'cadence'
  | 'group'
  | 'priority'
  | 'extras'
  | 'keptIn'
  | 'emoji';

const priorityOptions = PRIORITIES.map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
  detail: PRIORITY_MEANINGS[value],
  icon: <PriorityMark kind={value} size='small' />,
}));

const EMPTY_GOAL: GoalSealed = {
  name: '',
  emoji: null,
  priority: 'should',
  orderIndex: 0,
  targetCents: 0,
  targetDate: null,
  funding: {
    amount: { kind: 'exact', cents: 0 },
    cadence: { kind: 'everyIncomeDay' },
  },
  state: 'active',
  groupId: null,
};

const getEditingData = (payload: GoalSealed): GoalFormData => ({
  ...toFundingForm(payload.funding),
  name: payload.name,
  priority: payload.priority,
  target: centsToInputValue(payload.targetCents),
  date:
    payload.targetDate === null ? null : toDateInputValue(payload.targetDate),
  current: '',
  emoji: payload.emoji,
  group: { choice: payload.groupId ?? '', newText: '' },
  keptInAccountId: null,
  ...toExtrasForm(payload),
});

const INITIAL_DATA: GoalFormData = {
  ...INITIAL_FUNDING_FORM,
  name: '',
  priority: 'should',
  target: '',
  date: null,
  current: '',
  emoji: null,
  group: { choice: '', newText: '' },
  keptInAccountId: null,
  ...INITIAL_EXTRAS_FORM,
};

const getBlocker = (
  data: GoalFormData,
  targetCents: number | null,
  hasDays: boolean,
  today: number,
) => {
  if (data.group.choice === NEW_CHOICE && data.group.newText.trim() === '')
    return FORM_FLOW_WORDS.nameGroup;
  if (data.name.trim() === '') return 'Name the goal.';
  if (data.priority === null) return 'Pick how much it matters.';
  if (targetCents === null || targetCents <= 0)
    return 'Enter how much you are saving toward.';
  if (data.current.trim() !== '' && parseMoneyToCents(data.current) === null)
    return FORM_FLOW_WORDS.badAmount;
  if (data.date !== null) {
    const date = fromDateInputValue(data.date);
    if (date === undefined || date < today)
      return 'Pick a date that has not passed, or remove it.';
    if (date > getLastGoalDate(today)) return GOAL_DATE_WORDS.tooFar;
  }
  return getFundingBlocker(data, hasDays);
};

/** The reviewed rows with how much it matters right under the name. */
const liftPriority = (steps: QuestionStep[]) => {
  const priority = steps.filter(({ id }) => id === 'priority');
  const rest = steps.filter(({ id }) => id !== 'priority');
  return [...rest.slice(0, 1), ...priority, ...rest.slice(1)];
};

function GoalFormBody({
  onStartOver,
  isOpen,
  onClose,
  onCancel,
  title,
  editing: saved,
  presetDayKey,
  presetEventId,
  planAhead,
  startsOn,
  eventId,
  openStep = null,
  page,
  subpage,
  draft,
  presetGroupId,
  preset,
}: GoalFormProps & StartOverProps) {
  const { editing, own: dayOwn } = useDayEditing(saved, presetDayKey);
  const { user } = useAuth();
  const today = todayAsUtcDate();
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const planItems = useAppSelector((state) => state.runway.items);
  const planVersions = useAppSelector((state) => state.runway.versions);
  const resolvedPlan = useAppSelector((state) =>
    selectResolvedPlan(state, today),
  );
  const goals = useAppSelector((state) => selectGoals(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const groups = useAppSelector((state) => selectGroups(state, today));
  const takenNames = draft?.takenNames?.join('\n') ?? '';
  const quickPicks = useMemo(
    () =>
      getOpenQuickPicks(
        GOAL_QUICK_PICKS,
        [
          ...goals.map(({ version }) => version.payload.name),
          ...(takenNames ? takenNames.split('\n') : []),
        ],
        QUICK_PICK_FILLER_WORDS.goal,
        QUICK_PICK_COUNT.goal,
      ),
    [goals, takenNames],
  );
  const groupChoices = getGroupChoices(
    groups.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
  );
  const groupOptions = groupChoices.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const plan = useAppSelector((state) => state.runway.plan);
  const openAccounts = useAppSelector(selectAccounts);
  const [startData] = useState<GoalFormData>(() =>
    editing
      ? getEditingData(editing.payload)
      : draft?.initial
        ? {
            ...getEditingData(draft.initial),
            current:
              draft.initial.startingCents === undefined
                ? ''
                : centsToInputValue(draft.initial.startingCents),
          }
        : {
            ...INITIAL_DATA,
            ...preset,
            group: { choice: presetGroupId ?? '', newText: '' },
          },
  );
  const [isPriorityChosen, setIsPriorityChosen] = useState(
    editing !== undefined || draft !== undefined || preset !== undefined,
  );
  const draftKey =
    draft || preset
      ? null
      : `${FORM_DRAFT_PREFIX}goal:${editing?.itemId ?? 'new'}`;
  // A new form's draft doesn't depend on the day or the door it was opened from; an edit's is tied to the record.
  const draftBase = editing ? startData : null;
  const kept = useFormDraft({
    key: draftKey,
    base: draftBase,
    parse: parseGoalDraft,
  });
  const start = useChangeStart(kept.restored?.from, planAhead);
  const startDays = useAppSelector((state) => selectComingDays(state, today));
  const inForce = usePayloadOn(
    editing?.itemId,
    editing?.payload ?? null,
    getStartOn(start.from, {
      today,
      days: startDays,
      presetDayKey: presetDayKey ?? null,
      hasPickedWhen: start.hasPickedWhen,
    }),
    dayOwn,
  );
  const [formData, setFormData, typedData, typed] =
    useFollowingData<GoalFormData>({
      restored: kept.restored?.formData,
      startData,
      inForce: inForce ? getEditingData(inForce) : startData,
      groups: DATA_GROUPS.goal,
    });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const getLiveEmoji = useLiveEmojiResolver();
  const Shell = page ? EditShell : FormSheet;
  const set = (patch: Partial<GoalFormData>) =>
    setFormData((current) => ({ ...current, ...patch }));

  const resolveGroup = (data: GoalFormData) =>
    resolveGroupChoice(data.group.choice, data.group.newText, groupChoices);
  /** The priority the person chose, else the starting priority of the group the goal joins. */
  const getPriority = (data: GoalFormData): Priority | null => {
    if (isPriorityChosen) return data.priority;
    const { groupId } = resolveGroup(data);
    const startsWith = groups.find(({ item }) => item.id === groupId)?.version
      .payload.goalPriority;
    return startsWith ?? data.priority;
  };

  const isKeptInAsked =
    editing === undefined && !draft && openAccounts.length >= 2;
  const keptInAccount =
    openAccounts.find((account) => account.id === formData.keptInAccountId) ??
    null;

  const targetCents = parseMoneyToCents(formData.target);
  const hasDays = comingDays.length > 0 || !!draft;
  const blocker =
    getBlocker(
      { ...formData, priority: getPriority(formData) },
      targetCents,
      hasDays,
      today,
    ) ?? getExtrasBlocker(formData, getPriority(formData));
  const currentCents = parseMoneyToCents(formData.current) ?? 0;
  const heldByItem = useAppSelector(selectHeldByItem);

  const lastDate = getLastGoalDate(today);
  const date =
    formData.date === null ? null : (fromDateInputValue(formData.date) ?? null);
  const isDateAnswered =
    formData.date === null ||
    (date !== null && date >= today && date <= lastDate);
  // Building decades of income days is slow, so it waits for the date to change.
  const paceDays = useMemo(
    () =>
      date === null || !isDateAnswered
        ? comingDays
        : extendComingDays(comingDays, planItems, planVersions, today, [date]),
    [comingDays, planItems, planVersions, today, date, isDateAnswered],
  );
  const paceHeldCents = heldByItem[editing?.itemId ?? ''] ?? currentCents;
  const getFunding = (data: FundingFormData) =>
    buildFundingRule(data, {
      comingDays,
      saved: inForce?.funding,
      today,
    });
  const getSuggestion = (data: FundingFormData) => {
    if (date === null || !isDateAnswered || targetCents === null) return null;
    if (data.often === 'none') return null;
    if (data.often === 'paycheck' && data.mode !== 'exact') return null;
    const shape = getFunding({ ...data, mode: 'exact', amount: '0.01' });
    if (shape === null) return null;
    const cents = getAmountToReach(
      {
        targetCents,
        targetDate: date,
        heldCents: paceHeldCents,
        funding: shape,
      },
      getFunding(data),
      paceDays.filter((day) => day.on >= today),
    );
    if (cents === null) return null;
    const { often } = data;
    const text =
      often === 'paycheck'
        ? FORM_FLOW_WORDS.suggestion
        : (amount: string, by: string) =>
            `${amount} ${CALENDAR_PERIOD_UNITS[often]} reaches it by ${by}.`;
    return { cents, text };
  };
  const getLastPayLine = (data: FundingFormData) => {
    if (date === null || !isDateAnswered || targetCents === null) return null;
    if (data.often === 'none' || data.mode !== 'exact') return null;
    if (paceDays.length === 0) return null;
    const lastPayOn = Math.max(...paceDays.map((day) => day.on));
    return date - lastPayOn > 60 * DAY_MS
      ? FORM_FLOW_WORDS.lastPay(formatDateOrdinalUTC(lastPayOn))
      : null;
  };
  const getAmountHint = (data: FundingFormData) => {
    const suggestion = getSuggestion(data);
    const lastPay = getLastPayLine(data);
    if (suggestion === null || date === null) return lastPay;
    const text = suggestion.text(
      formatCentsShort(suggestion.cents),
      formatDateOrdinalUTC(date),
    );
    const filled = centsToInputValue(suggestion.cents);
    if (data.mode === 'exact' && data.amount === filled) return lastPay ?? text;
    return (
      <span className='flex flex-col items-center gap-1'>
        <AvailableAmountChip
          onClick={() => set({ mode: 'exact', amount: filled })}
        >
          {text}
        </AvailableAmountChip>
        {lastPay && <span>{lastPay}</span>}
      </span>
    );
  };
  const getUnderAmount = () => {
    const funding = getFunding(formData);
    if (
      funding === null ||
      targetCents === null ||
      targetCents <= paceHeldCents
    )
      return null;
    const goal = {
      targetCents,
      targetDate: date,
      heldCents: paceHeldCents,
      funding,
    };
    const days = paceDays.filter((day) => day.on >= today);
    const getWalked = () => {
      if (reachJson !== null) return walkedPace;
      // A draft, or a form with a field still blank, has nothing saved or walked to read.
      if (!editing || candidate === null) return null;
      return paces.find(({ item }) => item.id === editing.itemId)?.pace ?? null;
    };
    const line = readReachLine({
      goal: { state: candidate?.state ?? 'active', funding },
      walked: getWalked(),
      asked: () =>
        getPace(
          { ...goal, ...(built ? getGoalPaceFunding(built, dial) : {}) },
          days,
        ),
    });
    const hint = getAmountHint(formData);
    const chip = typeof hint === 'string' ? null : hint;
    if (line === null && !chip) return null;
    const getLineText = (shown: NonNullable<typeof line>) => {
      if (shown.kind === 'on')
        return GOAL_DATE_WORDS.reaches(formatDateOrdinalUTC(shown.on));
      if (shown.kind === 'never') return GOAL_DATE_WORDS.notReached;
      // Holds the line's height while the date is worked out.
      return shown.kind === 'rest' ? PACE_WORDS.rest : '\u00a0';
    };
    return (
      <>
        {line && (
          <p className='text-muted-foreground text-sm'>{getLineText(line)}</p>
        )}
        {chip}
      </>
    );
  };
  const getNoDateLine = () => {
    const funding = getFunding(formData);
    return funding === null || funding.cadence.kind === 'none'
      ? GOAL_DATE_WORDS.noneIdle
      : GOAL_DATE_WORDS.none(describeFundingShort(funding, [], 'goal'));
  };
  const fundingSteps = buildFundingSteps({
    data: formData,
    set,
    comingDays,
    skippable: !editing || startData.often === 'none' ? 'goal' : null,
    isDraft: !!draft,
    draftSources: draft?.sources,
    plan: resolvedPlan,
    getAmountTitle: (unit) => `How much goes in ${unit}?`,
    getAmountHint,
  });

  const steps: QuestionStep[] = [
    {
      id: 'name',
      title: FORM_FLOW_WORDS.nameTitle,
      summaryLabel: FORM_FLOW_WORDS.name,
      summaryValue: formData.name.trim(),
      isAnswered: formData.name.trim() !== '',
      blocker: formData.name.trim() === '' ? FORM_FLOW_WORDS.needsName : null,
      render: () => (
        <div className='space-y-4'>
          <Input
            variant='outline'
            aria-label={FORM_FLOW_WORDS.name}
            placeholder={quickPicks[0]?.name ?? 'Vacation fund'}
            maxLength={MAX_NAME_LENGTH}
            value={formData.name}
            onChange={(event) => set({ name: event.target.value })}
          />
          {!page && (
            <SuggestionChips
              label={FORM_FLOW_WORDS.commonGoals}
              help={FORM_FLOW_WORDS.quickPicksHelp}
              emptyNote={FORM_FLOW_WORDS.quickPicksEmpty}
              suggestions={quickPicks.map(
                (pick) => `${pick.emoji} ${pick.name}`,
              )}
              onPick={(label) => {
                const found = quickPicks.find(
                  (pick) => `${pick.emoji} ${pick.name}` === label,
                );
                if (found) set({ name: found.name, emoji: found.emoji });
              }}
            />
          )}
        </div>
      ),
    },
    {
      id: 'target',
      title: FORM_FLOW_WORDS.targetTitle,
      summaryLabel: FORM_FLOW_WORDS.target,
      summaryValue:
        targetCents !== null && targetCents > 0
          ? formatCentsShort(targetCents)
          : '',
      isAnswered: targetCents !== null && targetCents > 0,
      blocker:
        formData.target.trim() === ''
          ? FORM_FLOW_WORDS.needsAmount
          : FORM_FLOW_WORDS.badAmount,
      render: () => (
        <AmountField
          isHero
          label={FORM_FLOW_WORDS.target}
          value={formData.target}
          onChange={(target) => set({ target })}
        />
      ),
    },
    ...(editing
      ? []
      : [
          {
            id: 'current',
            title: HOW_OFTEN_WORDS.currentTitle,
            summaryLabel: HOW_OFTEN_WORDS.current,
            summaryValue: formatCentsShort(currentCents),
            isAnswered:
              formData.current.trim() === '' ||
              parseMoneyToCents(formData.current) !== null,
            blocker: FORM_FLOW_WORDS.badAmount,
            render: () => (
              <AmountField
                isHero
                label={HOW_OFTEN_WORDS.current}
                value={formData.current}
                onChange={(current) => set({ current })}
              />
            ),
          } satisfies QuestionStep,
        ]),
    {
      id: 'byWhen',
      title: FORM_FLOW_WORDS.byWhenTitle,
      summaryLabel: FORM_FLOW_WORDS.byWhen,
      summaryValue:
        formData.date === null
          ? FORM_FLOW_WORDS.noDate
          : date === null
            ? ''
            : formatDateOrdinalUTC(date),
      isAnswered: isDateAnswered,
      blocker:
        date !== null && date > lastDate
          ? GOAL_DATE_WORDS.tooFar
          : date !== null && date < today
            ? FORM_FLOW_WORDS.pastDay
            : null,
      render: () => (
        <div className='space-y-3'>
          <DateInput
            variant='outline'
            aria-label={FORM_FLOW_WORDS.byWhen}
            min={toDateInputValue(today)}
            max={toDateInputValue(lastDate)}
            value={formData.date ?? ''}
            onChange={(event) => set({ date: event.target.value || null })}
          />
          {page && !formData.date && (
            <p className='text-muted-foreground text-sm'>
              <MaskedText>{getNoDateLine()}</MaskedText>
            </p>
          )}
          {formData.date !== null && (
            <div>
              <RevealChip onClick={() => set({ date: null })}>
                {FORM_FLOW_WORDS.noDate}
              </RevealChip>
            </div>
          )}
        </div>
      ),
    },
    ...fundingSteps,
    ...(draft
      ? []
      : [
          {
            id: 'group',
            title: FORM_FLOW_WORDS.groupTitle,
            summaryLabel: FORM_FLOW_WORDS.group,
            summaryValue:
              resolveGroup(formData).name || FORM_FLOW_WORDS.noGroup,
            isAnswered:
              formData.group.choice !== NEW_CHOICE ||
              formData.group.newText.trim() !== '',
            blocker: FORM_FLOW_WORDS.nameGroup,
            isPreAnswered: true,
            titleHelp: (
              <HelpTip title={FORM_FLOW_WORDS.groupTitle}>
                <p>{FORM_FLOW_WORDS.groupHelp}</p>
              </HelpTip>
            ),
            render: ({ moveOn }: QuestionControls) => (
              <PickOrCreate
                label={FORM_FLOW_WORDS.group}
                options={groupOptions}
                choice={formData.group.choice}
                newText={formData.group.newText}
                newPillLabel={FORM_FLOW_WORDS.newGroup}
                newPlaceholder={FORM_FLOW_WORDS.newGroupPlaceholder}
                hasPlus={false}
                maxLength={MAX_NAME_LENGTH}
                clearLabel={FORM_FLOW_WORDS.clearGroup}
                onChange={(choice, newText) => {
                  set({ group: { choice, newText } });
                  if (choice !== '' && choice !== NEW_CHOICE) moveOn();
                }}
              />
            ),
          } satisfies QuestionStep,
        ]),
    {
      id: 'priority',
      title: FORM_FLOW_WORDS.priorityTitle,
      summaryLabel: FORM_FLOW_WORDS.priority,
      summaryValue:
        getPriority(formData) === null ? (
          ''
        ) : (
          <span className='inline-flex items-center gap-1.5'>
            <PriorityMark
              kind={getPriority(formData) as Priority}
              size='small'
            />
            {PRIORITY_LABELS[getPriority(formData) as Priority]}
          </span>
        ),
      summaryText:
        getPriority(formData) === null
          ? ''
          : PRIORITY_LABELS[getPriority(formData) as Priority],
      isAnswered: getPriority(formData) !== null,
      isPreAnswered: true,
      render: ({ moveOn }) => (
        <PillGroup
          label={FORM_FLOW_WORDS.priority}
          options={priorityOptions}
          value={getPriority(formData)}
          onChange={(priority) => {
            setIsPriorityChosen(true);
            set({ priority });
            moveOn();
          }}
        />
      ),
    },
    ...buildExtrasSteps({
      data: formData,
      priority: getPriority(formData),
      set,
    }),
    ...(isKeptInAsked
      ? [
          {
            id: 'keptIn',
            title: HOLDS_PROMPT_WORDS.formTitle,
            summaryLabel: ACCOUNT_WORDS.keptInLabel,
            summaryValue: keptInAccount?.name ?? HOLDS_PROMPT_WORDS.notSure,
            isAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <p className='text-muted-foreground text-sm'>
                  {HOLDS_PROMPT_WORDS.pickerNote.goal}
                </p>
                <AccountPicker
                  label={ACCOUNT_WORDS.keptInLabel}
                  accounts={openAccounts}
                  none={{
                    value: NO_ACCOUNT_VALUE,
                    label: HOLDS_PROMPT_WORDS.notSure,
                  }}
                  value={keptInAccount?.id ?? NO_ACCOUNT_VALUE}
                  onChange={(value) => {
                    set({
                      keptInAccountId: openAccounts.some(
                        (account) => account.id === value,
                      )
                        ? value
                        : null,
                    });
                    moveOn();
                  }}
                />
                <AddHereDoor
                  kinds={['account']}
                  onAdded={({ id }) => {
                    set({ keptInAccountId: id });
                    moveOn();
                  }}
                />
              </div>
            ),
          } satisfies QuestionStep,
        ]
      : []),
    {
      id: 'emoji',
      title: FORM_FLOW_WORDS.emojiTitle,
      summaryLabel: FORM_FLOW_WORDS.emoji,
      summaryValue: formData.emoji?.trim() || FORM_FLOW_WORDS.noEmoji,
      isAnswered: true,
      isPreAnswered: true,
      render: () => (
        <EmojiField
          value={formData.emoji ?? ''}
          onChange={(emoji) => set({ emoji })}
          ariaLabel={FORM_FLOW_WORDS.emoji}
          placeholder='🏖️'
          maxLength={MAX_EMOJI_LENGTH}
        />
      ),
    },
  ];
  const { addToast } = useToast();
  const [isAll, setIsAll] = useState(false);
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const maskNote = (note: string | null | undefined) =>
    note ? mask(note) : null;
  const questions = useQuestionFlow({
    steps: maskSummaries(steps, isHidden),
    startFolded: editing !== undefined || !!draft?.initial,
    foldAnswered: kept.restored !== null || preset !== undefined,
    initialOpenId: draft?.openStep ?? null,
    onAdvance: (fromId) => {
      const suggestion = getSuggestion(formData);
      if (
        fromId === 'byWhen' &&
        formData.amount === '' &&
        formData.often !== 'none' &&
        suggestion !== null
      )
        set({ amount: centsToInputValue(suggestion.cents) });
    },
  });

  const buildGoal = (data: GoalFormData): GoalSealed | null => {
    const funding = buildFundingRule(data, {
      comingDays,
      saved: inForce?.funding,
      today,
    });
    const target = parseMoneyToCents(data.target);
    const priority = getPriority(data);
    if (priority === null || funding === null || target === null) return null;

    const orderIndex =
      editing && editing.payload.priority === priority
        ? editing.payload.orderIndex
        : getNextTierRank([...bills, ...envelopes, ...goals], priority);
    const { groupId, newGroup } = resolveGroup(data);
    const extras = buildExtras({
      data,
      priority,
      funding,
      saved: editing?.payload.extras,
      getNextRank: (tier) =>
        getNextTierRank([...bills, ...envelopes, ...goals], tier),
    });
    const result: GoalSealed = {
      name: data.name.trim(),
      emoji: data.emoji?.trim() || null,
      priority,
      orderIndex,
      groupId: draft ? null : (groupId ?? (newGroup ? NEW_GROUP_ID : null)),
      targetCents: target,
      targetDate:
        data.date === null ? null : (fromDateInputValue(data.date) ?? null),
      funding,
      ...(extras === null && editing?.payload.extras === undefined
        ? {}
        : { extras }),
      ...(editing
        ? editing.payload.startingCents === undefined
          ? {}
          : { startingCents: editing.payload.startingCents }
        : plan?.startDate != null || currentCents === 0
          ? {}
          : { startingCents: currentCents }),
      // Starting to save for a goal nothing went into also ends a pause, so the money it is given goes in.
      state:
        editing && startData.often === 'none' && data.often !== 'none'
          ? 'active'
          : (editing?.payload.state ?? 'active'),
    };
    return result;
  };

  const current = editing
    ? {
        ...withFields(
          editing.payload,
          inForce ?? editing.payload,
          getPayloadKeys('goal'),
        ),
        state: editing.payload.state ?? 'active',
      }
    : EMPTY_GOAL;
  const built = blocker === null ? buildGoal(formData) : null;
  const candidate =
    built && editing ? holdUntouched('goal', built, current, typed) : built;
  const [addedId] = useState(() => generateUuid());
  const addedJson =
    !editing && !draft && candidate
      ? toAddedChange(
          addedId,
          'goal',
          candidate,
          startsOn ?? today,
          today,
          currentCents,
        )
      : null;
  const paces = useGoalPaces(today);
  const { dial } = usePriorityDial();
  const keptIn = useKeptInDraft(
    editing?.itemId ?? '',
    formData.name.trim(),
    kept.restored?.keptInPick,
  );
  const flow = useChangeFlow({
    itemId: editing?.itemId ?? '',
    kind: 'goal',
    current,
    candidate,
    presetDayKey,
    presetEventId,
    planAhead,
    hasKeptInChange: keptIn.isDirty,
    newGroup: resolveGroup(formData).newGroup,
    onDone: () => {
      void keptIn.save();
      onClose();
    },
    initialNote: kept.restored?.note,
    initialFrom: kept.restored?.from,
    start,
  });
  const reachJson = editing ? flow.changeJson : addedJson;
  const walkedPace = useWalkedGoalPace(reachJson, today);
  const editBlocker = flow.getBlocker(blocker);
  const isChangeDirty =
    flow.note.trim() !== '' ||
    JSON.stringify(flow.from) !== JSON.stringify(flow.initialFrom);
  const isFormDirty =
    JSON.stringify(typedData) !== JSON.stringify(startData) || isChangeDirty;
  const isDirty = isFormDirty || (!!page && keptIn.isDirty);
  const keptValue = useMemo(
    () => ({
      formData: typedData,
      note: flow.note,
      from: flow.from,
      keptInPick: keptIn.picked,
    }),
    [typedData, flow.note, flow.from, keptIn.picked],
  );
  useKeepFormDraft({
    isRestored: kept.restored !== null,
    key: draftKey,
    base: draftBase,
    value: keptValue,
    isDirty:
      JSON.stringify(typedData) !== JSON.stringify(startData) ||
      isChangeDirty ||
      keptIn.isDirty,
  });
  const startOver = () => {
    if (user && draftKey) clearFormDraft(user.uid, draftKey);
    onStartOver();
  };
  const requestClose = useDiscardGuard({
    isDirty,
    onClose: onCancel ?? onClose,
    isBusy: isSaving || flow.isSaving,
    title: editing
      ? FORM_FLOW_WORDS.discardChange
      : FORM_FLOW_WORDS.discardNew('goal'),
  });
  const quickStep = steps.find((step) => step.id === openStep) ?? null;
  const isQuick = !!editing && openStep !== null;
  const isAsking = !page && !questions.hasReviewed;
  const changeSection =
    editing && questions.hasReviewed ? <ChangeSection isIdleShown /> : null;
  const isKeptInOnly = !!page && !isFormDirty && keptIn.isDirty;
  const shownBlocker = isKeptInOnly ? null : editing ? editBlocker : blocker;

  const handleSubmit = async () => {
    const goal = buildGoal(formData);
    if (!goal) return;
    if (draft) {
      draft.onSave(goal);
      onClose();
      return;
    }
    if (!user) return;
    // A link, money already saved and Kept in are transactions, which can't queue.
    const needsServer =
      !!eventId ||
      (plan?.startDate != null && currentCents > 0) ||
      (isKeptInAsked && keptInAccount !== null);
    if (!navigator.onLine && needsServer) {
      setError(CHANGE_WORDS.addOffline);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const { goalId } = await createGoal(user.uid, encryption, {
        startDate: today,
        startsOn: startsOn ?? null,
        goal,
        newGroup: resolveGroup(formData).newGroup,
        link: getEventLink(
          selectAllHorizonItems(store.getState(), today),
          eventId ?? null,
          {
            today,
            itemName: goal.name,
            what: PART_OF_WORDS.starts,
            from: startsOn ?? today,
          },
        ),
      });
      if (plan?.startDate != null && currentCents > 0) {
        const warnNotRecorded = () =>
          addToast({
            title: HOW_OFTEN_WORDS.holdingNotRecorded(goal.name),
            type: 'warning',
          });
        await settleQueuedWrite(
          recordHolding(user.uid, encryption, plan.startDate, {
            holding: 'goal',
            refId: goalId,
            amountCents: currentCents,
          })
            .then((isRecorded) => {
              if (!isRecorded) warnNotRecorded();
            })
            .catch((holdingError) => {
              console.error(holdingError);
              warnNotRecorded();
            }),
          { isQueued: false },
        );
      }
      if (isKeptInAsked && keptInAccount !== null) {
        await settleQueuedWrite(
          setAccountHolds(
            user.uid,
            encryption,
            keptInAccount.id,
            (current) => [...current, goalId],
            openAccounts,
            (id) => (id === goalId ? goal.name : ''),
          ).catch((keptError) => {
            console.error(keptError);
            addToast({
              title: HOLDS_PROMPT_WORDS.formNotSaved(goal.name),
              type: 'warning',
            });
          }),
          { isQueued: false },
        );
      }
      onClose();
    } catch (saveError) {
      setError(
        getErrorMessage(
          saveError,
          'This goal did not save. Nothing was changed.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const flowValue = {
    flow,
    itemId: editing?.itemId ?? '',
    kind: 'goal' as const,
    candidate,
  };

  return (
    <Shell
      isOpen={isOpen}
      onClose={subpage?.onBack ?? requestClose}
      title={
        subpage?.title ??
        (page
          ? EDIT_PAGE_WORDS.title(formData.name.trim() || title)
          : editing
            ? formData.name.trim() || title
            : title)
      }
      actions={<ValuesEyeButton />}
    >
      <ChangeSteps
        isReason={flow.step !== 'form'}
        reason={<ChangeReason flow={flow} onClose={requestClose} />}
      >
        <ChangeFlowContext value={flowValue}>
          <div className='space-y-5'>
            {kept.isNoticeShown && (
              <DraftRestoredNotice
                onStartOver={startOver}
                onDismiss={kept.hideNotice}
              />
            )}
            {page ? (
              page({
                changes: isFormDirty && !subpage ? changeSection : null,
                steps: questions.steps,
                name: formData.name.trim() || title,
                emoji: formData.emoji,
                fallbackEmoji: getLiveEmoji(
                  null,
                  formData.group.choice || null,
                ),
                onEmoji: (emoji) => set({ emoji }),
                isDirty: isFormDirty,
                onName: (name) => set({ name }),
                priority: {
                  value: getPriority(formData),
                  onChange: (priority) => {
                    setIsPriorityChosen(true);
                    set({ priority });
                  },
                },
                keptIn,
                underAmount: getUnderAmount(),
              })
            ) : isQuick && quickStep ? (
              <QuickChange
                step={quickStep}
                flow={questions}
                rowIds={['name', 'often', 'byWhen']}
                after={changeSection}
                isAfterFirst={flow.isPlanning}
                isAll={isAll}
                onAll={() => setIsAll(true)}
                onBack={() => setIsAll(false)}
              />
            ) : (
              <>
                {openStep !== null && editing && (
                  <BackLink onBack={() => setIsAll(false)} />
                )}
                <QuestionFlow
                  flow={
                    questions.hasReviewed
                      ? {
                          ...questions,
                          steps: liftPriority(questions.steps),
                        }
                      : questions
                  }
                />
              </>
            )}
            {addedJson !== null && !isAsking && (
              <EffectPreview changeJson={addedJson} emptyText='' />
            )}
            {!(isQuick && quickStep) && !page && changeSection}
            {subpage === undefined && (
              <div className='contents'>
                <ModalFooterActions
                  note={
                    page && !isFormDirty
                      ? undefined
                      : (error ??
                        flow.error ??
                        maskNote(isAsking ? questions.blocker : shownBlocker) ??
                        flow.warningHint)
                  }
                  cancelAction={
                    !page && (
                      <Button
                        type='button'
                        variant='secondary'
                        onClick={requestClose}
                        disabled={isSaving}
                      >
                        Cancel
                      </Button>
                    )
                  }
                  rightActions={
                    isAsking ? (
                      <Button
                        type='button'
                        disabled={!questions.open?.isAnswered}
                        onClick={questions.advance}
                      >
                        {FORM_FLOW_WORDS.next}
                      </Button>
                    ) : (
                      <Button
                        type='button'
                        loading={isSaving}
                        disabled={isSaving || shownBlocker !== null}
                        onClick={() => {
                          if (editing) {
                            if (page && !isFormDirty) {
                              if (flow.refuseOffline()) return;
                              void keptIn.save();
                              onClose();
                              return;
                            }
                            if (flow.isMoneyless) void flow.save(null);
                            else flow.setStep('reason');
                            return;
                          }
                          void handleSubmit();
                        }}
                      >
                        {editing
                          ? flow.isMoneyless || (page && !isFormDirty)
                            ? page
                              ? EDIT_PAGE_WORDS.save
                              : 'Save'
                            : CHANGE_WORDS.review
                          : draft?.initial
                            ? 'Save'
                            : 'Add'}
                      </Button>
                    )
                  }
                />
              </div>
            )}
          </div>
        </ChangeFlowContext>
      </ChangeSteps>
    </Shell>
  );
}

const GoalForm = withStartOver(GoalFormBody);

export default GoalForm;
