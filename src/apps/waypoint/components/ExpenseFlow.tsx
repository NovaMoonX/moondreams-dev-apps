import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  BedDouble,
  CalendarDays,
  CarFront,
  Check,
  ChevronLeft,
  ChevronUp,
  Clock,
  LayoutGrid,
  Link2,
  ListChecks,
  Lock,
  PenLine,
  Plane,
  Receipt,
  Route,
  ScanLine,
  Shapes,
  StickyNote,
  Ticket,
  User,
  UserCheck,
  Users,
  UtensilsCrossed,
  Undo2,
} from 'lucide-react';

import ActionChips from '@/components/ActionChips';
import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import AppSelect from '@/components/AppSelect';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import Pill from '@/components/Pill';
import QuestionFlow from '@/components/QuestionFlow';
import RevealChip from '@/components/RevealChip';
import HelpTip from '@/components/HelpTip';
import SummaryRow from '@/components/SummaryRow';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import {
  MultiPillGroup,
  PillGroup,
  PillRow,
  type PillOption,
} from '@/components/PillGroup';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import { fromDateInputValue } from '@/utils/dateInputUtils';
import { getDayDateLabel, getDayOptions } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateShortUTC } from '@/utils/formatUtils';
import PriceQuestion, {
  AmountEntry,
  BasisCards,
  BasisPill,
  KindPill,
  KindPills,
} from '@apps/waypoint/components/PriceQuestion';
import { PayerPills } from '@apps/waypoint/components/PayerChip';
import { usePayerMembers } from '@apps/waypoint/hooks/usePayerMembers';
import FillFromReceipt from '@apps/waypoint/components/FillFromReceipt';
import type { ReceiptReading } from '@/lib/receipts/receiptTypes';
import type { ReceiptSplitPrefill } from '@apps/waypoint/components/ReceiptSplitScreen';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import {
  selectExpenseLinkKeys,
  selectSortedRentals,
  selectSortedStays,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type {
  ExpenseCategory,
  ExpenseLink,
  ExpenseStatus,
  PersonalExpense,
  TimelineEvent,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';
import {
  EACH_OWN,
  type PayerChoice,
} from '@apps/waypoint/utils/closeOutBatches';
import {
  getExpenseCategoryKey,
  getExpenseCategoryKeyMark,
  getExpenseCategoryKeyLabel,
  parseExpenseCategoryKey,
  toCustomCategoryKey,
} from '@apps/waypoint/utils/expenseCategories';
import {
  formatMoney,
  formatMoneyRange,
  getPriceSummary,
  parseAmount,
  readPrice,
  type PriceDraft,
} from '@apps/waypoint/utils/expensePrice';
import {
  getExpenseLinkKey,
  getLinkableSubjects,
} from '@apps/waypoint/utils/relatedSubjects';
import {
  getReceiptCategory,
  getReceiptDay,
} from '@apps/waypoint/utils/receiptReading';
import {
  getActiveSplitAmounts,
  getEarlyPayments,
  getSplitMemberIds,
} from '@apps/waypoint/utils/splitCalculators';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark } from '@apps/waypoint/marks';

type PlanGroup = 'TRAVEL' | 'ACTIVITY' | 'DINING' | 'STAY' | 'RENTAL' | 'OTHER';

const PLAN_GROUP_FILTERS: {
  value: 'ALL' | PlanGroup;
  label: string;
  icon: ReactNode;
}[] = [
  {
    value: 'ALL',
    label: 'All',
    icon: <LayoutGrid className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'TRAVEL',
    label: 'Travel',
    icon: <Plane className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'ACTIVITY',
    label: 'Activities',
    icon: <Ticket className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'DINING',
    label: 'Food & drink',
    icon: <UtensilsCrossed className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'STAY',
    label: 'Stays',
    icon: <BedDouble className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'RENTAL',
    label: 'Rentals',
    icon: <CarFront className='size-3.5' aria-hidden='true' />,
  },
  {
    value: 'OTHER',
    label: 'Other',
    icon: <Shapes className='size-3.5' aria-hidden='true' />,
  },
];

const getPlanGroup = (
  link: ExpenseLink,
  events: TimelineEvent[],
): PlanGroup => {
  if (link.kind !== 'EVENT') {
    return link.kind;
  }
  const type = events.find((event) => event.id === link.id)?.eventType;
  return type === 'TRAVEL' || type === 'ACTIVITY' || type === 'DINING'
    ? type
    : 'OTHER';
};

interface ChoiceValue {
  choice: string;
  newLabel: string;
}

type Audience = 'EVERYONE' | 'PICK' | 'ME';
type PaidAnswer = 'NOT_YET' | 'ME' | 'OTHER';

interface FlowData {
  title: string;
  category: ChoiceValue;
  dayIndex: string;
  note: string;
  group: ChoiceValue;
  price: PriceDraft;
  audience: Audience;
  pickedIds: string[];
  link: ExpenseLink | null;
  isForOther: boolean;
  paid: PaidAnswer;
  payer: PayerChoice | null;
  cameTo: string;
  showDay: boolean;
  showGroup: boolean;
  showNote: boolean;
}

export interface ExpenseSubmitValues {
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  payerUid: string | null;
  status: ExpenseStatus;
  dayIndex: number | null;
  currency: string;
  paidAmount: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
  groupLabel: string | null;
  isPerPerson: boolean;
  linkedTo: ExpenseLink | null;
  /** Who shares it; `null` when editing, where the split has its own action. */
  split: {
    targetType: 'EVERYONE_CURRENT' | 'SPECIFIC_MEMBERS';
    targetMemberIds: string[];
  } | null;
}

export interface PersonalExpenseSubmitValues {
  title: string;
  amount: number | null;
  amountMin: number | null;
  amountMax: number | null;
  status: ExpenseStatus;
  dayIndex: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
}

export interface ExpensePrefill {
  attendeeIds: string[] | null;
  link: ExpenseLink;
  title: string;
  dayIndex: number | null;
  category: ExpenseCategory | null;
  prefersEstimate: boolean;
}

interface ExpenseFlowProps {
  isOpen: boolean;
  trip: TripSpace;
  initialExpense?: TripExpense;
  /** A private expense being edited; it saves through `onSubmitPersonal`. */
  initialPersonal?: PersonalExpense;
  currentUserId: string;
  prefill?: ExpensePrefill;
  initialAudience?: 'EVERYONE' | 'ME';
  /** `false` for someone who can't add trip expenses: the form is then only for private ones. */
  canShare?: boolean;
  categoryKeys: string[];
  /** Categories offered to a private expense: the trip's plus the person's own custom ones. */
  personalCategoryKeys?: string[];
  existingGroupLabels: string[];
  isSubmitting?: boolean;
  onSubmit: (values: ExpenseSubmitValues) => Promise<void> | void;
  /** Saves it as private to the person adding or editing it; without it, "Just me" isn't offered. */
  onSubmitPersonal?: (
    values: PersonalExpenseSubmitValues,
  ) => Promise<void> | void;
  /** Hands what the form already knows to the receipt splitter; without it, the door isn't offered. */
  onSplitReceipt?: (prefill: ReceiptSplitPrefill) => void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

function resolveChoice({ choice, newLabel }: ChoiceValue): string | null {
  if (choice === NEW_CHOICE || choice === '') {
    return newLabel.trim() || null;
  }
  return choice;
}

function getAudienceFromAttendees(
  attendeeIds: string[] | null | undefined,
  tripMemberIds: string[],
): Pick<FlowData, 'audience' | 'pickedIds'> {
  const current = (attendeeIds ?? []).filter((uid) =>
    tripMemberIds.includes(uid),
  );
  return current.length === 0
    ? { audience: 'EVERYONE', pickedIds: [] }
    : { audience: 'PICK', pickedIds: current };
}

function getAudienceFromExpense(
  expense: TripExpense,
  tripMemberIds: string[],
): Pick<FlowData, 'audience' | 'pickedIds'> {
  const isEveryone =
    expense.targetType === 'EVERYONE_CURRENT' ||
    expense.targetType === 'EVERYONE_INCLUDING_FUTURE';
  return isEveryone
    ? { audience: 'EVERYONE', pickedIds: [] }
    : {
        audience: 'PICK',
        pickedIds: getSplitMemberIds(expense, tripMemberIds).filter((uid) =>
          tripMemberIds.includes(uid),
        ),
      };
}

const getDayValue = (dayIndex: number | null | undefined) =>
  dayIndex === null || dayIndex === undefined ? '' : String(dayIndex);

const isOnePriceKind = (link: ExpenseLink | null) =>
  link?.kind === 'STAY' || link?.kind === 'RENTAL';

const toAmountText = (value: number | null) =>
  value === null
    ? ''
    : Number.isInteger(value)
      ? String(value)
      : value.toFixed(2);

function getInitialData({
  initialExpense,
  initialPersonal,
  prefill,
  memberIds,
  isStartingPrivate,
}: {
  initialExpense?: TripExpense;
  initialPersonal?: PersonalExpense;
  prefill?: ExpensePrefill;
  memberIds: string[];
  isStartingPrivate: boolean;
}): FlowData {
  const existing = initialExpense ?? initialPersonal;
  const audience = initialExpense
    ? getAudienceFromExpense(initialExpense, memberIds)
    : initialPersonal || isStartingPrivate
      ? { audience: 'ME' as const, pickedIds: [] }
      : getAudienceFromAttendees(prefill?.attendeeIds, memberIds);
  const link = initialExpense?.linkedTo ?? prefill?.link ?? null;
  return {
    title: existing?.title ?? prefill?.title ?? '',
    category: {
      choice: existing
        ? getExpenseCategoryKey(existing)
        : (prefill?.category ?? ''),
      newLabel: '',
    },
    dayIndex: getDayValue(existing ? existing.dayIndex : prefill?.dayIndex),
    note: existing?.note ?? '',
    group: { choice: initialExpense?.groupLabel ?? '', newLabel: '' },
    price: {
      mode: existing
        ? existing.amount === null
          ? 'range'
          : 'amount'
        : prefill?.prefersEstimate || prefill?.category === 'FOOD'
          ? 'range'
          : 'amount',
      basis: initialExpense
        ? initialExpense.isPerPerson
          ? 'each'
          : 'total'
        : isOnePriceKind(link)
          ? 'total'
          : null,
      amount: toAmountText(existing?.amount ?? null),
      min: toAmountText(existing?.amountMin ?? null),
      max: toAmountText(existing?.amountMax ?? null),
    },
    ...audience,
    link,
    isForOther: false,
    paid: 'NOT_YET',
    payer: null,
    cameTo: '',
    showDay: existing ? existing.dayIndex !== null : prefill?.dayIndex != null,
    showGroup: Boolean(initialExpense?.groupLabel),
    showNote: Boolean(existing?.note),
  };
}

function parseFlowDraft(stored: unknown): FlowData | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const draft = stored as Partial<FlowData>;
  const isShaped =
    typeof draft.title === 'string' &&
    typeof draft.note === 'string' &&
    typeof draft.dayIndex === 'string' &&
    typeof draft.cameTo === 'string' &&
    typeof draft.category?.choice === 'string' &&
    typeof draft.group?.choice === 'string' &&
    typeof draft.price?.amount === 'string' &&
    typeof draft.price.min === 'string' &&
    typeof draft.price.max === 'string' &&
    (draft.price.basis === null ||
      draft.price.basis === 'each' ||
      draft.price.basis === 'total') &&
    (draft.price.mode === 'amount' || draft.price.mode === 'range') &&
    Array.isArray(draft.pickedIds) &&
    (draft.audience === 'EVERYONE' ||
      draft.audience === 'PICK' ||
      draft.audience === 'ME') &&
    (draft.paid === 'NOT_YET' || draft.paid === 'ME' || draft.paid === 'OTHER');
  return isShaped ? (draft as FlowData) : null;
}

const PRIVATE_NOTE =
  'Only you can see this. It stays out of everyone’s list, totals and dues.';

function ExpenseFlow({
  isOpen,
  trip,
  initialExpense,
  initialPersonal,
  currentUserId,
  prefill,
  initialAudience = 'EVERYONE',
  canShare = true,
  categoryKeys,
  personalCategoryKeys,
  existingGroupLabels,
  isSubmitting = false,
  onSubmit,
  onSubmitPersonal,
  onSplitReceipt,
  onDelete,
  onClose,
}: ExpenseFlowProps) {
  const { confirm } = useActionModal();
  const hasEmoji = useWaypointOwnEmoji();
  const [issue, setIssue] = useState<{
    message: string;
    detail: string | null;
  } | null>(null);
  const error = issue?.message ?? null;
  const setError = (message: string | null, detail: string | null = null) =>
    setIssue(message === null ? null : { message, detail });
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (issue !== null) errorRef.current?.scrollIntoView({ block: 'center' });
  }, [issue]);
  const events = useAppSelector(selectSortedTimelineEvents);
  const stays = useAppSelector(selectSortedStays);
  const rentals = useAppSelector(selectSortedRentals);
  const expenseLinkKeys = useAppSelector(selectExpenseLinkKeys);
  const isEditing = Boolean(initialExpense ?? initialPersonal);
  const editedExpense = initialExpense ?? initialPersonal;
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const memberInfo = useUserInfo(memberIds);
  const payerMembers = usePayerMembers(memberIds, currentUserId);
  const isStartingPrivate =
    !isEditing &&
    Boolean(onSubmitPersonal) &&
    (!canShare || initialAudience === 'ME');
  const [startData] = useState(() =>
    getInitialData({
      initialExpense,
      initialPersonal,
      prefill,
      memberIds,
      isStartingPrivate,
    }),
  );
  const draftKey = initialPersonal
    ? `waypoint:personal-expense:${initialPersonal.id}`
    : isEditing
      ? null
      : `waypoint:new-expense:${trip.id}:${prefill ? getExpenseLinkKey(prefill.link) : initialAudience}`;
  const draft = useFormDraft({
    key: draftKey,
    base: startData,
    parse: parseFlowDraft,
  });
  const [data, setData] = useState<FlowData>(draft.restored ?? startData);
  const set = (patch: Partial<FlowData>) =>
    setData((current) => ({ ...current, ...patch }));
  const setPrice = (patch: Partial<PriceDraft>) =>
    setData((current) => ({
      ...current,
      price: { ...current.price, ...patch },
    }));
  const isDirty = JSON.stringify(data) !== JSON.stringify(startData);
  const forgetDraft = useKeepFormDraft({
    isRestored: draft.restored !== null,
    key: draftKey,
    base: startData,
    value: data,
    isDirty,
  });
  const requestClose = useDiscardGuard({
    isDirty,
    isBusy: isSubmitting,
    onClose: () => {
      forgetDraft();
      onClose();
    },
    title: isEditing ? 'Discard this change?' : 'Discard this expense?',
  });
  const [isLinkPickerOpen, setIsLinkPickerOpen] = useState(false);
  const [receiptNotices, setReceiptNotices] = useState<string[]>([]);
  const [isReadingReceipt, setIsReadingReceipt] = useState(false);
  const [planGroup, setPlanGroup] = useState<'ALL' | PlanGroup>('ALL');
  const autoFill = useRef({
    title: prefill?.title ?? '',
    category: prefill?.category ?? '',
    dayIndex: getDayValue(prefill?.dayIndex),
  });
  const hasChosenAudience = useRef(false);
  const isModeAutoSet = useRef(Boolean(prefill?.prefersEstimate));
  const hasChosenMode = useRef(false);

  const { price, audience, pickedIds, link } = data;
  const isPrivate = audience === 'ME';
  const allSubjects = useMemo(
    () => (isOpen ? getLinkableSubjects(trip, events, stays, rentals) : []),
    [isOpen, trip, events, stays, rentals],
  );
  const linkables = useMemo(
    () => (prefill ? [] : allSubjects),
    [prefill, allSubjects],
  );
  const linkKey = link ? getExpenseLinkKey(link) : '';
  const planPills = useMemo(
    () =>
      linkables
        .map((subject) => ({
          key: getExpenseLinkKey(subject.link),
          label: subject.title,
          group: getPlanGroup(subject.link, events),
        }))
        .filter(
          ({ key }) =>
            isPrivate || key === linkKey || !expenseLinkKeys.has(key),
        ),
    [linkables, expenseLinkKeys, linkKey, events, isPrivate],
  );
  const pickedSubject = allSubjects.find(
    (subject) => getExpenseLinkKey(subject.link) === linkKey,
  );
  const linkedDay =
    !isEditing && pickedSubject?.dayIndex != null
      ? pickedSubject.dayIndex
      : null;
  const isLinked = !isEditing && Boolean(pickedSubject);
  const canChoosePlan =
    !isEditing && !prefill && (planPills.length > 0 || isStartingPrivate);
  const canSplitReceipt =
    !isEditing && !isPrivate && canShare && Boolean(onSplitReceipt);
  const headcount = audience === 'PICK' ? pickedIds.length : memberIds.length;
  const sharesPrice = !isPrivate && headcount >= 2;
  const pickedNames =
    audience === 'PICK' ? pickedIds.map((uid) => memberLabel(uid)) : [];
  const isFood =
    pickedSubject?.expenseCategory === 'FOOD' ||
    resolveChoice(data.category) === 'FOOD';
  const reading = readPrice(price);
  const hasCustomSplit =
    initialExpense !== undefined &&
    getActiveSplitAmounts(initialExpense, memberIds) !== null;
  const hasPriceChanged =
    initialExpense !== undefined &&
    ((price.mode === 'amount' ? parseAmount(price.amount) : null) !==
      initialExpense.amount ||
      (sharesPrice && (price.basis === 'each') !== initialExpense.isPerPerson));
  const customSplit = !hasCustomSplit
    ? null
    : hasPriceChanged
      ? 'reset'
      : 'kept';
  const isPriceComplete =
    reading !== null && (!sharesPrice || price.basis !== null);
  const isFormComplete =
    data.title.trim() !== '' &&
    resolveChoice(data.category) !== null &&
    isPriceComplete &&
    (isEditing || audience !== 'PICK' || pickedIds.length > 0);

  function memberLabel(uid: string) {
    return memberInfo?.map[uid]?.displayName || 'Trip member';
  }

  const categoryOptions = useMemo(
    () =>
      (isPrivate ? (personalCategoryKeys ?? categoryKeys) : categoryKeys).map(
        (key) => ({
          value: key,
          label: getExpenseCategoryKeyLabel(key),
          ...getPillMark(getExpenseCategoryKeyMark(key), hasEmoji),
        }),
      ),
    [categoryKeys, hasEmoji, isPrivate, personalCategoryKeys],
  );
  const groupOptions = useMemo(
    () => existingGroupLabels.map((label) => ({ value: label, label })),
    [existingGroupLabels],
  );
  const storedDayIndex =
    editedExpense?.dayIndex ??
    pickedSubject?.dayIndex ??
    prefill?.dayIndex ??
    null;
  const dayOptions = [
    { value: '', text: 'No specific day' },
    ...getDayOptions(
      trip.startDate,
      trip.endDate,
      storedDayIndex,
      MAX_DAYS_OUTSIDE_TRIP,
    ).map(({ value, label }) => ({
      value,
      text: label,
    })),
  ];
  const hasDayField =
    linkedDay === null && (data.showDay || data.dayIndex !== '');
  const summaryDay =
    data.dayIndex === ''
      ? null
      : getDayDateLabel(trip.startDate, Number(data.dayIndex));
  const summaryCategory = resolveChoice(data.category);

  const pickLink = (nextKey: string) => {
    const picked = linkables.find(
      (subject) => getExpenseLinkKey(subject.link) === nextKey,
    );
    if (!picked) {
      return;
    }
    if (isEditing) {
      const fillsDay = data.dayIndex === '' && picked.dayIndex !== null;
      set({
        link: picked.link,
        ...(fillsDay ? { dayIndex: getDayValue(picked.dayIndex) } : {}),
      });
      return;
    }
    const previous = autoFill.current;
    const isPriceUntouched =
      price.amount === '' && price.min === '' && price.max === '';
    const canFollowItem =
      isPriceUntouched && (price.mode === 'amount' || isModeAutoSet.current);
    if (canFollowItem) {
      isModeAutoSet.current = picked.prefersEstimate;
    }
    const isAudienceUntouched = !hasChosenAudience.current && !isPrivate;
    setData({
      ...data,
      link: picked.link,
      isForOther: false,
      price: {
        ...price,
        mode: canFollowItem
          ? picked.prefersEstimate
            ? 'range'
            : 'amount'
          : price.mode,
        basis:
          price.basis === null && isOnePriceKind(picked.link)
            ? 'total'
            : price.basis,
      },
      title:
        data.title.trim() === '' || data.title === previous.title
          ? picked.title
          : data.title,
      dayIndex:
        data.dayIndex === previous.dayIndex || data.dayIndex === ''
          ? getDayValue(picked.dayIndex)
          : data.dayIndex,
      category:
        picked.expenseCategory &&
        (data.category.choice === '' ||
          data.category.choice === previous.category)
          ? { choice: picked.expenseCategory, newLabel: '' }
          : data.category,
      ...(isAudienceUntouched
        ? getAudienceFromAttendees(picked.attendeeIds, memberIds)
        : {}),
    });
    autoFill.current = {
      title: picked.title,
      category: picked.expenseCategory ?? previous.category,
      dayIndex: getDayValue(picked.dayIndex),
    };
  };

  const pickCategory = (choice: string, newLabel: string) => {
    const canFollowFood =
      !isEditing &&
      !hasChosenMode.current &&
      !isModeAutoSet.current &&
      price.amount === '' &&
      price.min === '' &&
      price.max === '';
    setData({
      ...data,
      category: { choice, newLabel },
      ...(canFollowFood
        ? {
            price: {
              ...price,
              mode:
                choice === 'FOOD' ? ('range' as const) : ('amount' as const),
            },
          }
        : {}),
    });
  };

  const pickAudience = (next: Audience) => {
    hasChosenAudience.current = true;
    const shouldUnlink = next !== 'ME' && expenseLinkKeys.has(linkKey);
    setData({
      ...data,
      audience: next,
      ...(shouldUnlink ? { link: null, isForOther: true } : {}),
      ...(next === 'ME' && data.paid === 'OTHER'
        ? { paid: 'NOT_YET' as const, payer: null }
        : {}),
    });
  };

  const splitReceipt = () => {
    const parsed = summaryCategory
      ? parseExpenseCategoryKey(
          data.category.choice === NEW_CHOICE
            ? toCustomCategoryKey(summaryCategory)
            : summaryCategory,
        )
      : null;
    onSplitReceipt?.({
      title: data.title.trim() || pickedSubject?.title || '',
      dayIndex:
        linkedDay ?? (data.dayIndex === '' ? null : Number(data.dayIndex)),
      link,
      category: parsed?.category ?? null,
      customCategoryLabel: parsed?.customCategoryLabel ?? null,
    });
  };

  const fillFromReceipt = (reading: ReceiptReading) => {
    const day = getReceiptDay(trip, reading.date);
    const foreignCurrency =
      reading.currency !== null && reading.currency.toUpperCase() !== 'USD'
        ? reading.currency.toUpperCase()
        : null;
    const readDay =
      reading.date === null ? undefined : fromDateInputValue(reading.date);
    setReceiptNotices([
      ...(foreignCurrency === null
        ? []
        : [
            `This receipt is in ${foreignCurrency}. Enter the amount in dollars.`,
          ]),
      ...(readDay !== undefined && day === null
        ? [
            `The receipt’s date (${formatDateShortUTC(readDay)}) is outside the trip, so no day was set.`,
          ]
        : []),
    ]);
    setData((current) => ({
      ...current,
      link: null,
      isForOther: true,
      title: reading.merchant?.trim() || current.title,
      category:
        current.category.choice === '' && reading.kind !== null
          ? { choice: getReceiptCategory(reading.kind), newLabel: '' }
          : current.category,
      price:
        reading.totalCents === null || foreignCurrency !== null
          ? current.price
          : {
              ...current.price,
              mode: 'amount',
              amount: toAmountText(reading.totalCents / 100),
              min: '',
              max: '',
            },
      ...(day === null ? {} : { dayIndex: String(day), showDay: true }),
    }));
    hasChosenMode.current = true;
  };

  const somethingElse = (moveOn: () => void, isDisabled: boolean) => (
    <ActionRow
      isDisabled={isDisabled}
      isRoomy
      isGrouped
      icon={<PenLine />}
      label='Something else'
      subtitle='Type a title'
      onClick={() => {
        set({ link: null, isForOther: true });
        moveOn();
      }}
    />
  );

  const handleSubmit = async () => {
    const categoryChoice = resolveChoice(data.category);
    if (!data.title.trim() || categoryChoice === null || reading === null) {
      setError('Enter a title, a category, and a valid amount.');
      return;
    }
    const isPaidNow = !isEditing && data.paid !== 'NOT_YET';
    const cameAmount = parseAmount(data.cameTo);
    if (isPaidNow && reading.kind === 'range' && cameAmount === null) {
      setError('Enter what it came to.');
      return;
    }
    const amount =
      isPaidNow && reading.kind === 'range'
        ? cameAmount
        : reading.kind === 'exact'
          ? reading.value
          : null;
    const amountMin =
      amount === null && reading.kind === 'range' ? reading.min : null;
    const amountMax =
      amount === null && reading.kind === 'range' ? reading.max : null;
    const categoryKey =
      data.category.choice === NEW_CHOICE
        ? toCustomCategoryKey(categoryChoice)
        : categoryChoice;
    const { category, customCategoryLabel } =
      parseExpenseCategoryKey(categoryKey);
    const dayIndex =
      linkedDay !== null
        ? linkedDay
        : data.dayIndex === ''
          ? null
          : Number(data.dayIndex);
    const note = data.showNote ? data.note.trim() || null : null;

    setError(null);
    try {
      if (isPrivate && onSubmitPersonal) {
        await onSubmitPersonal({
          title: data.title,
          amount,
          amountMin,
          amountMax,
          status: initialPersonal?.status ?? (isPaidNow ? 'PAID' : 'EXPECTED'),
          dayIndex,
          category,
          customCategoryLabel,
          note,
        });
        return;
      }
      const payerUid = initialExpense
        ? initialExpense.payerUid
        : data.paid === 'ME'
          ? currentUserId
          : data.paid === 'OTHER' && data.payer !== EACH_OWN
            ? data.payer
            : null;
      await onSubmit({
        title: data.title,
        amount,
        amountMin,
        amountMax,
        payerUid,
        status: initialExpense?.status ?? (isPaidNow ? 'PAID' : 'EXPECTED'),
        dayIndex,
        currency: 'USD',
        paidAmount: initialExpense?.paidAmount ?? null,
        category,
        customCategoryLabel,
        note,
        groupLabel: data.showGroup ? resolveChoice(data.group) : null,
        isPerPerson: sharesPrice
          ? price.basis === 'each'
          : (initialExpense?.isPerPerson ?? false),
        linkedTo: link,
        split: isEditing
          ? null
          : audience === 'EVERYONE'
            ? { targetType: 'EVERYONE_CURRENT', targetMemberIds: [] }
            : {
                targetType: 'SPECIFIC_MEMBERS',
                targetMemberIds: pickedIds.filter((uid) =>
                  memberIds.includes(uid),
                ),
              },
      });
    } catch (submitError) {
      console.error(submitError);
      setError(
        getErrorMessage(
          submitError,
          isEditing
            ? 'Unable to update this expense.'
            : 'Unable to add this expense.',
        ),
        submitError instanceof Error
          ? submitError.message
          : String(submitError),
      );
    }
  };

  const handleDelete = async () => {
    if (!onDelete) {
      return;
    }
    if (
      initialExpense &&
      Object.keys(getEarlyPayments(initialExpense)).length > 0
    ) {
      setError(
        'Someone recorded paying toward this early. Remove it from the Dues summary (Remove, next to the early payment) before deleting.',
      );
      return;
    }
    const confirmed = await confirm({
      title: 'Delete expense',
      message: `Delete "${editedExpense?.title}"? This action cannot be undone.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      await onDelete();
    } catch (deleteError) {
      console.error(deleteError);
      setError(
        getErrorMessage(deleteError, 'Unable to delete this expense.'),
        deleteError instanceof Error
          ? deleteError.message
          : String(deleteError),
      );
    }
  };

  const privateLine = isPrivate ? (
    <p className='text-muted-foreground flex items-start gap-1.5 text-sm'>
      <Lock className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
      {PRIVATE_NOTE}
    </p>
  ) : null;

  const receiptNoticeLines = receiptNotices.length > 0 && (
    <div className='space-y-1' role='status'>
      {receiptNotices.map((line) => (
        <p key={line} className='text-muted-foreground text-sm'>
          {line}
        </p>
      ))}
    </div>
  );

  const planPicker = (onPicked: () => void) => (
    <div className='space-y-3'>
      <PillRow label='Kind'>
        {PLAN_GROUP_FILTERS.filter(
          ({ value }) =>
            value === 'ALL' || planPills.some(({ group }) => group === value),
        ).map(({ value, label, icon }) => (
          <Pill
            key={value}
            icon={icon}
            isSelected={planGroup === value}
            onClick={() => setPlanGroup(value)}
            isThin
          >
            {label}
          </Pill>
        ))}
      </PillRow>
      <PillGroup
        label={isPrivate ? 'Your itinerary' : 'Without an expense yet'}
        options={planPills
          .filter(({ group }) => planGroup === 'ALL' || group === planGroup)
          .map(({ key, label, group }): PillOption<string> => ({
            value: key,
            label,
            icon: PLAN_GROUP_FILTERS.find((filter) => filter.value === group)
              ?.icon,
          }))}
        value={linkKey || null}
        onChange={(key) => {
          pickLink(key);
          onPicked();
        }}
      />
    </div>
  );

  const titleField = (
    <div className='space-y-1.5'>
      <Label>Expense title</Label>
      <Input
        aria-label='Expense title'
        placeholder='Groceries at Sprouts'
        variant='outline'
        value={data.title}
        onChange={(event) => set({ title: event.target.value })}
      />
      {pickedSubject && data.title.trim() !== pickedSubject.title && (
        <ActionChips
          actions={[
            {
              key: 'title',
              icon: <Undo2 className='size-4' aria-hidden='true' />,
              label: 'Use the itinerary item title',
              onClick: () => set({ title: pickedSubject.title }),
            },
          ]}
        />
      )}
    </div>
  );
  const categoryField = (
    <PickOrCreate
      label='Category'
      options={categoryOptions}
      choice={data.category.choice}
      newText={data.category.newLabel}
      newPillLabel='New category'
      newPlaceholder='Souvenirs'
      showAll
      onChange={pickCategory}
    />
  );

  const audienceOptions: PillOption<Audience>[] = [
    {
      value: 'EVERYONE',
      label: `Everyone · ${memberIds.length}`,
      icon: <Users className='size-4' aria-hidden='true' />,
    },
    {
      value: 'PICK',
      label: 'Some of us',
      icon: <UserCheck className='size-4' aria-hidden='true' />,
    },
    ...(onSubmitPersonal
      ? [
          {
            value: 'ME' as const,
            label: 'Just me',
            icon: <Lock className='size-4' aria-hidden='true' />,
          },
        ]
      : []),
  ];
  const peoplePills = (
    <div className='space-y-2'>
      <MultiPillGroup
        label='People'
        options={memberIds.map((uid) => ({
          value: uid,
          label: memberLabel(uid),
        }))}
        values={pickedIds}
        onChange={(next) => {
          hasChosenAudience.current = true;
          set({ pickedIds: next });
        }}
      />
    </div>
  );

  const paidAnswers: PillOption<PaidAnswer>[] = [
    {
      value: 'NOT_YET',
      label: 'Not yet',
      icon: <Clock className='size-4' aria-hidden='true' />,
    },
    {
      value: 'ME',
      label: 'I paid it',
      icon: <Check className='size-4' aria-hidden='true' />,
    },
    ...(isPrivate
      ? []
      : [
          {
            value: 'OTHER' as const,
            label: 'Someone else paid',
            icon: <User className='size-4' aria-hidden='true' />,
          },
        ]),
  ];
  const basisWord = sharesPrice && price.basis === 'each' ? 'each' : 'total';
  const needsCameTo = data.paid !== 'NOT_YET' && price.mode === 'range';
  const isPaidAnswered =
    (data.paid !== 'OTHER' || data.payer !== null) &&
    (!needsCameTo || parseAmount(data.cameTo) !== null);
  const getPaidSummary = () => {
    if (data.paid === 'NOT_YET') return 'Not paid yet';
    const cameAmount = parseAmount(data.cameTo);
    const came =
      needsCameTo && cameAmount !== null
        ? ` · came to ${formatMoney(cameAmount)}`
        : '';
    if (data.paid === 'ME' || data.payer === currentUserId)
      return `Paid by you${came}`;
    if (data.payer === null) return 'Someone else paid';
    return data.payer === EACH_OWN
      ? `Each paid their own${came}`
      : `Paid by ${memberLabel(data.payer)}${came}`;
  };
  const priceSummary = getPriceSummary({
    price,
    headcount: sharesPrice ? headcount : 1,
    customSplit,
  });

  const steps: QuestionStep[] = [
    ...(canChoosePlan
      ? [
          {
            id: 'for',
            title: 'What’s it for?',
            summaryLabel: isLinked
              ? isPrivate
                ? 'Filled in from'
                : 'Linked to'
              : 'What it’s for',
            summaryValue:
              isLinked && pickedSubject
                ? pickedSubject.title
                : data.isForOther
                  ? 'Something else'
                  : '',
            summaryDetail: isLinked
              ? [
                  summaryCategory
                    ? getExpenseCategoryKeyLabel(summaryCategory)
                    : null,
                  summaryDay,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'No category or day yet'
              : undefined,
            isAnswered: isLinked || data.isForOther,
            blocker: 'Pick one, or choose Something else.',
            render: ({ moveOn }: { moveOn: () => void }) => (
              <div className='space-y-4'>
                {privateLine}
                {planPills.length > 0 && (
                  <div inert={isReadingReceipt}>{planPicker(moveOn)}</div>
                )}
                {isPrivate ? (
                  <FillFromReceipt
                    onBusyChange={setIsReadingReceipt}
                    onRead={(reading) => {
                      fillFromReceipt(reading);
                      moveOn();
                    }}
                  >
                    {somethingElse(moveOn, isReadingReceipt)}
                  </FillFromReceipt>
                ) : (
                  <ActionGroup isRoomy>
                    {somethingElse(moveOn, false)}
                    {canSplitReceipt && (
                      <ActionRow
                        isRoomy
                        isGrouped
                        icon={<ScanLine />}
                        label='Split a receipt'
                        subtitle='Take a photo; an AI reads the items'
                        onClick={splitReceipt}
                      />
                    )}
                  </ActionGroup>
                )}
              </div>
            ),
          },
        ]
      : []),
    {
      id: 'what',
      title: 'What was it?',
      summaryLabel: 'Title and category',
      summaryValue: [
        data.title.trim(),
        summaryCategory ? getExpenseCategoryKeyLabel(summaryCategory) : null,
      ]
        .filter(Boolean)
        .join(' · '),
      isAnswered: data.title.trim() !== '' && summaryCategory !== null,
      isPreAnswered: isLinked || Boolean(prefill),
      blocker:
        data.title.trim() === ''
          ? 'Add a title to continue.'
          : 'Pick a category to continue.',
      render: () => (
        <div className='space-y-4'>
          {privateLine}
          {receiptNoticeLines}
          {titleField}
          {categoryField}
          {canChoosePlan && !isLinked && (
            <div>
              <RevealChip
                icon={
                  isPrivate ? (
                    <ListChecks className='size-4' aria-hidden='true' />
                  ) : (
                    <Link2 className='size-4' aria-hidden='true' />
                  )
                }
                onClick={() => questions.reopen('for')}
              >
                Choose from your itinerary
              </RevealChip>
            </div>
          )}
        </div>
      ),
    },
    ...(canShare && !isStartingPrivate
      ? [
          {
            id: 'who',
            title: 'Who’s it for?',
            summaryLabel: 'Who’s it for',
            summaryValue:
              audience === 'EVERYONE'
                ? `Everyone · ${memberIds.length}`
                : audience === 'ME'
                  ? 'Just me'
                  : pickedNames.join(', '),
            isAnswered: audience !== 'PICK' || pickedIds.length > 0,
            blocker: 'Pick at least one person to continue.',
            render: ({ moveOn }: { moveOn: () => void }) => (
              <div className='space-y-3'>
                <PillGroup
                  label='Who’s it for'
                  options={audienceOptions}
                  value={audience}
                  onChange={(next) => {
                    pickAudience(next);
                    if (next !== 'PICK') moveOn();
                  }}
                />
                {audience === 'PICK' && peoplePills}
                {privateLine}
              </div>
            ),
          },
        ]
      : []),
    ...(sharesPrice
      ? [
          {
            id: 'priced',
            title: 'How is it priced?',
            summaryLabel: 'How it’s priced',
            summaryValue:
              price.basis === null
                ? ''
                : price.basis === 'each'
                  ? 'A price for each person'
                  : 'One price for all of us',
            isAnswered: price.basis !== null,
            blocker: 'Pick how it’s priced to continue.',
            render: ({ moveOn }: { moveOn: () => void }) => (
              <BasisCards
                value={price.basis}
                onPick={(basis) => {
                  setPrice({ basis });
                  moveOn();
                }}
                headcount={headcount}
                names={pickedNames}
                isFood={isFood}
              />
            ),
          },
        ]
      : []),
    {
      id: 'know',
      title: 'Do you know the amount yet?',
      summaryLabel: 'Amount known',
      summaryValue: price.mode === 'amount' ? 'Yes, exactly' : 'Roughly',
      isAnswered: true,
      render: ({ moveOn }) => (
        <div className='space-y-3'>
          {privateLine}
          <KindPills
            value={price.mode}
            onPick={(mode) => {
              isModeAutoSet.current = false;
              hasChosenMode.current = true;
              setPrice({ mode });
              moveOn();
            }}
          />
        </div>
      ),
    },
    {
      id: 'amount',
      title: 'How much?',
      summaryLabel: 'Amount',
      summaryValue: priceSummary,
      isAnswered: reading !== null,
      blocker:
        price.mode === 'range' &&
        parseAmount(price.min) !== null &&
        parseAmount(price.max) !== null &&
        reading === null
          ? 'The highest can’t be below the lowest.'
          : 'Enter an amount to continue.',
      render: () => (
        <div className='space-y-4'>
          {privateLine}
          {receiptNoticeLines}
          <div className='flex flex-wrap gap-2'>
            {sharesPrice && (
              <BasisPill
                basis={price.basis}
                onChange={() => questions.reopen('priced')}
              />
            )}
            <KindPill
              mode={price.mode}
              onChange={() => questions.reopen('know')}
            />
          </div>
          <AmountEntry
            price={price}
            onChange={setPrice}
            sharesPrice={sharesPrice}
            headcount={headcount}
            names={pickedNames}
            customSplit={customSplit}
            autoFocus
          />
        </div>
      ),
    },
    {
      id: 'paid',
      title: 'Paid yet?',
      summaryLabel: 'Paid',
      summaryValue: getPaidSummary(),
      isAnswered: isPaidAnswered,
      blocker:
        data.paid === 'OTHER' && data.payer === null
          ? 'Pick who paid.'
          : needsCameTo
            ? 'Enter what it came to.'
            : null,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          {privateLine}
          <PillGroup
            label='Paid yet'
            options={paidAnswers}
            value={data.paid}
            onChange={(next) => {
              set({ paid: next, payer: next === 'OTHER' ? data.payer : null });
              if (
                next === 'NOT_YET' ||
                (next === 'ME' && price.mode === 'amount')
              )
                moveOn();
            }}
          />
          {data.paid === 'OTHER' && (
            <div className='space-y-1.5'>
              <Label className='text-muted-foreground text-sm'>Who paid?</Label>
              <PayerPills
                label='Who paid'
                members={payerMembers.filter((member) => !member.isYou)}
                value={data.payer}
                onPick={(payer) => {
                  set({ payer });
                  if (price.mode === 'amount') moveOn();
                }}
              />
            </div>
          )}
          {needsCameTo && (
            <div className='space-y-1.5'>
              <Label>What did it come to?</Label>
              <div className='flex items-center gap-3'>
                <MoneyInput
                  variant='outline'
                  ariaLabel={`What it came to, ${basisWord}`}
                  placeholder='0.00'
                  wrapperClassName='flex-1'
                  value={data.cameTo}
                  onChange={(cameTo) => set({ cameTo })}
                />
                {sharesPrice && (
                  <span className='text-muted-foreground'>{basisWord}</span>
                )}
              </div>
              {reading?.kind === 'range' && (
                <p className='text-muted-foreground text-sm'>
                  You expected {formatMoneyRange(reading.min, reading.max)}
                  {sharesPrice ? ` ${basisWord}` : ''}
                </p>
              )}
            </div>
          )}
        </div>
      ),
    },
  ];
  const questions = useQuestionFlow({
    steps,
    foldAnswered: draft.restored !== null,
  });
  const askedSteps = steps.filter(
    (step) => !(step.isPreAnswered === true && step.isAnswered),
  );
  const goBack = questions.back;
  // While asking, the flow's own steps take the gesture one question at a time; from the review only this one does.
  useBackStep(
    isOpen && !isEditing && questions.isReview && goBack !== null,
    () => goBack?.(),
  );
  const stepTotal = askedSteps.length + 1;
  const stepNumber = questions.hasReviewed
    ? stepTotal
    : askedSteps.findIndex((step) => step.id === questions.open?.id) + 1;
  const progress = (
    <div
      role='progressbar'
      aria-label={`Step ${stepNumber} of ${stepTotal}`}
      aria-valuemin={1}
      aria-valuemax={stepTotal}
      aria-valuenow={stepNumber}
      className='flex gap-1'
    >
      {Array.from({ length: stepTotal }, (_, index) => (
        <span
          key={index}
          className={join(
            'h-0.5 flex-1 rounded-full',
            index < stepNumber ? 'bg-primary' : 'bg-border',
          )}
        />
      ))}
    </div>
  );
  const linkedIcon = link
    ? PLAN_GROUP_FILTERS.find(
        (filter) => filter.value === getPlanGroup(link, events),
      )?.icon
    : null;
  const linkedSummary = isLinked && pickedSubject && !prefill && (
    <div className='border-border flex items-center gap-3 rounded-2xl border p-2 pr-1'>
      <span
        className='bg-muted flex size-10 shrink-0 items-center justify-center rounded-xl [&>svg]:size-5'
        aria-hidden='true'
      >
        {linkedIcon}
      </span>
      <span className='min-w-0 flex-1'>
        {isPrivate && (
          <span className='text-muted-foreground block text-xs'>
            Filled in from
          </span>
        )}
        <span className='block truncate font-medium'>
          {pickedSubject.title}
        </span>
        {summaryDay && (
          <span className='text-muted-foreground block truncate text-sm'>
            {summaryDay}
          </span>
        )}
      </span>
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        className='relative shrink-0 before:absolute before:-inset-2 before:content-[""]'
        aria-label={`${isPrivate ? 'Filled in from' : 'Linked to'} ${pickedSubject.title}, change`}
        onClick={() => questions.reopen('for')}
      >
        Change
      </Button>
    </div>
  );
  const renderAnswered = (
    answered: QuestionStep[],
    reopen: (id: string) => void,
  ) => (
    <div className='space-y-4'>
      {progress}
      {!questions.hasReviewed && questions.open?.id !== 'for' && linkedSummary}
      {questions.hasReviewed && (
        <>
          <h3 className='text-2xl leading-tight font-semibold'>
            Anything else?
          </h3>
          {privateLine}
          <div className='space-y-2'>
            {answered
              .filter(
                (step) =>
                  step.id !== 'priced' &&
                  step.id !== 'know' &&
                  !(step.id === 'for' && !isLinked),
              )
              .map((step) => (
                <SummaryRow
                  key={step.id}
                  label={step.summaryLabel}
                  ariaLabel={`${step.summaryLabel}, ${step.summaryValue || 'not answered yet'}, change`}
                  detail={step.summaryDetail}
                  onClick={() => reopen(step.id)}
                >
                  {step.summaryValue || (
                    <span className='text-muted-foreground'>
                      Not answered yet
                    </span>
                  )}
                </SummaryRow>
              ))}
          </div>
        </>
      )}
    </div>
  );

  const chips = [
    ...(hasDayField || linkedDay !== null
      ? []
      : [
          {
            key: 'day',
            label: 'Trip day',
            icon: <CalendarDays className='h-4 w-4' />,
          },
        ]),
    ...(data.showGroup || isPrivate
      ? []
      : [
          { key: 'group', label: 'Group', icon: <Route className='h-4 w-4' /> },
        ]),
    ...(data.showNote
      ? []
      : [
          {
            key: 'note',
            label: 'Note',
            icon: <StickyNote className='h-4 w-4' />,
          },
        ]),
    ...(canSplitReceipt && Boolean(prefill)
      ? [
          {
            key: 'receipt',
            label: 'Split a receipt',
            icon: <Receipt className='h-4 w-4' />,
            isWide: true,
          },
        ]
      : []),
  ];
  const addChip = (key: string) => {
    if (key === 'receipt') {
      splitReceipt();
    } else if (key === 'day') {
      set({ showDay: true });
    } else if (key === 'group') {
      set({ showGroup: true });
    } else {
      set({ showNote: true });
    }
  };

  const extras = (
    <>
      {hasDayField && (
        <RemovableField
          label='Trip day'
          removeLabel='Remove day'
          onRemove={() => set({ showDay: false, dayIndex: '' })}
        >
          <AppSelect
            options={dayOptions}
            value={data.dayIndex}
            onChange={(value) => set({ dayIndex: value })}
          />
          {pickedSubject?.dayIndex != null &&
            data.dayIndex !== String(pickedSubject.dayIndex) && (
              <div className='mt-1'>
                <ActionChips
                  actions={[
                    {
                      key: 'day',
                      icon: <Undo2 className='size-4' aria-hidden='true' />,
                      label: 'Use the itinerary item day',
                      onClick: () =>
                        set({ dayIndex: String(pickedSubject.dayIndex) }),
                    },
                  ]}
                />
              </div>
            )}
        </RemovableField>
      )}
      {data.showGroup && !isPrivate && (
        <RemovableField
          label='Group'
          removeLabel='Remove from group'
          onRemove={() => set({ showGroup: false })}
        >
          <PickOrCreate
            label='Group'
            options={groupOptions}
            choice={data.group.choice}
            newText={data.group.newLabel}
            newPillLabel='New group'
            newPlaceholder='Dinner at Ichiran'
            onChange={(choice, newLabel) =>
              set({ group: { choice, newLabel } })
            }
          />
        </RemovableField>
      )}
      {data.showNote && (
        <RemovableField
          label='Note'
          removeLabel='Remove note'
          onRemove={() => set({ showNote: false })}
        >
          <Textarea
            rows={2}
            value={data.note}
            onChange={(event) => set({ note: event.target.value })}
            variant='outline'
            placeholder='Anything worth remembering about this expense'
          />
        </RemovableField>
      )}
      {chips.length > 0 && (
        <AddFieldChips
          heading='Add to this expense'
          chips={chips}
          onAdd={addChip}
        />
      )}
    </>
  );

  const showLinkPicker = isEditing && linkables.length > 0;
  const editLinkBlock = showLinkPicker && (
    <div className='space-y-2'>
      {isLinkPickerOpen ? (
        <>
          <Label>What’s this expense for?</Label>
          {planPicker(() => setIsLinkPickerOpen(false))}
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='w-full gap-1.5'
            onClick={() => setIsLinkPickerOpen(false)}
          >
            <ChevronUp className='h-4 w-4' aria-hidden='true' />
            Hide itinerary
          </Button>
        </>
      ) : pickedSubject ? (
        <SummaryRow
          label={isPrivate ? 'Filled in from' : 'Linked to'}
          detail='Tap to change what it is for'
          onClick={() => setIsLinkPickerOpen(true)}
        >
          {pickedSubject.title}
        </SummaryRow>
      ) : (
        <RevealChip
          icon={
            isPrivate ? (
              <ListChecks className='size-4' aria-hidden='true' />
            ) : (
              <Link2 className='size-4' aria-hidden='true' />
            )
          }
          onClick={() => setIsLinkPickerOpen(true)}
        >
          Choose from your itinerary
        </RevealChip>
      )}
      {pickedSubject && !isLinkPickerOpen && (
        <RevealChip onClick={() => set({ link: null })}>
          {isPrivate ? 'Clear' : 'Remove link'}
        </RevealChip>
      )}
    </div>
  );

  const getPayerNote = () => {
    if (
      data.paid !== 'OTHER' ||
      data.payer === null ||
      data.payer === EACH_OWN
    ) {
      return null;
    }
    const name = data.payer === currentUserId ? 'you' : memberLabel(data.payer);
    return `Once it’s marked paid by ${name}, only ${name} can change or delete it.`;
  };
  const getNote = () => {
    if (error !== null) return null;
    if (isEditing || questions.hasReviewed) {
      if (isFormComplete) return isEditing ? null : getPayerNote();
      return data.title.trim() === ''
        ? 'Add a title to continue.'
        : summaryCategory === null
          ? 'Pick a category to add it.'
          : 'Enter an amount to add it.';
    }
    return (
      questions.blocker ??
      (questions.open?.id === 'paid' && questions.open.isAnswered
        ? getPayerNote()
        : null)
    );
  };
  const isPaidAdd = !isEditing && data.paid !== 'NOT_YET';
  const primary =
    isEditing || questions.hasReviewed ? (
      <Button
        type='button'
        loading={isSubmitting}
        disabled={
          isSubmitting || !isFormComplete || (!isEditing && !isPaidAnswered)
        }
        onClick={() => void handleSubmit()}
      >
        {isSubmitting
          ? isEditing
            ? 'Saving…'
            : 'Adding…'
          : isEditing
            ? 'Save'
            : isPaidAdd
              ? 'Add as paid'
              : 'Add'}
      </Button>
    ) : (
      <Button
        type='button'
        disabled={!questions.open?.isAnswered}
        onClick={questions.advance}
      >
        Next
      </Button>
    );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={() => void requestClose()}
      title={
        isEditing ? 'Edit expense' : isPrivate ? 'Personal expense' : 'Expense'
      }
    >
      <div
        className={join(
          'flex flex-col gap-5',
          !isEditing &&
            'max-sm:min-h-[calc(92dvh-7.3rem)] max-sm:[@media(max-height:599px)]:min-h-[calc(92dvh-6.3rem)]',
        )}
      >
        <div className='flex-1 space-y-5'>
          {draft.isNoticeShown && (
            <DraftRestoredNotice
              onDismiss={draft.hideNotice}
              onStartOver={() => {
                setData(startData);
                draft.hideNotice();
              }}
            />
          )}
          {isEditing ? (
            <>
              {privateLine}
              {editLinkBlock}
              {titleField}
              {categoryField}
              {!isPrivate && (
                <SummaryRow
                  label={
                    <span className='inline-flex items-center gap-1'>
                      Who it’s for
                      <HelpTip title='Who it’s for'>
                        <p>
                          To change who shares it, use Edit split on the
                          expense.
                        </p>
                      </HelpTip>
                    </span>
                  }
                >
                  {audience === 'EVERYONE'
                    ? `Everyone · ${memberIds.length}`
                    : pickedNames.join(', ')}
                </SummaryRow>
              )}
              <PriceQuestion
                isExactOnly={initialPersonal?.status === 'PAID'}
                price={price}
                onChange={setPrice}
                sharesPrice={sharesPrice}
                headcount={headcount}
                names={pickedNames}
                customSplit={customSplit}
                isFood={isFood}
              />
              {extras}
            </>
          ) : (
            <>
              {prefill && pickedSubject && (
                <SummaryRow
                  label={isPrivate ? 'Filled in from' : 'Linked to'}
                  detail={
                    [
                      summaryCategory
                        ? getExpenseCategoryKeyLabel(summaryCategory)
                        : null,
                      summaryDay,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                >
                  {pickedSubject.title}
                </SummaryRow>
              )}
              <QuestionFlow flow={questions} renderAnswered={renderAnswered} />
              {questions.hasReviewed && extras}
            </>
          )}
          {error && (
            <div key={error} className='space-y-2'>
              <p
                ref={errorRef}
                role='alert'
                className='text-destructive text-sm'
              >
                {error}
              </p>
              {issue?.detail && <DebugDetails message={issue.detail} />}
            </div>
          )}
        </div>
        <ModalFooterActions
          note={getNote()}
          leftActions={
            isEditing &&
            onDelete && (
              <DeleteIconButton
                onClick={() => void handleDelete()}
                disabled={isSubmitting}
              />
            )
          }
          cancelAction={
            goBack !== null && !isEditing ? (
              <Button
                type='button'
                variant='secondary'
                className='gap-1'
                onClick={goBack}
              >
                <ChevronLeft className='size-4' aria-hidden='true' />
                Back
              </Button>
            ) : (
              <Button
                type='button'
                variant='secondary'
                onClick={() => void requestClose()}
              >
                Cancel
              </Button>
            )
          }
          rightActions={primary}
        />
      </div>
    </FormSheet>
  );
}

export default ExpenseFlow;
