import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { toAddedChange } from '@apps/runway/store/selectors/previewSelectors';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useEffect, useMemo, useState } from 'react';

import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getFirstMoneyDay } from '@apps/runway/engine/horizonLinks';
import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountField from '@/components/AmountField';
import AppToggle from '@/components/AppToggle';
import RevealChip from '@/components/RevealChip';
import SummaryRow from '@/components/SummaryRow';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import HelpTip from '@/components/HelpTip';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import {
  useQuestionFlow,
  type QuestionControls,
  type QuestionStep,
} from '@/hooks/useQuestionFlow';
import { useAuth } from '@/hooks/useAuth';
import { clearFormDraft } from '@lib/app/formDrafts';
import { useStore } from 'react-redux';
import { useAppSelector, type RootState } from '@/store';
import { getEventLink } from '@apps/runway/utils/eventLink';
import { getOpenQuickPicks } from '@apps/runway/utils/quickPicks';
import { selectAllHorizonItems } from '@apps/runway/store/selectors/runwaySelectors';
import { generateUuid } from '@/utils/idUtils';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  formatCents,
  parseMoneyToCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  BILL_EVERY_UNIT_LABELS,
  BILL_EVERY_UNITS,
  BILL_FREQUENCIES,
  BILL_FREQUENCY_LABELS,
  BILL_FUNDING_LABELS,
  BILL_FUNDINGS,
  BILL_PAID_FROMS,
  CHANGE_WORDS,
  BILL_QUICK_PICKS,
  QUICK_PICK_COUNT,
  QUICK_PICK_FILLER_WORDS,
  ACCOUNT_WORDS,
  HOLDS_PROMPT_WORDS,
  AUTO_PAY_WORDS,
  BILL_PAY_WORDS,
  BILL_SET_ASIDE_WORDS,
  MAX_PURCHASE_CENTS,
  CARD_WORDS,
  FORM_DRAFT_PREFIX,
  EDIT_PAGE_WORDS,
  FORM_FLOW_WORDS,
  PAID_FROM_WORDS,
  INCOME_ENDING_LABELS,
  MAKE_BILL_WORDS,
  INCOME_ENDINGS,
  MAX_CHOSEN_DAYS,
  MAX_EMOJI_LENGTH,
  MAX_ENDING_COUNT,
  MAX_EVERY_MONTHS,
  MAX_NAME_LENGTH,
  PRIORITIES,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  PART_OF_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  getCostShare,
  getMadeBillId,
  getMakeBillBlock,
  hasOtherOpenCost,
  listCoveredFrom,
  setCostBill,
} from '@apps/runway/engine/horizon';
import ChoiceCards from '@apps/runway/components/ChoiceCards';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { makeCostABill } from '@apps/runway/store/actions/horizonActions';
import { newTransferMoveId } from '@apps/runway/store/actions/transferActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectCostPaid,
  selectCostPayments,
  selectHorizonItems,
  selectHorizonVersionId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { PreviewChange } from '@apps/runway/store/selectors/previewSelectors';
import { getNextTierRank } from '@apps/runway/engine/priorities';
import { clearBillPins } from '@apps/runway/store/actions/dayActions';
import { getBillPins } from '@apps/runway/engine/billShare';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import RangeAmountField from '@apps/runway/forms/RangeAmountField';
import { createBill } from '@apps/runway/store/actions/itemActions';
import { recordHolding } from '@apps/runway/store/actions/moveActions';
import {
  isAmountDraft,
  isFlag,
  isNullableOneOf,
  isNullableText,
  isOneOf,
  isPickOrCreate,
  isText,
  isTextList,
  isWholeNumber,
  keptChangeChecks,
  readDraftFields,
  withDraftDefaults,
  type KeptChange,
} from '@apps/runway/forms/draftParse';
import type { DraftSink } from '@apps/runway/forms/draftSink';
import {
  withStartOver,
  type StartOverProps,
} from '@apps/runway/forms/withStartOver';
import EmojiField from '@/components/EmojiField';
import SuggestionChips from '@/components/SuggestionChips';
import { MaskedText } from '@apps/runway/components/MaskedText';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import ChangeReason from '@apps/runway/components/ChangeReason';
import BackLink from '@/components/BackLink';
import ChoiceCard from '@apps/runway/components/ChoiceCard';
import QuickChange from '@apps/runway/components/QuickChange';
import { isCardFeeBill } from '@apps/runway/engine/cardFees';
import type {
  FormSubpage,
  RenderFormPage,
} from '@apps/runway/forms/edit/EditPageParts';
import { EditShell } from '@apps/runway/forms/edit/EditPageParts';
import { useKeptInDraft } from '@apps/runway/forms/edit/useKeptInDraft';
import ChangeSection from '@apps/runway/components/ChangeSection';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import { selectResolvedPlan } from '@apps/runway/store/selectors/runwaySelectors';
import {
  useChangeStart,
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
  describePayChoice,
  getPayOptions,
  getOneTimePayIds,
  hasPaysToChoose,
  toPayValue,
  type PayOption,
} from '@apps/runway/utils/payFrom';
import {
  describeAmountDraft,
  EMPTY_AMOUNT_DRAFT,
  getAmountDraftProblem,
  getStanceOverride,
  parseAmountDraft,
  toAmountDraft,
  type AmountDraft,
} from '@apps/runway/utils/rangeInput';
import { getCardName } from '@apps/runway/utils/cardText';
import { Landmark } from 'lucide-react';
import AccountPicker, {
  BankChoiceList,
} from '@apps/runway/components/AccountPicker';
import AddHereDoor, {
  type AddedRecord,
} from '@apps/runway/components/AddHereDoor';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import { toAccountChoice, toCardChoice } from '@apps/runway/utils/accountText';
import {
  getPullAccounts,
  keepPullAccountId,
} from '@apps/runway/engine/accounts';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectHolderById,
  selectIsAccountsLoaded,
  selectAllCards,
  selectBills,
  selectComingDays,
  selectGoals,
  selectEnvelopes,
  selectGroups,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  BillFundedBy,
  BillSealed,
  Cents,
  DateOnly,
  Ending,
  HorizonCost,
  HorizonSealed,
  Priority,
  Schedule,
} from '@apps/runway/types';
import { getIntervalMonths, occurrences } from '@apps/runway/engine/schedule';
import {
  describeDueAnswer,
  describeEveryMonths,
  describePayOnDay,
} from '@apps/runway/utils/billText';
import MonthDayGrid from '@apps/runway/components/MonthDayGrid';
import { LAST_DAY } from '@apps/runway/utils/monthDays';
import { maskSummaries } from '@apps/runway/utils/maskSummaries';
import {
  NEW_GROUP_ID,
  getGroupChoices,
  resolveGroupChoice,
  toGroupAnswer,
} from '@apps/runway/utils/groupChoice';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import DateInput from '@/components/DateInput';
import { isTrackingLevel } from '@apps/runway/engine/level';

const NO_PAY_WAY_VALUE = 'none';

type Frequency = (typeof BILL_FREQUENCIES)[number];
type Funding = (typeof BILL_FUNDINGS)[number];
type PaidFrom = (typeof BILL_PAID_FROMS)[number];
type EndKind = (typeof INCOME_ENDINGS)[number];
type EveryUnit = (typeof BILL_EVERY_UNITS)[number];

interface BillFormData {
  name: string;
  amount: AmountDraft;
  priority: Priority;
  startDate: string;
  /** The due date is left for later; the bill is saved with no date. */
  isLater: boolean;
  /** Null until a due date is picked on a new bill. */
  frequency: Frequency | null;
  /** A custom repeat: how many months or years apart. */
  everyCount: string;
  everyUnit: EveryUnit;
  endKind: EndKind;
  endDate: string;
  endCount: string;
  funding: Funding;
  dayKeys: string[];
  /** A repeating bill's Paid from; `payValue` names the pay once it is `pay`. */
  paidFrom: PaidFrom;
  payValue: string;
  /** Null until the person adds one. */
  emoji: string | null;
  /** An existing group's id, `NEW_CHOICE` while naming one, or '' for none. */
  group: { choice: string; newText: string };
  /** The card it is usually charged to; null for cash or debit. */
  paidByCardId: string | null;
  /** The account it is paid from; null follows the plan's one pull account. */
  accountId: string | null;
  /** The app counts each payment as paid on its due day. */
  paysItself: boolean;
  /** What is already set aside for it, asked only when a bill is added. */
  setAside: string;
  /** The day of the month the person pays it; null pays on the due date. */
  payOnDay: number | null;
  /** The open account whose money waits here, asked only when a bill is added; null is not chosen. */
  keptInAccountId: string | null;
}

interface BillDraft extends KeptChange {
  formData: BillFormData;
  isPriorityChosen: boolean;
}

const isNullableDay = (value: unknown) =>
  value === null ||
  (isWholeNumber(value) && Number(value) >= 1 && Number(value) <= LAST_DAY);

const parseBillDraft = (stored: unknown): BillDraft | null => {
  const draft = readDraftFields<BillDraft>(
    withDraftDefaults(stored, { keptInPick: null }),
    { formData: () => true, isPriorityChosen: isFlag, ...keptChangeChecks },
  );
  const formData = draft
    ? readDraftFields<BillFormData>(
        withDraftDefaults(draft.formData, {
          accountId: null,
          paysItself: false,
          setAside: '',
          payOnDay: null,
          keptInAccountId: null,
        }),
        {
          name: isText,
          amount: isAmountDraft,
          priority: isOneOf(PRIORITIES),
          startDate: isText,
          frequency: isNullableOneOf(BILL_FREQUENCIES),
          everyCount: isText,
          everyUnit: isOneOf(BILL_EVERY_UNITS),
          endKind: isOneOf(INCOME_ENDINGS),
          endDate: isText,
          endCount: isText,
          funding: isOneOf(BILL_FUNDINGS),
          dayKeys: isTextList,
          paidFrom: isOneOf(BILL_PAID_FROMS),
          payValue: isText,
          emoji: isNullableText,
          group: isPickOrCreate,
          paidByCardId: isNullableText,
          accountId: isNullableText,
          paysItself: isFlag,
          setAside: isText,
          payOnDay: isNullableDay,
          keptInAccountId: isNullableText,
          isLater: isFlag,
        },
      )
    : null;
  return draft && formData ? { ...draft, formData } : null;
};

/** A repeating cost being made a bill: the form starts filled from it and asks about the money its item holds. */
export interface BillFromCost {
  itemId: string;
  horizon: HorizonSealed;
  cost: HorizonCost;
  /** The cost's next unpaid payment, which is the bill's first due date. */
  firstDueOn: DateOnly;
  /** The part of what the item holds that is this cost's to bring: what its other open costs still need stays. */
  shareCents: Cents;
  /** Another cost of the item still has a payment to pay with this money. */
  hasOtherOpenCost: boolean;
}

type Bring = 'yes' | 'no';

interface BillFormProps {
  page?: RenderFormPage;
  subpage?: FormSubpage;
  isOpen: boolean;
  onClose: () => void;
  /** Where Cancel and Discard go, when that is not where a save goes (back to the sheet the form came from). */
  onCancel?: () => void;
  title: string;
  /** The bill to change; its saved values start the form and a save adds a version from a date. */
  editing?: { itemId: string; payload: BillSealed };
  /** The income day whose screen opened the edit; "this income day" then means it. */
  presetDayKey?: string;
  /** The open event a change from here is part of when the form opens. */
  presetEventId?: string;
  /** The change is for a later day: its "When it starts" opens on that question. */
  planAhead?: 'date' | 'stretch';
  /** The open event a new bill is part of; the bill starts on its first due day. */
  eventId?: string;
  /** The day a new bill is planned to start, asked before the form opens; its first due day starts there. */
  startsOn?: number;
  /** What the form calls the thing it adds; an expense that is coming is not a bill. */
  noun?: 'bill' | 'expense';
  /** A question to open first when changing a bill ("amount"); every answer starts folded otherwise. */
  openStep?: BillStepId | null;
  /** Hands the built bill over instead of writing it, for a person who has no plan yet. */
  draft?: DraftSink<BillSealed>;
  /** A group the new bill starts in, already answered (the add action on a group's sheet). */
  presetGroupId?: string;
  /** Makes the bill from a repeating cost, writing it with the cost's item in one save. */
  fromCost?: BillFromCost;
  /** What a new bill starts with, read from an email about a payment; the person still answers every question. */
  preset?: {
    name: string;
    amountCents: Cents | null;
    dueOn: DateOnly | null;
    priority?: Priority;
    emoji?: string | null;
  };
}

export type BillStepId =
  | 'name'
  | 'amount'
  | 'due'
  | 'repeats'
  | 'payOn'
  | 'ends'
  | 'funding'
  | 'priority'
  | 'group'
  | 'paidWith'
  | 'keptIn'
  | 'emoji';

const EMPTY_BILL: BillSealed = {
  name: '',
  emoji: null,
  priority: 'should',
  orderIndex: 0,
  amount: { lowCents: 0, highCents: 0 },
  timing: {
    kind: 'date',
    schedule: { kind: 'once', anchor: null, monthDays: [] },
  },
  ending: { onDate: null, afterCount: null },
  fundedBy: { kind: 'suggested' },
  stanceOverride: null,
  groupId: null,
  paidByCardId: null,
  accountId: null,
  paysItself: false,
  payOnDay: null,
};

const priorityOptions = PRIORITIES.map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
  detail: PRIORITY_MEANINGS[value],
  icon: <PriorityMark kind={value} size='small' />,
}));
const frequencyOptions = BILL_FREQUENCIES.map((value) => ({
  value,
  label: BILL_FREQUENCY_LABELS[value],
}));
const everyUnitOptions = BILL_EVERY_UNITS.map((value) => ({
  value,
  label: BILL_EVERY_UNIT_LABELS[value],
}));

/** The months between a bill's dates when it repeats yearly or on a custom period, else null; a custom period that is not a whole count in range is null too. */
const getEveryMonths = (data: BillFormData): number | null => {
  if (data.frequency === 'yearly') return 12;
  if (data.frequency !== 'custom') return null;
  const count = Number(data.everyCount);
  const months = count * (data.everyUnit === 'years' ? 12 : 1);
  return Number.isInteger(count) && months >= 2 && months <= MAX_EVERY_MONTHS
    ? months
    : null;
};

/** A day of the month to pay on means something for a bill paid at most once a month. */
const canPayOnDay = (frequency: Frequency | null) =>
  frequency !== null &&
  frequency !== 'weekly' &&
  frequency !== 'everyOtherWeek';

const payOnOptions = (['due', 'day'] as const).map((value) => ({
  value,
  label:
    value === 'due' ? FORM_FLOW_WORDS.payOnDue : FORM_FLOW_WORDS.payOnSetDay,
}));

const isRepeatAnswered = (data: BillFormData) =>
  data.frequency !== null &&
  (data.frequency !== 'custom' || getEveryMonths(data) !== null);

/** The schedule a bill's answers make from its due date. */
const toSchedule = (
  data: BillFormData,
  frequency: Frequency,
  anchor: number | null,
): Schedule => {
  if (frequency === 'yearly' || frequency === 'custom') {
    return {
      kind: 'everyMonths',
      anchor,
      monthDays: [],
      intervalMonths: getEveryMonths(data),
    };
  }
  return {
    kind: frequency,
    anchor,
    monthDays:
      frequency === 'monthly' && anchor !== null
        ? [new Date(anchor).getUTCDate()]
        : [],
  };
};

const NEXT_DUE_REACH = 800 * 86_400_000;
const NO_ENDING = { onDate: null, afterCount: null };

/** A repeating bill's next due day from today, which its edit shows in place of the first one it was given. */
const getNextDue = (payload: BillSealed, today: number) => {
  const { schedule } = payload.timing;
  if (schedule.kind === 'once' || schedule.anchor === null) return null;
  return (
    occurrences(schedule, payload.ending, today, today + NEXT_DUE_REACH)[0] ??
    null
  );
};

/** A saved schedule as the form's repeat answers. */
const toRepeatAnswers = (
  schedule: Schedule,
): Pick<BillFormData, 'frequency' | 'everyCount' | 'everyUnit'> | null => {
  const interval = getIntervalMonths(schedule);
  if (interval === 12) {
    return { frequency: 'yearly', everyCount: '', everyUnit: 'months' };
  }
  if (interval !== null) {
    const isYears = interval % 12 === 0;
    return {
      frequency: 'custom',
      everyCount: String(isYears ? interval / 12 : interval),
      everyUnit: isYears ? 'years' : 'months',
    };
  }
  const frequency = BILL_FREQUENCIES.find((kind) => kind === schedule.kind);
  return frequency ? { frequency, everyCount: '', everyUnit: 'months' } : null;
};

const describeRepeatAnswer = (data: BillFormData) => {
  if (data.frequency === null) return '';
  const interval = getEveryMonths(data);
  if (data.frequency === 'custom' && interval === null) return '';
  if (interval === null) return BILL_FREQUENCY_LABELS[data.frequency];
  const label = describeEveryMonths(interval);
  return data.paidFrom === 'lastBefore'
    ? label
    : `${label}, ${FORM_FLOW_WORDS.savedUpSummary}`;
};

const endingOptions = INCOME_ENDINGS.map((value) => ({
  value,
  label: INCOME_ENDING_LABELS[value],
}));
const fundingOptions = BILL_FUNDINGS.map((value) => ({
  value,
  label: BILL_FUNDING_LABELS[value],
}));

const paidFromOptions = BILL_PAID_FROMS.map((value) => ({
  value,
  label: PAID_FROM_WORDS[value],
}));

const toPickLabel = (pick: { name: string; emoji: string }) =>
  `${pick.emoji} ${pick.name}`;

const describeEnding = (data: BillFormData) => {
  if (data.endKind === 'never') return INCOME_ENDING_LABELS.never;
  if (data.endKind === 'date') {
    const onDate = fromDateInputValue(data.endDate);
    return onDate === undefined ? '' : `After ${formatDateOrdinalUTC(onDate)}`;
  }
  const count = parseCount(data.endCount);
  return count === null ? '' : `After ${count} payments`;
};

const parseCount = (value: string) => {
  const count = Number(value);
  const result =
    Number.isInteger(count) && count >= 1 && count <= MAX_ENDING_COUNT
      ? count
      : null;
  return result;
};

const buildEnding = (data: BillFormData): Ending | null => {
  if (data.frequency === 'once' || data.endKind === 'never') {
    return { onDate: null, afterCount: null };
  }
  if (data.endKind === 'date') {
    const onDate = fromDateInputValue(data.endDate);
    const start = fromDateInputValue(data.startDate);
    if (onDate === undefined || (start !== undefined && onDate < start))
      return null;
    return { onDate, afterCount: null };
  }
  const afterCount = parseCount(data.endCount);
  return afterCount === null ? null : { onDate: null, afterCount };
};

const getBlocker = (
  data: BillFormData,
  isPayMissing: boolean,
  hasAmount: boolean,
  today: number,
  isChosen: boolean,
  pickedCount: number,
  isEditing: boolean,
  noun: string,
) => {
  if (data.group.choice === NEW_CHOICE && data.group.newText.trim() === '')
    return FORM_FLOW_WORDS.nameGroup;
  if (data.name.trim() === '') return `Name the ${noun}.`;
  if (!hasAmount) {
    return data.amount.mode === 'range'
      ? 'Enter a low amount and a higher top amount.'
      : `Enter how much the ${noun} is.`;
  }
  const start = fromDateInputValue(data.startDate);
  if (start === undefined && !data.isLater) return 'Pick when it is due.';
  if (data.frequency === null) return 'Pick how often it repeats.';
  if (!isRepeatAnswered(data)) return FORM_FLOW_WORDS.pickEvery(data.everyUnit);
  if (!isEditing && start !== undefined && start < today)
    return 'Pick today or a day to come.';
  if (buildEnding(data) === null) return 'Finish when it ends.';
  if (isChosen && pickedCount === 0) return FORM_FLOW_WORDS.pickDays;
  if (isPayMissing) return PAID_FROM_WORDS.pickPay;
  return null;
};

const getEditingData = (
  payload: BillSealed,
  isDraft: boolean,
): BillFormData => {
  const { schedule } = payload.timing;
  const repeat = toRepeatAnswers(schedule);
  return {
    name: payload.name,
    amount: toAmountDraft(payload.amount, payload.stanceOverride),
    priority: payload.priority,
    startDate:
      schedule.anchor === null ? '' : toDateInputValue(schedule.anchor),
    isLater: schedule.anchor === null,
    frequency: repeat?.frequency ?? (isDraft ? null : 'once'),
    everyCount: repeat?.everyCount ?? '',
    everyUnit: repeat?.everyUnit ?? 'months',
    endKind:
      payload.ending.onDate !== null
        ? 'date'
        : payload.ending.afterCount !== null
          ? 'count'
          : 'never',
    endDate:
      payload.ending.onDate === null
        ? ''
        : toDateInputValue(payload.ending.onDate),
    endCount:
      payload.ending.afterCount === null
        ? ''
        : String(payload.ending.afterCount),
    funding: payload.fundedBy.kind === 'chosen' ? 'chosen' : 'suggested',
    dayKeys: payload.fundedBy.kind === 'chosen' ? payload.fundedBy.dayKeys : [],
    paidFrom:
      payload.fundedBy.kind === 'lastBefore' || payload.fundedBy.kind === 'pay'
        ? payload.fundedBy.kind === 'pay'
          ? 'pay'
          : 'lastBefore'
        : 'spread',
    payValue:
      payload.fundedBy.kind === 'pay' ? toPayValue(payload.fundedBy) : '',
    emoji: payload.emoji,
    group: { choice: payload.groupId ?? '', newText: '' },
    paidByCardId: payload.paidByCardId ?? null,
    accountId: payload.accountId ?? null,
    paysItself: payload.paysItself === true,
    setAside: '',
    payOnDay: payload.payOnDay ?? null,
    keptInAccountId: null,
  };
};

/** Brings the pays to pick from into sight when they open below the fold of a short screen. */
const scrollIntoSight = (element: HTMLDivElement | null) =>
  element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

const withoutYear = (date: DateOnly) =>
  formatDateOrdinalUTC(date).replace(/,\s\d{4}$/, '');

const formatBringDates = (dates: readonly DateOnly[]) => {
  const shown = dates.slice(0, 3);
  const year = (date: DateOnly) => new Date(date).getUTCFullYear();
  const isOneYear = shown.every((date) => year(date) === year(shown[0]));
  const names = shown.map((date, index) =>
    isOneYear && index < shown.length - 1
      ? withoutYear(date)
      : formatDateOrdinalUTC(date),
  );
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(
    dates.length > 3
      ? [...names, MAKE_BILL_WORDS.moreDates(dates.length - 3)]
      : names,
  );
};

const CoversLine = ({
  item,
  cents,
  dates,
}: {
  item: string;
  cents: number;
  dates: readonly DateOnly[];
}) => (
  <p className='text-sm'>
    <MaskedText>
      {MAKE_BILL_WORDS.covers(
        item,
        formatCents(cents),
        formatBringDates(dates),
      )}
    </MaskedText>
  </p>
);

function BillFormBody({
  onStartOver,
  isOpen,
  onClose,
  onCancel,
  title,
  editing,
  presetDayKey,
  presetEventId,
  planAhead,
  eventId,
  startsOn,
  noun = 'bill',
  openStep = null,
  page,
  subpage,
  draft,
  presetGroupId,
  fromCost,
  preset,
}: BillFormProps & StartOverProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const [made] = useState(() => ({
    billId: fromCost
      ? getMadeBillId(fromCost.itemId, fromCost.cost.id)
      : generateUuid(),
    moveId: newTransferMoveId(),
  }));
  const [bring, setBring] = useState<Bring | null>(null);
  const today = todayAsUtcDate();
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const groups = useAppSelector((state) => selectGroups(state, today));
  const takenNames = draft?.takenNames?.join('\n') ?? '';
  const quickPicks = useMemo(
    () =>
      getOpenQuickPicks(
        BILL_QUICK_PICKS,
        [
          ...bills.map(({ version }) => version.payload.name),
          ...(takenNames ? takenNames.split('\n') : []),
        ],
        QUICK_PICK_FILLER_WORDS.bill,
        QUICK_PICK_COUNT.bill,
      ),
    [bills, takenNames],
  );
  const groupChoices = getGroupChoices(
    groups.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
    draft?.forName,
  );
  const groupOptions = groupChoices.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const allCards = useAppSelector(selectAllCards);
  const openAccounts = useAppSelector(selectAccounts);
  const isAccountsLoaded = useAppSelector(selectIsAccountsLoaded);
  const level = useAppSelector(selectLevel);
  const isTracking = isTrackingLevel(level);
  const isLink = level === 'link';
  const [nextDue] = useState(() =>
    editing ? getNextDue(editing.payload, today) : null,
  );
  const [savedData] = useState(() =>
    editing ? getEditingData(editing.payload, false) : null,
  );
  const [startData] = useState<BillFormData>(() =>
    editing || draft?.initial || fromCost
      ? {
          ...getEditingData(
            (editing?.payload ??
              draft?.initial ??
              (fromCost
                ? {
                    ...EMPTY_BILL,
                    name: fromCost.cost.name,
                    priority: fromCost.horizon.priority,
                    amount: fromCost.cost.amount,
                    timing: {
                      kind: 'date',
                      schedule: {
                        ...fromCost.cost.schedule,
                        anchor: fromCost.firstDueOn,
                      },
                    },
                  }
                : EMPTY_BILL)) as BillSealed,
            editing === undefined,
          ),
          accountId: keepPullAccountId(
            (editing?.payload ?? draft?.initial)?.accountId,
            openAccounts,
            isAccountsLoaded,
          ),
          ...(draft?.forName
            ? { group: toGroupAnswer(draft.forName.current, groupChoices) }
            : {}),
          ...(nextDue === null ? {} : { startDate: toDateInputValue(nextDue) }),
        }
      : {
          name: preset?.name ?? '',
          amount:
            preset?.amountCents != null
              ? toAmountDraft(
                  {
                    lowCents: preset.amountCents,
                    highCents: preset.amountCents,
                  },
                  null,
                )
              : EMPTY_AMOUNT_DRAFT,
          priority: preset?.priority ?? 'should',
          startDate:
            preset?.dueOn != null
              ? toDateInputValue(preset.dueOn)
              : startsOn === undefined
                ? ''
                : toDateInputValue(startsOn),
          isLater: false,
          frequency: null,
          everyCount: '',
          everyUnit: 'months',
          endKind: 'never',
          endDate: '',
          endCount: '',
          funding: 'suggested',
          dayKeys: [],
          paidFrom: 'spread',
          payValue: '',
          emoji: preset?.emoji ?? null,
          group: { choice: presetGroupId ?? '', newText: '' },
          paidByCardId: null,
          accountId: null,
          paysItself: false,
          setAside: '',
          payOnDay: null,
          keptInAccountId: null,
        },
  );
  const startsChosen =
    editing !== undefined ||
    draft !== undefined ||
    fromCost !== undefined ||
    preset?.priority !== undefined;
  const draftKey =
    draft || fromCost || preset
      ? null
      : `${FORM_DRAFT_PREFIX}${noun}:${editing?.itemId ?? 'new'}`;
  // A new form's draft doesn't depend on the day or the door it was opened from; an edit's is tied to the record.
  const draftBase = editing ? savedData : null;
  const kept = useFormDraft({
    key: draftKey,
    base: draftBase,
    parse: parseBillDraft,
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
  );
  const [formData, setFormData, typedData, typed] =
    useFollowingData<BillFormData>({
      restored: kept.restored?.formData,
      startData,
      inForce: inForce ? getEditingData(inForce, false) : startData,
      groups: DATA_GROUPS.bill,
    });
  const [isPriorityChosen, setIsPriorityChosen] = useState(
    kept.restored?.isPriorityChosen ?? startsChosen,
  );
  const [isKeptInChosen, setIsKeptInChosen] = useState(
    (kept.restored?.formData.keptInAccountId ?? null) !== null,
  );
  const [error, setError] = useState<string | null>(null);
  const [changesEl, setChangesEl] = useState<HTMLDivElement | null>(null);
  const [isChangesHidden, setIsChangesHidden] = useState(false);
  useEffect(() => {
    if (!changesEl) return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsChangesHidden(!entry.isIntersecting),
    );
    observer.observe(changesEl);
    return () => observer.disconnect();
  }, [changesEl]);
  const [isSaving, setIsSaving] = useState(false);
  const getLiveEmoji = useLiveEmojiResolver();
  const Shell = page ? EditShell : FormSheet;
  const set = (patch: Partial<BillFormData>) =>
    setFormData((current) => ({ ...current, ...patch }));
  const [isPayOnDayShown, setIsPayOnDayShown] = useState(
    formData.payOnDay !== null,
  );

  const planStance = useAppSelector(selectStance);
  const isOnce = formData.frequency === 'once';
  const isDueWord =
    isOnce || formData.frequency === null || (editing && noun === 'bill');
  const dueDate = formData.isLater
    ? undefined
    : fromDateInputValue(formData.startDate);
  const dueDays = comingDays.filter(
    (day) => dueDate !== undefined && day.on <= dueDate,
  );
  const canChoose = isOnce && dueDays.length > 0;
  const isChosen = canChoose && formData.funding === 'chosen';
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const planStart = useAppSelector(
    (state) => state.runway.plan?.startDate ?? null,
  );
  const setAsideCents = parseMoneyToCents(formData.setAside);
  const startingCents =
    setAsideCents !== null && setAsideCents > 0 ? setAsideCents : 0;
  const openDays = useAppSelector((state) => state.runway.days);
  const store = useStore<RootState>();
  const savedPay =
    editing?.payload.fundedBy.kind === 'pay' ? editing.payload.fundedBy : null;
  const planPayOptions = getPayOptions(plan);
  const payOptions: PayOption[] =
    savedPay &&
    !planPayOptions.some(({ value }) => value === toPayValue(savedPay))
      ? [
          ...planPayOptions,
          {
            value: toPayValue(savedPay),
            fundedBy: savedPay,
            label: describePayChoice(savedPay, plan),
          },
        ]
      : planPayOptions;
  const getPinDates = () =>
    editing
      ? getBillPins(openDays, editing.itemId, flow.effectiveFrom ?? today).map(
          (pin) => formatDateOrdinalUTC(pin.expectedOn),
        )
      : [];
  /** A date that still lands on the saved schedule keeps that schedule (or its first date when the new repeat still lands on the date), so an edit never moves where the bill started counting. */
  const toBillSchedule = (data: BillFormData, frequency: Frequency) => {
    if (data.isLater) return toSchedule(data, frequency, null);
    const picked = fromDateInputValue(data.startDate);
    if (picked === undefined) return undefined;
    const saved = editing?.payload.timing.schedule;
    const isOnSaved =
      saved !== undefined &&
      saved.anchor !== null &&
      saved.kind !== 'once' &&
      occurrences(saved, NO_ENDING, picked, picked).length > 0;
    if (!saved || !isOnSaved) return toSchedule(data, frequency, picked);
    const isSameRepeat =
      frequency === savedData?.frequency &&
      savedData !== null &&
      getEveryMonths(data) === getEveryMonths(savedData);
    if (isSameRepeat) return saved;
    const rebuilt = toSchedule(data, frequency, saved.anchor);
    return occurrences(rebuilt, NO_ENDING, picked, picked).length > 0
      ? rebuilt
      : toSchedule(data, frequency, picked);
  };
  const canPickPay = !isOnce && formData.frequency !== null;
  const savedFundedBy = editing?.payload.fundedBy.kind ?? null;
  const canAskPaidFrom =
    canPickPay &&
    (savedFundedBy === 'lastBefore' ||
      savedFundedBy === 'pay' ||
      (dueDate !== undefined &&
        formData.frequency !== null &&
        hasPaysToChoose(
          comingDays,
          toBillSchedule(formData, formData.frequency) ??
            toSchedule(formData, formData.frequency, dueDate),
          today,
          getOneTimePayIds(plan),
        )));
  const isPayMissing =
    canPickPay &&
    formData.paidFrom === 'pay' &&
    !payOptions.some(({ value }) => value === formData.payValue);
  const paidFromChoices = paidFromOptions.filter(
    ({ value }) => value !== 'pay' || payOptions.length > 0,
  );
  const pickedCount = dueDays.filter((day) =>
    formData.dayKeys.includes(day.dayKey),
  ).length;
  const isFundingUntouched =
    editing !== undefined &&
    formData.funding === startData.funding &&
    formData.startDate === startData.startDate &&
    formData.frequency === startData.frequency &&
    getEveryMonths(formData) === getEveryMonths(startData) &&
    formData.isLater === startData.isLater &&
    JSON.stringify(formData.dayKeys) === JSON.stringify(startData.dayKeys);
  const heldCents = fromCost ? Math.max(0, fromCost.shareCents) : 0;
  const isBringAsked = fromCost !== undefined && heldCents > 0;
  const bringChoice: Bring | null = isBringAsked ? bring : 'no';
  const blocker =
    getBlocker(
      formData,
      isPayMissing,
      parseAmountDraft(formData.amount) !== null,
      today,
      isChosen && !isFundingUntouched,
      pickedCount,
      editing !== undefined,
      noun,
    ) ?? (fromCost && bringChoice === null ? MAKE_BILL_WORDS.pickBring : null);

  const getPaidFromSummary = () => {
    if (formData.paidFrom === 'spread' && savedFundedBy === 'chosen')
      return BILL_FUNDING_LABELS.chosen;
    if (formData.paidFrom === 'pay') {
      return (
        payOptions.find(({ value }) => value === formData.payValue)?.label ??
        PAID_FROM_WORDS.pay
      );
    }
    return PAID_FROM_WORDS[formData.paidFrom];
  };

  const isFeeBill = editing !== undefined && isCardFeeBill(editing.payload);
  const savedCardId = editing?.payload.paidByCardId ?? null;
  const cardOptions = allCards.filter(
    (card) =>
      card.archivedAt === null ||
      card.id === savedCardId ||
      card.id === formData.paidByCardId,
  );
  const nameOfCard = (id: string | null) => {
    const found = allCards.find((card) => card.id === id);
    return found ? getCardName(found, allCards) : CARD_WORDS.cashOrDebit;
  };

  const accountOptions = getPullAccounts(openAccounts);
  const accountId = keepPullAccountId(
    formData.accountId,
    openAccounts,
    isAccountsLoaded,
  );
  const shownCards = isTracking ? cardOptions : [];
  const shownAccounts =
    accountOptions.length >= 2 || isLink ? accountOptions : [];
  const noPayWayLabel =
    shownAccounts.length > 0 || isLink
      ? ACCOUNT_WORDS.payFromNone
      : BILL_PAY_WORDS.fromBank;
  const payWay =
    shownCards.find((card) => card.id === formData.paidByCardId)?.id ??
    shownAccounts.find((account) => account.id === accountId)?.id ??
    NO_PAY_WAY_VALUE;
  const nameOfPayWay = (id: string) =>
    id === NO_PAY_WAY_VALUE
      ? noPayWayLabel
      : shownCards.some((card) => card.id === id)
        ? nameOfCard(id)
        : (shownAccounts.find((account) => account.id === id)?.name ??
          noPayWayLabel);

  const asksKeptIn = (accountCount: number) =>
    editing === undefined &&
    draft === undefined &&
    fromCost === undefined &&
    accountCount >= 2;
  const isKeptInAsked = asksKeptIn(openAccounts.length);
  const keptInAccount =
    openAccounts.find((account) => account.id === formData.keptInAccountId) ??
    null;

  const choosePayWay = (value: string, isCard: boolean, isAccount: boolean) =>
    set({
      ...(isTracking ? { paidByCardId: isCard ? value : null } : {}),
      ...(shownAccounts.length > 0 || isAccount
        ? { accountId: isAccount ? value : null }
        : {}),
      ...(asksKeptIn(selectAccounts(store.getState()).length) && !isKeptInChosen
        ? { keptInAccountId: isAccount ? value : null }
        : {}),
    });
  const fitsPayWay = ({ kind, id }: AddedRecord) =>
    kind === 'card' ||
    getPullAccounts(selectAccounts(store.getState())).some(
      (account) => account.id === id,
    );

  const startMin = editing ? undefined : toDateInputValue(today);
  const dayOptions = dueDays.map((day) => ({
    value: day.dayKey,
    label: `${formatDateOrdinalUTC(day.on)} · ${day.sourceName ?? day.payLineName}`,
  }));
  const isDueValid =
    formData.isLater ||
    (dueDate !== undefined && (editing !== undefined || dueDate >= today));
  const getDueSummary = (on: number) => {
    const schedule =
      formData.frequency === null
        ? undefined
        : toBillSchedule(formData, formData.frequency);
    const day = schedule ? describeDueAnswer(schedule, on) : null;
    return day ?? formatDateOrdinalUTC(on);
  };
  const canLater =
    editing === undefined
      ? fromCost === undefined
      : editing.payload.timing.schedule.anchor === null;

  const resolveGroup = (data: BillFormData) =>
    resolveGroupChoice(data.group.choice, data.group.newText, groupChoices);
  /** The priority the person chose, else the starting priority of the group the bill joins, else the default. */
  const getPriority = (data: BillFormData): Priority => {
    if (isPriorityChosen) return data.priority;
    const { groupId } = resolveGroup(data);
    const startsWith = groups.find(({ item }) => item.id === groupId)?.version
      .payload.startingPriority;
    return startsWith ?? data.priority;
  };
  const getGroupName = (data: BillFormData) =>
    resolveGroup(data).name || FORM_FLOW_WORDS.noGroup;

  const bringAmount = parseAmountDraft(formData.amount);
  const bringDates =
    fromCost &&
    bringAmount !== null &&
    formData.frequency !== null &&
    dueDate !== undefined &&
    isRepeatAnswered(formData)
      ? listCoveredFrom(
          toSchedule(formData, formData.frequency, dueDate),
          bringAmount,
          dueDate,
          heldCents,
          getStanceOverride(formData.amount) ?? planStance,
        )
      : [];
  const itemName = fromCost?.horizon.name ?? '';
  const isFreeInstead = fromCost !== undefined && !fromCost.hasOtherOpenCost;
  const bringYesTitle =
    bringDates.length === 0
      ? MAKE_BILL_WORDS.yesPart(
          dueDate === undefined ? '' : formatDateOrdinalUTC(dueDate),
        )
      : MAKE_BILL_WORDS.yesCovers(formatBringDates(bringDates));
  const bringNoTitle = isFreeInstead
    ? MAKE_BILL_WORDS.noFree
    : MAKE_BILL_WORDS.noLeave(itemName);
  const bringStep: QuestionStep[] = isBringAsked
    ? [
        {
          id: 'bring',
          title: mask(
            MAKE_BILL_WORDS.bringTitle(itemName, formatCents(heldCents)),
          ),
          summaryLabel: MAKE_BILL_WORDS.bringLabel,
          summaryValue:
            bring === null
              ? ''
              : bring === 'yes'
                ? bringYesTitle
                : bringNoTitle,
          isAnswered: bring !== null,
          blocker: MAKE_BILL_WORDS.pickBring,
          render: ({ moveOn }) => (
            <ChoiceCards
              options={[
                {
                  value: 'yes' as const,
                  title: bringYesTitle,
                  body: mask(
                    MAKE_BILL_WORDS.yesBody(
                      formatCents(heldCents),
                      formData.name.trim() || fromCost?.cost.name || '',
                    ),
                  ),
                },
                {
                  value: 'no' as const,
                  title: bringNoTitle,
                  body: mask(
                    isFreeInstead
                      ? MAKE_BILL_WORDS.noFreeBody(formatCents(heldCents))
                      : MAKE_BILL_WORDS.noLeaveBody(
                          itemName,
                          formatCents(heldCents),
                        ),
                  ),
                },
              ]}
              value={bring}
              onChange={(value) => {
                setBring(value);
                moveOn();
              }}
            />
          ),
        },
      ]
    : [];

  const allSteps: QuestionStep[] = [
    ...bringStep,
    {
      id: 'name',
      title: FORM_FLOW_WORDS.nameTitle,
      summaryLabel: FORM_FLOW_WORDS.name,
      summaryValue: formData.name.trim(),
      isAnswered: formData.name.trim() !== '',
      blocker: formData.name.trim() === '' ? FORM_FLOW_WORDS.needsName : null,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <Input
            variant='outline'
            aria-label={FORM_FLOW_WORDS.name}
            placeholder={
              noun === 'bill' ? (quickPicks[0]?.name ?? 'Rent') : 'Vet visit'
            }
            maxLength={MAX_NAME_LENGTH}
            value={formData.name}
            onChange={(event) => set({ name: event.target.value })}
          />
          {noun === 'bill' && !editing && (
            <SuggestionChips
              label={FORM_FLOW_WORDS.commonBills}
              help={FORM_FLOW_WORDS.quickPicksHelp}
              emptyNote={FORM_FLOW_WORDS.quickPicksEmpty}
              suggestions={quickPicks.map(toPickLabel)}
              onPick={(pick) => {
                const found = quickPicks.find(
                  (entry) => toPickLabel(entry) === pick,
                );
                if (!found) return;
                if ('priority' in found) setIsPriorityChosen(true);
                set({
                  name: found.name,
                  emoji: found.emoji,
                  ...('priority' in found ? { priority: found.priority } : {}),
                });
                moveOn();
              }}
            />
          )}
        </div>
      ),
    },
    {
      id: 'amount',
      title:
        noun === 'bill'
          ? FORM_FLOW_WORDS.billAmountTitle
          : FORM_FLOW_WORDS.expenseAmountTitle,
      summaryLabel: FORM_FLOW_WORDS.amount,
      summaryValue: describeAmountDraft(formData.amount),
      isAnswered: parseAmountDraft(formData.amount) !== null,
      blocker:
        getAmountDraftProblem(formData.amount) ?? FORM_FLOW_WORDS.needsAmount,
      render: () => (
        <div className='space-y-2'>
          <RangeAmountField
            isHero
            label={FORM_FLOW_WORDS.amount}
            side='expense'
            planStance={planStance}
            value={formData.amount}
            onChange={(amount) => set({ amount })}
          />
          {draft?.repeatNote && (
            <p className='text-muted-foreground text-sm text-pretty'>
              <MaskedText>{draft.repeatNote}</MaskedText>
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'due',
      title: isOnce ? FORM_FLOW_WORDS.dueTitle : FORM_FLOW_WORDS.nextDueTitle,
      summaryLabel: FORM_FLOW_WORDS.due,
      summaryValue: formData.isLater
        ? FORM_FLOW_WORDS.dueLaterSummary
        : dueDate === undefined
          ? ''
          : getDueSummary(dueDate),
      isAnswered: isDueValid,
      blocker:
        dueDate !== undefined && !isDueValid ? FORM_FLOW_WORDS.pastDay : null,
      render: ({ moveOn }) => (
        <div className='space-y-2'>
          <DateInput
            variant='outline'
            aria-label={isDueWord ? 'Due' : 'Starts'}
            min={startMin}
            value={formData.startDate}
            onChange={(event) =>
              set({
                startDate: event.target.value,
                isLater: false,
                frequency:
                  formData.frequency ?? (noun === 'bill' ? 'monthly' : 'once'),
              })
            }
          />
          {editing && dueDate !== undefined && dueDate < today && (
            <p className='text-muted-foreground text-sm'>
              {FORM_FLOW_WORDS.dayPassed}
            </p>
          )}
          {canLater && !formData.isLater && (
            <RevealChip
              onClick={() => {
                set({
                  startDate: '',
                  isLater: true,
                  frequency:
                    formData.frequency ??
                    (noun === 'bill' ? 'monthly' : 'once'),
                });
                moveOn();
              }}
            >
              {FORM_FLOW_WORDS.dueLater}
            </RevealChip>
          )}
        </div>
      ),
    },
    {
      id: 'repeats',
      title: FORM_FLOW_WORDS.repeatsTitle,
      summaryLabel: FORM_FLOW_WORDS.repeats,
      summaryValue: describeRepeatAnswer(formData),
      isAnswered: isRepeatAnswered(formData),
      blocker:
        formData.frequency === 'custom'
          ? FORM_FLOW_WORDS.pickEvery(formData.everyUnit)
          : FORM_FLOW_WORDS.pickRepeat,
      render: ({ moveOn }) => (
        <div className='space-y-2'>
          <PillGroup
            label='Repeats'
            options={frequencyOptions}
            value={formData.frequency}
            onChange={(frequency) => {
              set({ frequency });
              if (frequency !== 'custom') moveOn();
            }}
          />
          {formData.frequency === 'custom' && (
            <div className='flex items-center gap-2'>
              <span className='text-sm'>{FORM_FLOW_WORDS.every}</span>
              <div className='w-20 shrink-0'>
                <Input
                  type='number'
                  inputMode='numeric'
                  min={formData.everyUnit === 'years' ? 1 : 2}
                  max={
                    formData.everyUnit === 'years'
                      ? MAX_EVERY_MONTHS / 12
                      : MAX_EVERY_MONTHS
                  }
                  variant='outline'
                  aria-label={FORM_FLOW_WORDS.everyCount}
                  placeholder={formData.everyUnit === 'years' ? '2' : '3'}
                  autoFocus={!page}
                  value={formData.everyCount}
                  onChange={(event) => set({ everyCount: event.target.value })}
                />
              </div>
              <div className='shrink-0'>
                <PillGroup
                  label={FORM_FLOW_WORDS.everyUnit}
                  options={everyUnitOptions}
                  value={formData.everyUnit}
                  isThin
                  onChange={(everyUnit) => set({ everyUnit })}
                />
              </div>
            </div>
          )}
          {draft?.repeatNote && (
            <p className='text-muted-foreground text-sm text-pretty'>
              <MaskedText>{draft.repeatNote}</MaskedText>
            </p>
          )}
        </div>
      ),
    },
    ...(canPayOnDay(formData.frequency) && !formData.isLater
      ? [
          {
            id: 'payOn',
            title: FORM_FLOW_WORDS.payOnTitle,
            summaryLabel: FORM_FLOW_WORDS.payOn,
            summaryValue: describePayOnDay(formData.payOnDay),
            isAnswered: true,
            isPreAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <PillGroup
                  label={FORM_FLOW_WORDS.payOnTitle}
                  options={payOnOptions}
                  value={isPayOnDayShown ? 'day' : 'due'}
                  onChange={(choice) => {
                    if (choice === 'due') {
                      set({ payOnDay: null });
                      setIsPayOnDayShown(false);
                      moveOn();
                      return;
                    }
                    setIsPayOnDayShown(true);
                  }}
                />
                {isPayOnDayShown && (
                  <MonthDayGrid
                    label={FORM_FLOW_WORDS.payOnDayLabel}
                    value={formData.payOnDay}
                    onPick={(payOnDay) => {
                      set({ payOnDay });
                      moveOn();
                    }}
                  />
                )}
              </div>
            ),
          },
        ]
      : []),
    ...(isOnce || formData.frequency === null
      ? []
      : [
          {
            id: 'ends',
            title: FORM_FLOW_WORDS.endsTitle,
            summaryLabel: FORM_FLOW_WORDS.ends,
            summaryValue: describeEnding(formData),
            isAnswered: buildEnding(formData) !== null,
            blocker: FORM_FLOW_WORDS.finishEnding,
            isPreAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <PillGroup
                  label='Ends'
                  options={endingOptions}
                  value={formData.endKind}
                  onChange={(endKind) => {
                    set({ endKind });
                    if (buildEnding({ ...formData, endKind }) !== null)
                      moveOn();
                  }}
                />
                {formData.endKind === 'date' && (
                  <DateInput
                    variant='outline'
                    aria-label='Last payment'
                    min={formData.startDate || undefined}
                    value={formData.endDate}
                    onChange={(event) => set({ endDate: event.target.value })}
                  />
                )}
                {formData.endKind === 'count' && (
                  <Input
                    type='number'
                    inputMode='numeric'
                    min={1}
                    max={MAX_ENDING_COUNT}
                    variant='outline'
                    aria-label='How many payments'
                    placeholder='How many payments, like 6'
                    value={formData.endCount}
                    onChange={(event) => set({ endCount: event.target.value })}
                  />
                )}
              </div>
            ),
          },
        ]),
    ...(canChoose
      ? [
          {
            id: 'funding',
            title: FORM_FLOW_WORDS.fundingTitle,
            summaryLabel: FORM_FLOW_WORDS.funding,
            summaryValue: isChosen
              ? `${BILL_FUNDING_LABELS.chosen} · ${pickedCount}`
              : BILL_FUNDING_LABELS.suggested,
            isAnswered: !isChosen || pickedCount > 0,
            blocker: FORM_FLOW_WORDS.pickDays,
            isPreAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <PillGroup
                  label='Funded from'
                  options={fundingOptions}
                  value={formData.funding}
                  onChange={(funding) => {
                    set({ funding });
                    if (funding !== 'chosen' || pickedCount > 0) moveOn();
                  }}
                />
                {isChosen && (
                  <div className='space-y-2'>
                    <p className='text-muted-foreground text-xs'>
                      Which income days
                    </p>
                    <MultiPillGroup
                      label='Which income days'
                      options={dayOptions}
                      values={formData.dayKeys}
                      onChange={(values) =>
                        set({ dayKeys: values.slice(0, MAX_CHOSEN_DAYS) })
                      }
                    />
                  </div>
                )}
              </div>
            ),
          },
        ]
      : canAskPaidFrom
        ? [
            {
              id: 'funding',
              title: PAID_FROM_WORDS.title,
              summaryLabel: PAID_FROM_WORDS.summaryLabel,
              summaryValue: getPaidFromSummary(),
              isAnswered: !isPayMissing,
              blocker: PAID_FROM_WORDS.pickPay,
              isPreAnswered: true,
              render: ({ moveOn }: QuestionControls) => (
                <div className='space-y-3'>
                  <div
                    role='radiogroup'
                    aria-label={PAID_FROM_WORDS.label}
                    className='space-y-2'
                  >
                    {paidFromChoices.map(({ value, label }) => (
                      <ChoiceCard
                        key={value}
                        label={label}
                        meaning={PAID_FROM_WORDS[`${value}Meaning`]}
                        isChosen={formData.paidFrom === value}
                        onPick={() => {
                          set({ paidFrom: value });
                          if (value !== 'pay') moveOn();
                        }}
                      />
                    ))}
                  </div>
                  {getPinDates().length > 0 &&
                    (formData.paidFrom !== startData.paidFrom ||
                      formData.payValue !== startData.payValue) && (
                      <p className='text-muted-foreground text-xs'>
                        {PAID_FROM_WORDS.replacesPins(getPinDates())}
                      </p>
                    )}
                  {formData.paidFrom === 'pay' && (
                    <div ref={scrollIntoSight} className='space-y-2'>
                      <p className='text-muted-foreground text-xs'>
                        {PAID_FROM_WORDS.whichPay}
                      </p>
                      <p className='text-muted-foreground text-xs'>
                        {PAID_FROM_WORDS.onlyRepeating}
                      </p>
                      <PillGroup
                        label={PAID_FROM_WORDS.whichPay}
                        options={payOptions.map(({ value, label }) => ({
                          value,
                          label,
                        }))}
                        value={formData.payValue}
                        onChange={(payValue) => {
                          set({ payValue });
                          moveOn();
                        }}
                      />
                    </div>
                  )}
                </div>
              ),
            },
          ]
        : []),
    ...(editing || draft || fromCost
      ? []
      : [
          {
            id: 'setAside',
            title: BILL_SET_ASIDE_WORDS.addTitle,
            summaryLabel: BILL_SET_ASIDE_WORDS.addLabel,
            summaryValue:
              setAsideCents !== null && setAsideCents > 0
                ? formatCentsShort(setAsideCents)
                : BILL_SET_ASIDE_WORDS.addNone,
            isAnswered:
              formData.setAside.trim() === '' ||
              (setAsideCents !== null && setAsideCents <= MAX_PURCHASE_CENTS),
            isPreAnswered: true,
            blocker: FORM_FLOW_WORDS.badAmount,
            render: () => (
              <AmountField
                isHero
                label={BILL_SET_ASIDE_WORDS.addAmount}
                value={formData.setAside}
                onChange={(setAside) => set({ setAside })}
              />
            ),
          } satisfies QuestionStep,
        ]),
    ...(draft && !draft.forName
      ? []
      : [
          {
            id: 'group',
            title: FORM_FLOW_WORDS.groupTitle,
            summaryLabel: FORM_FLOW_WORDS.group,
            summaryValue: getGroupName(formData),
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
          },
        ]),
    {
      id: 'priority',
      title: FORM_FLOW_WORDS.priorityTitle,
      summaryLabel: FORM_FLOW_WORDS.priority,
      summaryValue: (
        <span className='inline-flex items-center gap-1.5'>
          <PriorityMark kind={getPriority(formData)} size='small' />
          {PRIORITY_LABELS[getPriority(formData)]}
        </span>
      ),
      summaryText: PRIORITY_LABELS[getPriority(formData)],
      isAnswered: true,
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
    ...(shownCards.length > 0 || shownAccounts.length > 0 || isTracking
      ? [
          {
            id: 'paidWith',
            title: BILL_PAY_WORDS.title,
            summaryLabel: BILL_PAY_WORDS.label,
            summaryValue: `${nameOfPayWay(payWay)}${isTracking && formData.paysItself ? ` · ${AUTO_PAY_WORDS.formSummary}` : ''}`,
            isAnswered: true,
            isPreAnswered: !(isLink && editing === undefined),
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-4'>
                {isLink && editing === undefined && (
                  <p className='text-muted-foreground text-sm'>
                    {isKeptInAsked && shownAccounts.length > 0
                      ? BILL_PAY_WORDS.linkNote
                      : BILL_PAY_WORDS.linkNoteNoKeep}
                  </p>
                )}
                {(shownCards.length > 0 || shownAccounts.length > 0) && (
                  <BankChoiceList
                    label={BILL_PAY_WORDS.label}
                    choices={[
                      {
                        id: NO_PAY_WAY_VALUE,
                        name: noPayWayLabel,
                        line: null,
                        bank: null,
                        icon:
                          shownAccounts.length > 0 || isLink ? undefined : (
                            <Landmark />
                          ),
                      },
                      ...shownCards.map((card) =>
                        toCardChoice(
                          card,
                          getCardName(card, allCards),
                          card.lastFour
                            ? ACCOUNT_WORDS.withLastFour(
                                BILL_PAY_WORDS.cardDetail,
                                card.lastFour,
                              )
                            : BILL_PAY_WORDS.cardDetail,
                        ),
                      ),
                      ...shownAccounts.map(toAccountChoice),
                    ]}
                    value={payWay}
                    onChange={(value) => {
                      choosePayWay(
                        value,
                        shownCards.some((card) => card.id === value),
                        shownAccounts.some((account) => account.id === value),
                      );
                      if (!isTracking) moveOn();
                    }}
                  />
                )}
                {!isFeeBill && (
                  <AddHereDoor
                    kinds={isTracking ? ['card', 'account'] : ['account']}
                    fits={fitsPayWay}
                    onAdded={({ kind, id }) => {
                      choosePayWay(id, kind === 'card', kind === 'account');
                      if (!isTracking) moveOn();
                    }}
                  />
                )}
                {isTracking && (
                  <div className='flex items-start justify-between gap-3'>
                    <div className='min-w-0 space-y-0.5'>
                      <p className='font-medium'>{AUTO_PAY_WORDS.formToggle}</p>
                      <p className='text-muted-foreground text-sm'>
                        {AUTO_PAY_WORDS.formLine}
                      </p>
                    </div>
                    <AppToggle
                      aria-label={AUTO_PAY_WORDS.formToggle}
                      checked={formData.paysItself}
                      onCheckedChange={(paysItself) => set({ paysItself })}
                    />
                  </div>
                )}
              </div>
            ),
          },
        ]
      : []),
    ...(isKeptInAsked
      ? [
          {
            id: 'keptIn',
            title: HOLDS_PROMPT_WORDS.formTitle,
            summaryLabel: ACCOUNT_WORDS.keptInLabel,
            summaryValue: keptInAccount?.name ?? HOLDS_PROMPT_WORDS.notSure,
            isAnswered: true,
            isPreAnswered: keptInAccount !== null && !isKeptInChosen,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <p className='text-muted-foreground text-sm'>
                  {HOLDS_PROMPT_WORDS.pickerNote.bill}
                </p>
                <AccountPicker
                  label={ACCOUNT_WORDS.keptInLabel}
                  accounts={openAccounts}
                  none={{
                    value: NO_PAY_WAY_VALUE,
                    label: HOLDS_PROMPT_WORDS.notSure,
                  }}
                  value={keptInAccount?.id ?? NO_PAY_WAY_VALUE}
                  onChange={(value) => {
                    setIsKeptInChosen(true);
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
                    setIsKeptInChosen(true);
                    set({ keptInAccountId: id });
                    moveOn();
                  }}
                />
              </div>
            ),
          },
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
          placeholder='🏠'
          maxLength={MAX_EMOJI_LENGTH}
        />
      ),
    },
  ];
  const steps = isFeeBill
    ? allSteps.filter(({ id }) => id === 'priority' || id === 'funding')
    : allSteps;
  const [isAll, setIsAll] = useState(false);
  const maskNote = (note: string | null | undefined) =>
    note ? mask(note) : null;
  const questions = useQuestionFlow({
    steps: maskSummaries(
      fromCost ? steps.filter(({ id }) => id !== 'due') : steps,
      isHidden,
    ),
    startFolded: editing !== undefined || !!draft?.initial,
    foldAnswered:
      kept.restored !== null || fromCost !== undefined || preset !== undefined,
    initialOpenId: draft?.openStep ?? null,
  });

  const getChosenKeys = (picked: string[]) =>
    comingDays
      .filter(
        (day) =>
          dueDate !== undefined &&
          day.on <= dueDate &&
          picked.includes(day.dayKey),
      )
      .map((day) => day.dayKey);

  const getFundedBy = (data: BillFormData): BillFundedBy => {
    if (isChosen)
      return isFundingUntouched && editing
        ? editing.payload.fundedBy
        : { kind: 'chosen', dayKeys: getChosenKeys(data.dayKeys) };
    if (!canPickPay) return { kind: 'suggested' };
    if (data.paidFrom === 'lastBefore') return { kind: 'lastBefore' };
    if (
      data.paidFrom === 'spread' &&
      editing?.payload.fundedBy.kind === 'chosen'
    )
      return editing.payload.fundedBy;
    const found = payOptions.find(({ value }) => value === data.payValue);
    return data.paidFrom === 'pay' && found
      ? found.fundedBy
      : { kind: 'suggested' };
  };

  const buildBill = (data: BillFormData): BillSealed | null => {
    const amount = parseAmountDraft(data.amount);
    const ending = buildEnding(data);
    const schedule =
      data.frequency === null
        ? undefined
        : toBillSchedule(data, data.frequency);
    if (
      amount === null ||
      schedule === undefined ||
      !ending ||
      !isRepeatAnswered(data)
    )
      return null;

    const priority = getPriority(data);
    const orderIndex =
      editing && editing.payload.priority === priority
        ? editing.payload.orderIndex
        : getNextTierRank([...bills, ...envelopes, ...goals], priority);
    const { groupId, newGroup } = resolveGroup(data);
    const fundedBy: BillFundedBy = getFundedBy(data);
    const result: BillSealed = {
      name: data.name.trim(),
      emoji: data.emoji?.trim() || null,
      priority,
      orderIndex,
      amount,
      timing: {
        kind: 'date',
        schedule,
      },
      ending,
      fundedBy,
      stanceOverride: getStanceOverride(data.amount),
      groupId: draft ? null : (groupId ?? (newGroup ? NEW_GROUP_ID : null)),
      paidByCardId: data.paidByCardId,
      accountId: keepPullAccountId(
        data.accountId,
        openAccounts,
        isAccountsLoaded,
      ),
      paysItself: isTracking ? data.paysItself : startData.paysItself,
      ...(editing
        ? editing.payload.startingCents === undefined
          ? {}
          : { startingCents: editing.payload.startingCents }
        : planStart !== null || startingCents === 0
          ? {}
          : { startingCents }),
      payOnDay:
        canPayOnDay(data.frequency) && !data.isLater ? data.payOnDay : null,
    };
    if (isFeeBill && editing) {
      const locked = editing.payload;
      return {
        ...result,
        name: locked.name,
        emoji: locked.emoji,
        amount: locked.amount,
        timing: locked.timing,
        ending: locked.ending,
        stanceOverride: locked.stanceOverride,
        groupId: locked.groupId,
        paidByCardId: locked.paidByCardId ?? null,
        accountId: locked.accountId ?? null,
        paysItself: locked.paysItself === true,
        cardFeeOf: locked.cardFeeOf ?? null,
      };
    }
    return result;
  };

  const built = blocker === null ? buildBill(formData) : null;
  const candidate =
    built && editing
      ? holdUntouched('bill', built, inForce ?? editing.payload, typed)
      : built;
  const [addedId] = useState(() => generateUuid());
  const addedJson =
    !editing && !draft && !fromCost && candidate
      ? toAddedChange(
          addedId,
          'bill',
          candidate,
          today,
          today,
          planStart === null ? 0 : startingCents,
          planStart,
        )
      : null;
  const firstDueOn = candidate?.timing.schedule.anchor ?? null;
  const previewJson =
    fromCost && candidate && firstDueOn !== null && bringChoice !== null
      ? JSON.stringify({
          kind: 'makeBill',
          item: {
            id: made.billId,
            kind: 'bill',
            parentId: null,
            createdAt: today,
            endedAt: null,
            archivedAt: null,
            heldReleasedOn: null,
            becameItemId: null,
          },
          versions: [
            {
              itemId: made.billId,
              kind: 'bill',
              effectiveFrom: today,
              effectiveUntil: null,
              changeId: 'what-if',
              payload: candidate,
            },
            {
              itemId: fromCost.itemId,
              kind: 'horizon',
              effectiveFrom: today,
              effectiveUntil: null,
              changeId: 'what-if',
              payload: setCostBill(
                fromCost.horizon,
                fromCost.cost.id,
                made.billId,
                firstDueOn,
              ),
            },
          ],
          itemId: fromCost.itemId,
          bringCents: bringChoice === 'yes' ? heldCents : 0,
          freeCents: bringChoice === 'no' && isFreeInstead ? heldCents : 0,
          on: today,
        } satisfies PreviewChange)
      : null;
  const isFundingChanged =
    candidate !== null &&
    editing !== undefined &&
    JSON.stringify(candidate.fundedBy) !==
      JSON.stringify(editing.payload.fundedBy);
  const clearStalePins = async (from: number, until: number | null) => {
    if (!user || !editing) return;
    const pins = getBillPins(
      store.getState().runway.days,
      editing.itemId,
      from,
      until,
    );
    if (pins.length === 0) return;
    const encryption = await getRunwayEncryption(user.uid);
    const cleared = await clearBillPins(
      user.uid,
      encryption,
      editing.itemId,
      editing.payload.name,
      pins,
    );
    return {
      cleared,
      billId: editing.itemId,
      billName: editing.payload.name,
    };
  };
  const keepWithChargedAccount = async () => {
    if (!user || !editing || !candidate) return;
    const state = store.getState();
    const accounts = selectAccounts(state);
    const accountId = candidate.accountId ?? null;
    const account = accounts.find(({ id }) => id === accountId) ?? null;
    const billId = editing.itemId;
    if (
      account === null ||
      accounts.length < 2 ||
      account.id === keepPullAccountId(editing.payload.accountId, accounts) ||
      selectHolderById(state)[billId] !== undefined
    )
      return;
    const nameOf = (id: string) => (id === billId ? candidate.name : '');
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await setAccountHolds(
        user.uid,
        encryption,
        account.id,
        (current) => [...current, billId],
        accounts,
        nameOf,
      );
      addToast({
        title: HOLDS_PROMPT_WORDS.keptWithCharge(candidate.name, account.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: HOLDS_PROMPT_WORDS.undo,
          onClick: () =>
            void setAccountHolds(
              user.uid,
              encryption,
              account.id,
              (current) => current.filter((id) => id !== billId),
              selectAccounts(store.getState()),
              nameOf,
            ).catch((undoError: unknown) => {
              console.error(undoError);
              addToast({
                title: HOLDS_PROMPT_WORDS.keptUndoFailed,
                type: 'error',
              });
            }),
        },
      });
    } catch (keptError) {
      console.error(keptError);
      addToast({
        title: HOLDS_PROMPT_WORDS.keptWithChargeFailed(candidate.name),
        type: 'warning',
      });
    }
  };
  const keptIn = useKeptInDraft(
    editing?.itemId ?? '',
    formData.name.trim(),
    kept.restored?.keptInPick,
  );
  const flow = useChangeFlow({
    itemId: editing?.itemId ?? '',
    kind: 'bill',
    current: editing
      ? {
          ...withFields(
            editing.payload,
            inForce ?? editing.payload,
            getPayloadKeys('bill'),
          ),
          paidByCardId: editing.payload.paidByCardId ?? null,
          accountId: keepPullAccountId(
            editing.payload.accountId,
            openAccounts,
            isAccountsLoaded,
          ),
          paysItself: editing.payload.paysItself === true,
          payOnDay: editing.payload.payOnDay ?? null,
        }
      : EMPTY_BILL,
    candidate,
    presetDayKey,
    presetEventId,
    planAhead,
    hasKeptInChange: keptIn.isDirty,
    newGroup: resolveGroup(formData).newGroup,
    onDone: () => {
      if (keptIn.isDirty) void keptIn.save();
      else void keepWithChargedAccount();
      onClose();
    },
    afterSave: isFundingChanged ? clearStalePins : undefined,
    clearsPins: isFundingChanged,
    initialNote: kept.restored?.note,
    initialFrom: kept.restored?.from,
    start,
  });
  const editBlocker = flow.getBlocker(blocker);
  const isChangeDirty =
    flow.note.trim() !== '' ||
    JSON.stringify(flow.from) !== JSON.stringify(flow.initialFrom);
  const isFormDirty =
    JSON.stringify(typedData) !== JSON.stringify(startData) ||
    isChangeDirty ||
    bring !== null;
  const isDirty = isFormDirty || (!!page && keptIn.isDirty);
  const keptValue = useMemo(
    () => ({
      formData: typedData,
      isPriorityChosen,
      note: flow.note,
      from: flow.from,
      keptInPick: keptIn.picked,
    }),
    [typedData, isPriorityChosen, flow.note, flow.from, keptIn.picked],
  );
  useKeepFormDraft({
    isRestored: kept.restored !== null,
    key: draftKey,
    base: draftBase,
    value: keptValue,
    isDirty:
      JSON.stringify(typedData) !== JSON.stringify(startData) ||
      isPriorityChosen !== startsChosen ||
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
      : FORM_FLOW_WORDS.discardNew(noun),
  });
  const quickStep = steps.find((step) => step.id === openStep) ?? null;
  const isQuick = !!editing && openStep !== null;
  const isAsking = !page && !questions.hasReviewed;
  const isFirstDate =
    isQuick && editing?.payload.timing.schedule.anchor === null;
  const isKeptInOnly = !!page && !isFormDirty && keptIn.isDirty;
  const shownBlocker = isKeptInOnly ? null : editing ? editBlocker : blocker;
  const changeSection =
    editing && questions.hasReviewed && !isFirstDate ? (
      <div ref={setChangesEl}>
        <ChangeSection isIdleShown isOpen={quickStep?.id === 'funding'} />
      </div>
    ) : null;

  const handleSubmit = async () => {
    const bill = buildBill(formData);
    if (!bill) return;
    if (draft) {
      draft.onSave(bill, resolveGroup(formData).name || null);
      onClose();
      return;
    }
    if (!user) return;
    // A cost made a bill, a link, money set aside and Kept in are transactions, which can't queue.
    const needsServer =
      !!fromCost ||
      !!eventId ||
      (planStart !== null && startingCents > 0) ||
      (isKeptInAsked && keptInAccount !== null);
    if (!navigator.onLine && needsServer) {
      setError(CHANGE_WORDS.addOffline);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      if (fromCost) {
        const state = store.getState();
        const live = selectHorizonItems(state, today).find(
          ({ item }) => item.id === fromCost.itemId,
        )?.version.payload;
        const cost = live?.costs.find(({ id }) => id === fromCost.cost.id);
        const anchor = bill.timing.schedule.anchor;
        if (!live || !cost || cost.becameBillId !== null || anchor === null) {
          throw new Error(MAKE_BILL_WORDS.alreadyDone);
        }
        const livePayments =
          selectCostPayments(state, today)[fromCost.itemId] ?? [];
        const liveNext = livePayments.find(
          ({ costId, paid }) => costId === cost.id && paid === null,
        );
        if (
          !liveNext ||
          liveNext.dueOn !== anchor ||
          getMakeBillBlock(
            livePayments.filter(({ costId }) => costId === cost.id),
            today,
          ) !== null
        ) {
          throw new Error(MAKE_BILL_WORDS.changed);
        }
        const shareCents = getCostShare(
          live,
          cost.id,
          selectBalances(state).assignedByItem[fromCost.itemId] ?? 0,
          livePayments,
        );
        const isFreeLive = !hasOtherOpenCost(
          live,
          cost.id,
          today,
          selectStance(state),
          selectCostPaid(state)[fromCost.itemId] ?? [],
        );
        const bringCents = bringChoice === 'yes' ? shareCents : 0;
        const freeCents = bringChoice === 'no' && isFreeLive ? shareCents : 0;
        await makeCostABill(user.uid, encryption, {
          billId: made.billId,
          moveId: made.moveId,
          itemId: fromCost.itemId,
          itemName: live.name,
          costName: cost.name,
          horizon: setCostBill(live, cost.id, made.billId, anchor),
          bill,
          newGroup: resolveGroup(formData).newGroup,
          bringCents,
          freeCents,
          startDate: today,
          baseVersionId: selectHorizonVersionId(state, fromCost.itemId, today),
        });
        addToast({
          title:
            bringCents > 0
              ? MAKE_BILL_WORDS.made(bill.name, formatCents(bringCents))
              : freeCents > 0
                ? MAKE_BILL_WORDS.madeFree(
                    bill.name,
                    live.name,
                    formatCents(freeCents),
                  )
                : MAKE_BILL_WORDS.made(bill.name, null),
          type: 'success',
        });
        onClose();
        return;
      }
      const { billId } = await createBill(user.uid, encryption, {
        startDate: today,
        bill,
        newGroup: resolveGroup(formData).newGroup,
        link: getEventLink(
          selectAllHorizonItems(store.getState(), today),
          eventId ?? null,
          {
            today,
            itemName: bill.name,
            what: PART_OF_WORDS.starts,
            from: getFirstMoneyDay({
              itemId: '',
              createdAt: 0,
              effectiveFrom: today,
              effectiveUntil: null,
              id: '',
              changeId: '',
              kind: 'bill',
              payload: bill,
            }),
          },
        ),
      });
      if (planStart !== null && startingCents > 0) {
        const warnNotRecorded = () =>
          addToast({
            title: BILL_SET_ASIDE_WORDS.notRecorded(bill.name),
            type: 'warning',
          });
        await settleQueuedWrite(
          recordHolding(user.uid, encryption, planStart, {
            holding: 'bill',
            refId: billId,
            amountCents: startingCents,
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
            (current) => [...current, billId],
            openAccounts,
            (id) => (id === billId ? bill.name : ''),
          ).catch((keptError) => {
            console.error(keptError);
            addToast({
              title: HOLDS_PROMPT_WORDS.formNotSaved(bill.name),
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
          'This bill did not save. Nothing was changed.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const flowValue = {
    flow,
    itemId: editing?.itemId ?? '',
    kind: 'bill' as const,
    candidate,
    warningActions: (
      <div className='flex flex-wrap gap-2'>
        {formData.paidFrom !== 'spread' && (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            onClick={() => set({ paidFrom: 'spread', payValue: '' })}
          >
            {PAID_FROM_WORDS.keepSpread}
          </Button>
        )}
        {payOptions.length > 0 && (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            onClick={() => set({ paidFrom: 'pay', payValue: '' })}
          >
            {PAID_FROM_WORDS.pickAnother}
          </Button>
        )}
      </div>
    ),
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
              })
            ) : isQuick && quickStep ? (
              <QuickChange
                step={quickStep}
                flow={questions}
                rowIds={
                  isFeeBill
                    ? quickStep.id === 'funding'
                      ? []
                      : ['funding']
                    : quickStep.id === 'funding'
                      ? []
                      : ['name', 'due', 'repeats']
                }
                after={changeSection}
                isAfterFirst={flow.isPlanning}
                isAll={isAll}
                onAll={() => setIsAll(true)}
                onBack={() => setIsAll(false)}
                isFirstDate={isFirstDate}
              />
            ) : (
              <>
                {openStep !== null && editing && (
                  <BackLink onBack={() => setIsAll(false)} />
                )}
                {fromCost && (
                  <SummaryRow
                    label={MAKE_BILL_WORDS.firstDue}
                    detail={MAKE_BILL_WORDS.firstDueDetail}
                  >
                    {formatDateOrdinalUTC(fromCost.firstDueOn)}
                  </SummaryRow>
                )}
                <QuestionFlow flow={questions} />
              </>
            )}
            {fromCost && !isAsking && previewJson !== null && (
              <EffectPreview
                changeJson={previewJson}
                lead={
                  bringChoice === 'yes' && bringDates.length > 0 ? (
                    <CoversLine
                      item={itemName}
                      cents={heldCents}
                      dates={bringDates}
                    />
                  ) : null
                }
              />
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
                        flow.warningHint ??
                        (isChangesHidden && !isAsking && !flow.isUnchanged
                          ? PAID_FROM_WORDS.seeChanges
                          : null))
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
                        disabled={
                          isSaving ||
                          shownBlocker !== null ||
                          (isFirstDate && dueDate === undefined)
                        }
                        onClick={() => {
                          if (isFirstDate) {
                            void flow.save(null);
                            return;
                          }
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
                        {isFirstDate
                          ? 'Save'
                          : editing
                            ? flow.isMoneyless || (page && !isFormDirty)
                              ? page
                                ? EDIT_PAGE_WORDS.save
                                : 'Save'
                              : CHANGE_WORDS.review
                            : fromCost
                              ? MAKE_BILL_WORDS.primary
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

const BillForm = withStartOver(BillFormBody);

export default BillForm;
