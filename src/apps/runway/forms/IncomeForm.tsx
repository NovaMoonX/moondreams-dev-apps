import { ListChecks, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';

import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import ChoiceCards from '@apps/runway/components/ChoiceCards';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import AccountPicker from '@apps/runway/components/AccountPicker';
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
import { store, useAppSelector } from '@/store';
import { getEventLink } from '@apps/runway/utils/eventLink';
import {
  selectAllHorizonItems,
  selectComingDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  ACCOUNT_WORDS,
  CHANGE_WORDS,
  DEFAULT_PAY_LINE_NAME,
  FORM_DRAFT_PREFIX,
  FORM_FLOW_WORDS,
  HOURLY_WORDS,
  INCOME_ENDING_LABELS,
  INCOME_ENDINGS,
  INCOME_FREQUENCIES,
  MAX_ENDING_COUNT,
  MAX_NAME_LENGTH,
  PAUSE_BILL_WORDS,
  PAUSE_PAY_WORDS,
  SCHEDULE_LABELS,
  PART_OF_WORDS,
} from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  createIncome,
  type CreateIncomeInput,
} from '@apps/runway/store/actions/itemActions';
import { LAST_DAY, toOrdinal } from '@apps/runway/utils/monthDays';
import { toGroupAnswer } from '@apps/runway/utils/groupChoice';
import {
  isAmountDraft,
  isFlag,
  isNullableOneOf,
  isOneOf,
  isPickOrCreate,
  isNullableText,
  isText,
  readDraftFields,
  withDraftDefaults,
  readKeptWithChange,
} from '@apps/runway/forms/draftParse';
import type { DraftSink } from '@apps/runway/forms/draftSink';
import {
  withStartOver,
  type StartOverProps,
} from '@apps/runway/forms/withStartOver';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import ChangeReason from '@apps/runway/components/ChangeReason';
import BackLink from '@/components/BackLink';
import QuickChange from '@apps/runway/components/QuickChange';
import ChangeSection from '@apps/runway/components/ChangeSection';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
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
  getPayStartOptions,
  getPlanAheadFrom,
  INITIAL_FROM_WHEN,
  type FromWhenValue,
} from '@apps/runway/utils/fromWhen';
import RangeAmountField from '@apps/runway/forms/RangeAmountField';
import HoursFields from '@apps/runway/components/HoursFields';
import RangeNote from '@apps/runway/components/RangeNote';
import { getHourlyRange, toPayOften } from '@apps/runway/engine/hourlyPay';
import { effectiveStance } from '@apps/runway/engine/stance';
import {
  EMPTY_HOURS_DRAFT,
  isHoursDraft,
  carryHourly,
  readHoursDraft,
  toHoursDraft,
  type HoursDraft,
} from '@apps/runway/utils/hoursDraft';
import { formatRange } from '@apps/runway/utils/rangeText';
import {
  describeAmountDraft,
  EMPTY_AMOUNT_DRAFT,
  getAmountDraftProblem,
  getStanceOverride,
  parseAmountDraft,
  toAmountDraft,
  type AmountDraft,
} from '@apps/runway/utils/rangeInput';
import {
  selectAccounts,
  selectIsAccountsLoaded,
  selectResolvedPlan,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  Ending,
  PayLineSealed,
  Schedule,
  SourceSealed,
} from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { keepOpenAccountId } from '@apps/runway/engine/accounts';
import { maskSummaries } from '@apps/runway/utils/maskSummaries';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { describeChangeTitle } from '@apps/runway/utils/changeText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import DateInput from '@/components/DateInput';

type Frequency = (typeof INCOME_FREQUENCIES)[number];
type EndKind = (typeof INCOME_ENDINGS)[number];

interface IncomeFormData {
  source: { choice: string; newText: string };
  payName: string;
  amount: AmountDraft;
  frequency: Frequency | null;
  startDate: string;
  firstDay: string;
  secondDay: string;
  endKind: EndKind;
  endDate: string;
  endCount: string;
  accountId: string | null;
  keepsFree: boolean;
  isByHour: boolean;
  hours: HoursDraft;
}

const parseIncomeDraftFields = (stored: unknown) =>
  readDraftFields<IncomeFormData>(
    withDraftDefaults(stored, {
      accountId: null,
      keepsFree: false,
      isByHour: false,
      hours: EMPTY_HOURS_DRAFT,
    }),
    {
      source: isPickOrCreate,
      payName: isText,
      amount: isAmountDraft,
      frequency: isNullableOneOf(INCOME_FREQUENCIES),
      startDate: isText,
      firstDay: isText,
      secondDay: isText,
      endKind: isOneOf(INCOME_ENDINGS),
      endDate: isText,
      endCount: isText,
      accountId: isNullableText,
      keepsFree: isFlag,
      isByHour: isFlag,
      hours: isHoursDraft,
    },
  );

const parseIncomeDraft = (stored: unknown) =>
  readKeptWithChange(stored, parseIncomeDraftFields);

interface IncomeFormProps {
  isOpen: boolean;
  onClose: () => void;
  /** Where Cancel and Discard go, when that is not where a save goes (back to the sheet the form came from). */
  onCancel?: () => void;
  title: string;
  /** What the sheet starts on; the income form leaves it open and an expected income starts on once. */
  defaultFrequency: Frequency | null;
  /** A pay line or source to change; its saved values start the form and a save adds a version from a date. */
  editing?: EditingIncome;
  /** A question to open first when changing a pay line ("amount"); every answer starts folded otherwise. */
  openStep?: IncomeStepId | null;
  /** The income day whose pay a change from here starts at. */
  presetDayKey?: string;
  /** The open event a change from here is part of when the form opens. */
  presetEventId?: string;
  /** The change is for a later day: its "When it starts" opens on that question. */
  planAhead?: 'date' | 'stretch';
  /** The open event a new pay is part of; the pay starts on its first payday. */
  eventId?: string;
  /** The day a new pay is planned to start, asked before the form opens; its first payday starts there. */
  startsOn?: number;
  /** Hands the built income over instead of writing it, for a person who has no plan yet. */
  draft?: DraftSink<CreateIncomeInput>;
  /** Changing a pay line to nothing for a while: the amount starts at $0 and "For a while, then back" is chosen, so only the dates are left to pick. */
  isPause?: boolean;
}

const PAUSE_FROM: FromWhenValue = { ...INITIAL_FROM_WHEN, choice: 'stretch' };

export type IncomeStepId =
  | 'source'
  | 'amount'
  | 'often'
  | 'schedule'
  | 'use'
  | 'ends'
  | 'payName'
  | 'account'
  | 'sourceName';

export type EditingIncome =
  | { itemId: string; kind: 'payLine'; payload: PayLineSealed }
  | { itemId: string; kind: 'source'; payload: SourceSealed };

const frequencyOptions = INCOME_FREQUENCIES.map((value) => ({
  value,
  label: SCHEDULE_LABELS[value],
}));
const endingOptions = INCOME_ENDINGS.map((value) => ({
  value,
  label: INCOME_ENDING_LABELS[value],
}));

/** A short month's end stands in for the 30th, as the schedule already clamps any day past a month's length. */
const DEFAULT_PAYDAYS = ['15', '30'] as const;

const dayOptions = Array.from({ length: LAST_DAY }, (_, index) => ({
  value: String(index + 1),
  text: toOrdinal(index + 1),
}));

/** The first day on or after `from` that falls on one of the days of the month, with the last day standing for a short month's end. */
const getNextPayday = (from: number, days: number[]) => {
  const start = new Date(from);
  const dates = [0, 1].flatMap((offset) =>
    days.map((day) => {
      const year = start.getUTCFullYear();
      const month = start.getUTCMonth() + offset;
      const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      return Date.UTC(year, month, Math.min(day, length));
    }),
  );
  return Math.min(...dates.filter((date) => date >= from));
};

const parseDay = (value: string) => {
  const day = Number(value);
  const result = Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
  return result;
};

const parseCount = (value: string) => {
  const count = Number(value);
  const result =
    Number.isInteger(count) && count >= 1 && count <= MAX_ENDING_COUNT
      ? count
      : null;
  return result;
};

const EMPTY_PAY_LINE: PayLineSealed = {
  name: '',
  schedule: { kind: 'once', anchor: null, monthDays: [] },
  amount: { lowCents: 0, highCents: 0 },
  ending: { onDate: null, afterCount: null },
  stanceOverride: null,
  accountId: null,
  pairings: [],
  isKeptFree: null,
  hourly: null,
};

/** The hours the pay is worked out from; a one-time pay is never by the hour. */
const readHourly = (data: IncomeFormData) =>
  data.isByHour && data.frequency !== 'once'
    ? readHoursDraft(data.hours)
    : null;

const readAmount = (data: IncomeFormData, allowsZero: boolean) => {
  if (!data.isByHour || data.frequency === 'once')
    return parseAmountDraft(data.amount, allowsZero);
  const hourly = readHourly(data);
  const often = toPayOften(data.frequency);
  if (hourly === null || often === null) return null;
  const range = getHourlyRange(hourly, often);
  return range.highCents > 0 ? range : null;
};

const getSourceName = (data: IncomeFormData, names: Record<string, string>) =>
  data.source.choice === NEW_CHOICE || data.source.choice === ''
    ? data.source.newText.trim()
    : (names[data.source.choice] ?? '');

const buildSchedule = (data: IncomeFormData): Schedule | null => {
  const anchor = fromDateInputValue(data.startDate);
  if (anchor === undefined || data.frequency === null) return null;
  if (data.frequency === 'monthly') {
    return {
      kind: 'monthly',
      anchor,
      monthDays: [new Date(anchor).getUTCDate()],
    };
  }
  if (data.frequency === 'twiceMonthly') {
    const second = parseDay(data.secondDay);
    const first = parseDay(data.firstDay);
    if (first === null || second === null || second === first) return null;
    return {
      kind: 'twiceMonthly',
      anchor,
      monthDays: [first, second].sort((a, b) => a - b),
    };
  }
  return { kind: data.frequency, anchor, monthDays: [] };
};

const buildEnding = (data: IncomeFormData): Ending | null => {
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
  data: IncomeFormData,
  sourceName: string,
  hasAmount: boolean,
  isEditing: boolean,
) => {
  if (!isEditing && sourceName === '')
    return 'Choose or name where it comes from.';
  if (!hasAmount) {
    if (data.isByHour && data.frequency !== 'once') return HOURLY_WORDS.missing;
    return data.amount.mode === 'range'
      ? 'Enter a low amount and a higher top amount.'
      : 'Enter the amount that goes into your account.';
  }
  if (data.frequency === null) return 'Pick how often it arrives.';
  if (fromDateInputValue(data.startDate) === undefined) return 'Pick the date.';
  if (data.frequency === 'twiceMonthly' && buildSchedule(data) === null) {
    return 'Pick two different days of the month.';
  }
  if (buildEnding(data) === null) return 'Finish when it ends.';
  return null;
};

const getEditingData = (editing: EditingIncome): IncomeFormData => {
  const blank: IncomeFormData = {
    source: { choice: '', newText: '' },
    payName: editing.payload.name,
    amount: EMPTY_AMOUNT_DRAFT,
    frequency: null,
    startDate: '',
    firstDay: '',
    secondDay: '',
    endKind: 'never',
    endDate: '',
    endCount: '',
    accountId: null,
    keepsFree: false,
    isByHour: false,
    hours: EMPTY_HOURS_DRAFT,
  };
  if (editing.kind === 'source') return blank;
  const { payload } = editing;
  const frequency = INCOME_FREQUENCIES.find(
    (kind) => kind === payload.schedule.kind,
  );
  return {
    ...blank,
    amount: toAmountDraft(payload.amount, payload.stanceOverride),
    accountId: payload.accountId ?? null,
    keepsFree: payload.isKeptFree === true,
    isByHour: !!payload.hourly,
    hours: payload.hourly ? toHoursDraft(payload.hourly) : EMPTY_HOURS_DRAFT,
    frequency: frequency ?? null,
    startDate:
      payload.schedule.anchor === null
        ? ''
        : toDateInputValue(payload.schedule.anchor),
    firstDay:
      payload.schedule.kind === 'twiceMonthly'
        ? String(payload.schedule.monthDays[0] ?? '')
        : '',
    secondDay:
      payload.schedule.kind === 'twiceMonthly'
        ? String(payload.schedule.monthDays[1] ?? '')
        : '',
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
  };
};

const getDraftData = (input: CreateIncomeInput): IncomeFormData => {
  const { schedule } = input;
  const frequency = INCOME_FREQUENCIES.find((kind) => kind === schedule.kind);
  const ending = input.ending;
  return {
    source: { choice: NEW_CHOICE, newText: input.sourceName },
    payName:
      input.payLineName === DEFAULT_PAY_LINE_NAME ? '' : input.payLineName,
    amount: toAmountDraft(input.amount, input.stanceOverride),
    frequency: frequency ?? null,
    startDate:
      schedule.anchor === null ? '' : toDateInputValue(schedule.anchor),
    firstDay:
      schedule.kind === 'twiceMonthly'
        ? String(schedule.monthDays[0] ?? '')
        : '',
    secondDay:
      schedule.kind === 'twiceMonthly'
        ? String(schedule.monthDays[1] ?? '')
        : '',
    endKind:
      ending.onDate !== null
        ? 'date'
        : ending.afterCount !== null
          ? 'count'
          : 'never',
    endDate: ending.onDate === null ? '' : toDateInputValue(ending.onDate),
    endCount: ending.afterCount === null ? '' : String(ending.afterCount),
    accountId: input.accountId,
    keepsFree: input.isKeptFree === true,
    isByHour: !!input.hourly,
    hours: input.hourly ? toHoursDraft(input.hourly) : EMPTY_HOURS_DRAFT,
  };
};

function IncomeFormBody({
  onStartOver,
  isOpen,
  onClose,
  onCancel,
  title,
  defaultFrequency,
  editing,
  openStep = null,
  presetDayKey,
  presetEventId,
  planAhead,
  eventId,
  startsOn,
  draft,
  isPause = false,
}: IncomeFormProps & StartOverProps) {
  const { user } = useAuth();
  const today = todayAsUtcDate();
  const resolved = useAppSelector((state) => selectResolvedPlan(state, today));
  const planStance = useAppSelector(selectStance);
  const openAccounts = useAppSelector(selectAccounts);
  const isAccountsLoaded = useAppSelector(selectIsAccountsLoaded);
  const [startData] = useState<IncomeFormData>(() =>
    editing
      ? {
          ...getEditingData(editing),
          ...(isPause
            ? {
                amount: toAmountDraft({ lowCents: 0, highCents: 0 }, null),
                isByHour: false,
              }
            : {}),
        }
      : draft?.initial
        ? {
            ...getDraftData(draft.initial),
            source: toGroupAnswer(
              draft.initial.sourceName,
              draft.sources ?? [],
            ),
          }
        : {
            source: { choice: '', newText: '' },
            payName: '',
            amount: EMPTY_AMOUNT_DRAFT,
            frequency: defaultFrequency,
            startDate: toDateInputValue(startsOn ?? today),
            firstDay: '',
            secondDay: '',
            endKind: 'never',
            endDate: '',
            endCount: '',
            accountId: null,
            keepsFree: false,
            isByHour: false,
            hours: EMPTY_HOURS_DRAFT,
          },
  );
  const draftKey = draft
    ? null
    : `${FORM_DRAFT_PREFIX}income:${isPause ? 'pause:' : ''}${editing?.itemId ?? `new:${defaultFrequency ?? 'any'}`}`;
  // A new form's draft doesn't depend on the day or the door it was opened from; an edit's is tied to the record.
  const draftBase = editing ? startData : null;
  const kept = useFormDraft({
    key: draftKey,
    base: draftBase,
    parse: parseIncomeDraft,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const allowsZero = editing?.kind === 'payLine';
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const isOncePay =
    editing?.kind === 'payLine' && editing.payload.schedule.kind === 'once';
  const asksStartInForm =
    editing?.kind === 'payLine' &&
    openStep === 'amount' &&
    !planAhead &&
    !isPause;
  const getInitialFrom = () => {
    if (isPause)
      return { ...PAUSE_FROM, date: toDateInputValue(today), count: '1' };
    if (!asksStartInForm) return getPlanAheadFrom(planAhead);
    const { options } = getPayStartOptions({
      days: comingDays.filter(({ payLineId }) => payLineId === editing.itemId),
      from: INITIAL_FROM_WHEN,
      presetDayKey: presetDayKey ?? null,
      today,
      isOnce: isOncePay,
    });
    return options.at(-1)?.from ?? INITIAL_FROM_WHEN;
  };
  const initialFrom = getInitialFrom();
  // A kept start chosen for another pay is not the one this door opened.
  const keptDayKey = kept.restored?.from?.dayKey;
  const keptFrom =
    presetDayKey && keptDayKey && keptDayKey !== presetDayKey
      ? undefined
      : kept.restored?.from;
  const start = useChangeStart(keptFrom ?? initialFrom, planAhead);
  const payLine = editing?.kind === 'payLine' ? editing : null;
  const inForce = usePayloadOn(
    payLine?.itemId,
    payLine?.payload ?? null,
    getStartOn(start.from, {
      today,
      days: comingDays.filter(({ payLineId }) => payLineId === payLine?.itemId),
      presetDayKey: presetDayKey ?? null,
      hasPickedWhen: start.hasPickedWhen,
    }),
  );
  const [formData, setFormData, typedData, typed] =
    useFollowingData<IncomeFormData>({
      restored: kept.restored?.formData,
      startData,
      inForce:
        payLine && inForce
          ? getEditingData({ ...payLine, payload: inForce })
          : startData,
      groups: isPause ? [] : DATA_GROUPS.pay,
    });
  const set = (patch: Partial<IncomeFormData>) =>
    setFormData((current) => ({ ...current, ...patch }));

  const setPaydays = (patch: Partial<IncomeFormData>) =>
    setFormData((current) => {
      const next = { ...current, ...patch };
      const days = [parseDay(next.firstDay), parseDay(next.secondDay)];
      const [first, second] = days;
      return first === null || second === null || first === second
        ? next
        : {
            ...next,
            startDate: toDateInputValue(getNextPayday(today, [first, second])),
          };
    });

  const leaveHourly = () => {
    const range = readAmount(formData, false);
    const isRange = range !== null && range.lowCents !== range.highCents;
    return set({
      frequency: 'once',
      isByHour: false,
      amount: carryHourly(formData.amount, range, isRange ? 'range' : 'exact'),
    });
  };

  const applyFrequency = (
    frequency: NonNullable<IncomeFormData['frequency']>,
  ) => {
    if (frequency === 'once' && formData.isByHour) return leaveHourly();
    return frequency === 'twiceMonthly' &&
      formData.firstDay === '' &&
      formData.secondDay === ''
      ? setPaydays({
          frequency,
          firstDay: DEFAULT_PAYDAYS[0],
          secondDay: DEFAULT_PAYDAYS[1],
        })
      : set({ frequency });
  };

  const sourceChoices = [
    ...(draft?.sources ?? []),
    ...resolved
      .map((source) => ({
        id: source.item.id,
        name: source.version.payload.name,
      }))
      .filter(
        ({ name }) =>
          !(draft?.sources ?? []).some(
            (entry) =>
              entry.name.trim().toLowerCase() === name.trim().toLowerCase(),
          ),
      ),
  ];
  const sourceNames = Object.fromEntries(
    sourceChoices.map(({ id, name }) => [id, name]),
  );
  const sourceOptions = sourceChoices.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const sourceName = getSourceName(formData, sourceNames);
  const isEditing = editing !== undefined;
  const takenNames = new Set(
    resolved.flatMap(({ payLines }) =>
      payLines.map(({ version }) => version.payload.name.trim().toLowerCase()),
    ),
  );
  const defaultName = isEditing
    ? DEFAULT_PAY_LINE_NAME
    : ([
        DEFAULT_PAY_LINE_NAME,
        ...Array.from(
          { length: 50 },
          (_, index) => `${DEFAULT_PAY_LINE_NAME} ${index + 2}`,
        ),
      ].find((name) => !takenNames.has(name.toLowerCase())) ??
      DEFAULT_PAY_LINE_NAME);
  const isEditingSource = editing?.kind === 'source';
  const blocker = isEditingSource
    ? formData.payName.trim() === ''
      ? 'Name the source.'
      : null
    : getBlocker(
        formData,
        sourceName,
        readAmount(formData, allowsZero) !== null,
        isEditing,
      );
  const isOnce = formData.frequency === 'once';
  const canBeHourly = !isOnce && defaultFrequency !== 'once';
  const isByHour = canBeHourly && formData.isByHour;
  const amountRange = readAmount(formData, allowsZero);
  const amountKind = isByHour ? 'hourly' : formData.amount.mode;
  const startDate = fromDateInputValue(formData.startDate);
  const isScheduleAnswered =
    formData.frequency !== null && buildSchedule(formData) !== null;
  const scheduleText =
    formData.frequency === 'twiceMonthly' && isScheduleAnswered
      ? `Twice a month · ${toOrdinal(Number(formData.firstDay))} and ${toOrdinal(Number(formData.secondDay))}`
      : formData.frequency === null || startDate === undefined
        ? ''
        : isOnce
          ? formatDateOrdinalUTC(startDate)
          : `Next ${formatDateOrdinalUTC(startDate)}`;
  const endingText =
    formData.endKind === 'never'
      ? INCOME_ENDING_LABELS.never
      : formData.endKind === 'date'
        ? formData.endDate === ''
          ? ''
          : `After ${formatDateOrdinalUTC(fromDateInputValue(formData.endDate) ?? 0)}`
        : formData.endCount === ''
          ? ''
          : `After ${formData.endCount} payments`;

  const accountId = keepOpenAccountId(
    formData.accountId,
    openAccounts,
    isAccountsLoaded,
  );
  const landsIn = openAccounts.find((account) => account.id === accountId);
  const accountName = landsIn
    ? getAccountMoveName(landsIn, openAccounts)
    : ACCOUNT_WORDS.landsInNone;
  const accountSteps: QuestionStep[] =
    openAccounts.length === 0
      ? []
      : [
          {
            id: 'account',
            title: ACCOUNT_WORDS.landsInTitle,
            summaryLabel: ACCOUNT_WORDS.landsInLabel,
            summaryValue: accountName,
            isAnswered: true,
            isPreAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <div className='space-y-3'>
                <AccountPicker
                  label={ACCOUNT_WORDS.landsInLabel}
                  accounts={openAccounts}
                  none={{ value: '', label: ACCOUNT_WORDS.landsInNone }}
                  value={accountId ?? ''}
                  onChange={(value) => {
                    set({ accountId: value === '' ? null : value });
                    moveOn();
                  }}
                />
                <AddHereDoor
                  kinds={['account']}
                  onAdded={({ id }) => {
                    set({ accountId: id });
                    moveOn();
                  }}
                />
              </div>
            ),
          },
        ];

  const sourceNameStep: QuestionStep = {
    id: 'sourceName',
    title: FORM_FLOW_WORDS.sourceNameTitle,
    summaryLabel: FORM_FLOW_WORDS.name,
    summaryValue: formData.payName.trim(),
    isAnswered: formData.payName.trim() !== '',
    render: () => (
      <Input
        variant='outline'
        aria-label='Source name'
        placeholder='Employer or source'
        maxLength={MAX_NAME_LENGTH}
        value={formData.payName}
        onChange={(event) => set({ payName: event.target.value })}
      />
    ),
  };
  const payLineSteps: QuestionStep[] = [
    ...(isEditing
      ? []
      : [
          {
            id: 'source',
            title: FORM_FLOW_WORDS.sourceTitle,
            summaryLabel: FORM_FLOW_WORDS.source,
            summaryValue: sourceName,
            isAnswered: sourceName !== '',
            render: ({ moveOn }: QuestionControls) => (
              <PickOrCreate
                label='Where it comes from'
                options={sourceOptions}
                choice={formData.source.choice}
                newText={formData.source.newText}
                newPillLabel='New source'
                hasPlus={false}
                newPlaceholder='Employer or source'
                maxLength={MAX_NAME_LENGTH}
                onChange={(choice, newText) => {
                  set({ source: { choice, newText } });
                  if (choice !== '' && choice !== NEW_CHOICE) moveOn();
                }}
              />
            ),
          },
        ]),
    {
      id: 'amount',
      title:
        defaultFrequency === 'once' && !isEditing
          ? FORM_FLOW_WORDS.expectedIncomeTitle
          : FORM_FLOW_WORDS.takeHomeTitle,
      summaryLabel: FORM_FLOW_WORDS.takeHome,
      summaryValue: isByHour
        ? amountRange
          ? formatRange(amountRange)
          : ''
        : describeAmountDraft(formData.amount, allowsZero),
      isAnswered: amountRange !== null,
      blocker: isByHour
        ? HOURLY_WORDS.missing
        : getAmountDraftProblem(formData.amount, allowsZero),
      render: () => (
        <div className='space-y-4'>
          {canBeHourly && (
            <PillGroup
              label={FORM_FLOW_WORDS.takeHome}
              options={[
                { value: 'exact', label: HOURLY_WORDS.sameEach },
                { value: 'range', label: HOURLY_WORDS.aRange },
                { value: 'hourly', label: HOURLY_WORDS.byHour },
              ]}
              value={amountKind}
              onChange={(kind) =>
                set(
                  kind === 'hourly'
                    ? { isByHour: true }
                    : {
                        isByHour: false,
                        amount: carryHourly(
                          formData.amount,
                          isByHour ? amountRange : null,
                          kind,
                        ),
                      },
                )
              }
            />
          )}
          {isByHour ? (
            <div className='space-y-2'>
              <HoursFields
                often={toPayOften(formData.frequency)}
                onOftenChange={applyFrequency}
                value={formData.hours}
                onChange={(patch) =>
                  setFormData((current) => ({
                    ...current,
                    hours: { ...current.hours, ...patch },
                  }))
                }
                range={amountRange}
              />
              {amountRange && (
                <RangeNote
                  range={amountRange}
                  stance={effectiveStance(
                    planStance,
                    getStanceOverride(formData.amount),
                  )}
                  side='income'
                  isShort
                  className='text-xs'
                />
              )}
            </div>
          ) : (
            <RangeAmountField
              isHero
              hasModeSwitch={!canBeHourly}
              label={FORM_FLOW_WORDS.takeHome}
              side='income'
              planStance={planStance}
              value={formData.amount}
              onChange={(amount) => set({ amount })}
            />
          )}
        </div>
      ),
    },
    {
      id: 'often',
      title: FORM_FLOW_WORDS.oftenTitle,
      summaryLabel: FORM_FLOW_WORDS.often,
      summaryValue:
        formData.frequency === null ? '' : SCHEDULE_LABELS[formData.frequency],
      isAnswered: formData.frequency !== null,
      isPreAnswered: isByHour && formData.frequency !== null,
      render: ({ moveOn }: QuestionControls) => (
        <PillGroup
          label='How often'
          options={frequencyOptions}
          value={formData.frequency}
          onChange={(frequency) => {
            applyFrequency(frequency);
            moveOn();
          }}
        />
      ),
    },
    {
      id: 'schedule',
      title:
        formData.frequency === 'twiceMonthly'
          ? FORM_FLOW_WORDS.scheduleTwiceTitle
          : FORM_FLOW_WORDS.scheduleTitle,
      summaryLabel: FORM_FLOW_WORDS.schedule,
      summaryValue: scheduleText,
      isAnswered: isScheduleAnswered,
      blocker:
        formData.frequency === 'twiceMonthly'
          ? FORM_FLOW_WORDS.otherPayday
          : null,
      render: () => (
        <div className='space-y-4'>
          {formData.frequency !== null &&
            formData.frequency !== 'twiceMonthly' && (
              <div className='space-y-1.5'>
                <p className='text-muted-foreground text-xs'>
                  {isOnce ? 'Arrives' : 'Next payday'}
                </p>
                <DateInput
                  variant='outline'
                  aria-label={isOnce ? 'Arrives' : 'First payday'}
                  value={formData.startDate}
                  onChange={(event) => set({ startDate: event.target.value })}
                />
              </div>
            )}
          {formData.frequency === 'twiceMonthly' && (
            <div className='grid grid-cols-2 items-start gap-3'>
              {(['firstDay', 'secondDay'] as const).map((key) => (
                <div
                  key={key}
                  role='group'
                  aria-label={
                    key === 'firstDay' ? 'First payday' : 'Second payday'
                  }
                  className='space-y-1.5'
                >
                  <p className='text-muted-foreground text-xs'>
                    {key === 'firstDay' ? 'First' : 'Second'}
                  </p>
                  <AppSelect
                    options={dayOptions}
                    value={formData[key]}
                    placeholder='Pick a day'
                    onChange={(value) => setPaydays({ [key]: value })}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
    ...(isOnce
      ? [
          {
            id: 'use',
            title: FORM_FLOW_WORDS.useTitle,
            summaryLabel: FORM_FLOW_WORDS.useLabel,
            summaryValue: formData.keepsFree
              ? FORM_FLOW_WORDS.useFree
              : FORM_FLOW_WORDS.usePlan,
            isAnswered: true,
            render: ({ moveOn }: QuestionControls) => (
              <ChoiceCards
                options={[
                  {
                    value: 'plan',
                    title: FORM_FLOW_WORDS.usePlan,
                    body: FORM_FLOW_WORDS.usePlanDetail,
                    icon: <ListChecks />,
                  },
                  {
                    value: 'free',
                    title: FORM_FLOW_WORDS.useFree,
                    body: FORM_FLOW_WORDS.useFreeDetail,
                    icon: <Wallet />,
                  },
                ]}
                value={formData.keepsFree ? 'free' : 'plan'}
                onChange={(value) => {
                  set({ keepsFree: value === 'free' });
                  moveOn();
                }}
              />
            ),
          },
        ]
      : []),
    ...(formData.frequency === null || isOnce
      ? []
      : [
          {
            id: 'ends',
            title: FORM_FLOW_WORDS.endsTitle,
            summaryLabel: FORM_FLOW_WORDS.ends,
            summaryValue: endingText,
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
                    aria-label='Last payday'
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
    ...accountSteps,
    {
      id: 'payName',
      title: FORM_FLOW_WORDS.payNameTitle,
      summaryLabel: FORM_FLOW_WORDS.payName,
      summaryValue: formData.payName.trim() || defaultName,
      isAnswered: true,
      isPreAnswered: true,
      render: () => (
        <Input
          variant='outline'
          aria-label='What this pay is called'
          placeholder={defaultName}
          maxLength={MAX_NAME_LENGTH}
          value={formData.payName}
          onChange={(event) => set({ payName: event.target.value })}
        />
      ),
    },
  ];
  const [isAll, setIsAll] = useState(false);
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const maskNote = (note: string | null | undefined) =>
    note ? mask(note) : null;
  const questions = useQuestionFlow({
    steps: maskSummaries(
      isEditingSource ? [sourceNameStep] : payLineSteps,
      isHidden,
    ),
    startFolded: isEditing || !!draft?.initial,
    foldAnswered: kept.restored !== null,
    initialOpenId: draft?.openStep ?? null,
  });

  const buildPayLine = (data: IncomeFormData): PayLineSealed | null => {
    const schedule = buildSchedule(data);
    const ending = buildEnding(data);
    const amount = readAmount(data, allowsZero);
    if (!editing || editing.kind !== 'payLine') return null;
    if (!schedule || !ending || amount === null) return null;
    const result: PayLineSealed = {
      ...editing.payload,
      name: data.payName.trim() || defaultName,
      schedule,
      amount,
      ending,
      stanceOverride: getStanceOverride(data.amount),
      accountId: keepOpenAccountId(
        data.accountId,
        openAccounts,
        isAccountsLoaded,
      ),
      isKeptFree: data.keepsFree && data.frequency === 'once' ? true : null,
      hourly: readHourly(data),
    };
    return result;
  };

  const current =
    editing?.kind === 'payLine'
      ? {
          ...withFields(
            editing.payload,
            inForce ?? editing.payload,
            getPayloadKeys('pay'),
          ),
          accountId: keepOpenAccountId(
            editing.payload.accountId ?? null,
            openAccounts,
            isAccountsLoaded,
          ),
        }
      : (editing?.payload ?? EMPTY_PAY_LINE);
  const getCandidate = () => {
    if (blocker !== null || !editing) return null;
    if (editing.kind === 'source')
      return { ...editing.payload, name: formData.payName.trim() };
    const built = buildPayLine(formData);
    // A pause types the amount itself.
    return built && !isPause
      ? holdUntouched('pay', built, current as PayLineSealed, typed)
      : built;
  };
  const candidate = getCandidate();
  const flow = useChangeFlow({
    itemId: editing?.itemId ?? '',
    kind: editing?.kind ?? 'payLine',
    current,
    candidate,
    onDone: onClose,
    presetDayKey,
    presetEventId,
    planAhead,
    asksStartInForm,
    initialNote: kept.restored?.note,
    initialFrom: keptFrom ?? initialFrom,
    start,
  });
  const zeroBlocker =
    candidate !== null &&
    'amount' in candidate &&
    candidate.amount.highCents === 0 &&
    flow.from.choice !== 'stretch' &&
    flow.from.choice !== 'dayOnly'
      ? PAUSE_PAY_WORDS.zeroOnlyPause
      : null;
  const editBlocker = flow.getBlocker(blocker ?? zeroBlocker);
  const reasonTitle =
    flow.step === 'reason' && flow.candidate !== null
      ? describeChangeTitle(flow.kind, flow.current, flow.candidate, planStance)
      : null;
  const isChangeDirty =
    flow.note.trim() !== '' ||
    JSON.stringify(flow.from) !== JSON.stringify(initialFrom);
  const isDirty =
    JSON.stringify(typedData) !== JSON.stringify(startData) || isChangeDirty;
  const keptValue = useMemo(
    () => ({ formData: typedData, note: flow.note, from: flow.from }),
    [typedData, flow.note, flow.from],
  );
  useKeepFormDraft({
    isRestored: kept.restored !== null,
    key: draftKey,
    base: draftBase,
    value: keptValue,
    isDirty:
      JSON.stringify(typedData) !== JSON.stringify(startData) || isChangeDirty,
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
      : FORM_FLOW_WORDS.discardNew('income'),
  });
  const quickStep =
    questions.steps.find((step) => step.id === openStep) ?? null;
  const isQuick = !!isEditing && openStep !== null;
  const isAsking = !questions.hasReviewed;
  const isQuickPay =
    isQuick && !isAll && openStep === 'amount' && !flow.isPlanning && !isPause;
  const changeSection =
    editing && !isEditingSource && questions.hasReviewed ? (
      <ChangeSection
        isIdleShown
        isQuickPay={isQuickPay}
        isPayAmount={asksStartInForm}
      />
    ) : null;
  const shownBlocker = editing ? editBlocker : blocker;

  const handleSubmit = async () => {
    const data = formData;
    const schedule = buildSchedule(data);
    const ending = buildEnding(data);
    const amount = readAmount(data, allowsZero);
    const startDate = fromDateInputValue(data.startDate);
    if (
      (!draft && !user) ||
      !schedule ||
      !ending ||
      amount === null ||
      startDate === undefined
    )
      return;

    const existingSource =
      data.source.choice !== NEW_CHOICE && data.source.choice !== '';
    const input: CreateIncomeInput = {
      sourceId: existingSource && !draft ? data.source.choice : null,
      sourceName: getSourceName(data, sourceNames),
      payLineName: data.payName.trim() || defaultName,
      amount,
      stanceOverride: getStanceOverride(data.amount),
      accountId: keepOpenAccountId(
        data.accountId,
        openAccounts,
        isAccountsLoaded,
      ),
      isKeptFree: data.keepsFree && data.frequency === 'once' ? true : null,
      hourly: readHourly(data),
      schedule,
      ending,
      startDate,
    };

    if (draft) {
      draft.onSave(input);
      onClose();
      return;
    }
    if (!user) return;
    // Linking to an event is a transaction, which can't queue.
    if (!navigator.onLine && eventId) {
      setError(CHANGE_WORDS.addOffline);
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await createIncome(user.uid, encryption, {
        ...input,
        link: getEventLink(
          selectAllHorizonItems(store.getState(), today),
          eventId ?? null,
          {
            today,
            itemName: input.payLineName,
            what: PART_OF_WORDS.starts,
            from: input.startDate,
          },
        ),
      });
      onClose();
    } catch (saveError) {
      setError(
        getErrorMessage(
          saveError,
          'This income did not save. Nothing was changed.',
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const flowValue = {
    flow,
    itemId: editing?.itemId ?? '',
    kind: editing?.kind ?? 'payLine',
    candidate,
    isPause,
    isOncePay,
  };

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={
        reasonTitle ??
        (isPause
          ? PAUSE_BILL_WORDS.title(formData.payName.trim() || title)
          : isQuickPay
            ? CHANGE_WORDS.payTitle
            : editing
              ? formData.payName.trim() || title
              : title)
      }
      actions={<ValuesEyeButton />}
    >
      <ChangeSteps
        isReason={flow.step !== 'form'}
        reason={
          <ChangeReason
            flow={flow}
            onClose={requestClose}
            isTitled={reasonTitle !== null}
          />
        }
      >
        <ChangeFlowContext value={flowValue}>
          <div className='space-y-5'>
            {kept.isNoticeShown && (
              <DraftRestoredNotice
                onStartOver={startOver}
                onDismiss={kept.hideNotice}
              />
            )}
            {isQuick && quickStep ? (
              <QuickChange
                step={
                  isQuickPay && !isByHour
                    ? { ...quickStep, title: CHANGE_WORDS.payQuestion }
                    : quickStep
                }
                isPlainQuestion={isByHour && quickStep.id === 'amount'}
                flow={questions}
                rowIds={isQuickPay ? [] : ['payName', 'schedule']}
                after={changeSection}
                isAfterFirst={flow.isPlanning}
                isAll={isAll}
                onAll={() => setIsAll(true)}
                onBack={() => setIsAll(false)}
              />
            ) : (
              <>
                {openStep !== null && isEditing && (
                  <BackLink onBack={() => setIsAll(false)} />
                )}
                {!isPause && <QuestionFlow flow={questions} />}
              </>
            )}
            {!(isQuick && quickStep) && changeSection}
            <ModalFooterActions
              note={
                error ??
                flow.error ??
                maskNote(isAsking ? questions.blocker : shownBlocker) ??
                flow.warningHint
              }
              cancelAction={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={requestClose}
                  disabled={isSaving}
                >
                  Cancel
                </Button>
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
                        if (flow.isMoneyless) void flow.save(null);
                        else flow.setStep('reason');
                        return;
                      }
                      void handleSubmit();
                    }}
                  >
                    {editing
                      ? flow.isMoneyless
                        ? 'Save'
                        : CHANGE_WORDS.review
                      : draft?.initial
                        ? 'Save'
                        : 'Add'}
                  </Button>
                )
              }
            />
          </div>
        </ChangeFlowContext>
      </ChangeSteps>
    </FormSheet>
  );
}

const IncomeForm = withStartOver(IncomeFormBody);

export default IncomeForm;
