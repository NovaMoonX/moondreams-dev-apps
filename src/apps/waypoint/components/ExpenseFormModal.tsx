import { useMemo, useRef, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import type { FormField } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import {
  ArrowLeftRight,
  CalendarDays,
  ChevronUp,
  Link2,
  Pencil,
  Receipt,
  Route,
  StickyNote,
} from 'lucide-react';

import { getErrorMessage } from '@/utils/errorUtils';
import { useAppSelector } from '@/store';
import {
  selectExpenseLinkKeys,
  selectSortedRentals,
  selectSortedStays,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useUserInfo } from '@/hooks/useUserInfo';
import { getDayDateLabel, getDayOptions } from '@/utils/dateRangeUtils';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import Pill from '@/components/Pill';
import { MultiPillGroup, PillGroup, PillRow } from '@/components/PillGroup';
import type { ReceiptSplitPrefill } from '@apps/waypoint/components/ReceiptSplitScreen';
import type { PersonalExpenseSubmitValues } from '@apps/waypoint/components/PersonalExpenseFormModal';
import {
  getActiveSplitAmounts,
  getEarlyPayments,
  getSplitMemberIds,
} from '@apps/waypoint/utils/splitCalculators';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import {
  EVENT_TYPE_EMOJIS,
  MAX_DAYS_OUTSIDE_TRIP,
} from '@apps/waypoint/constants';
import type {
  ExpenseCategory,
  ExpenseLink,
  ExpenseStatus,
  TimelineEvent,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getExpenseLinkKey,
  getLinkableSubjects,
} from '@apps/waypoint/utils/relatedSubjects';
import {
  getExpenseCategoryKey,
  getExpenseCategoryKeyEmoji,
  getExpenseCategoryKeyLabel,
  parseExpenseCategoryKey,
  toCustomCategoryKey,
} from '@apps/waypoint/utils/expenseCategories';

const usd = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
});

const describePrice = ({
  isEach,
  amount,
  headcount,
  isPick,
  customSplit,
}: {
  isEach: boolean;
  amount: number | null;
  headcount: number;
  isPick: boolean;
  customSplit: 'kept' | 'reset' | null;
}) => {
  if (headcount <= 1) {
    return 'It is just one person, so that is the whole amount.';
  }
  const people = `${headcount} people`;
  if (customSplit === 'kept') {
    return `Shared by ${people} with amounts you set in Edit split.`;
  }
  const resetNote =
    customSplit === 'reset'
      ? ' Your custom split starts over as an even one.'
      : '';
  if (amount !== null) {
    return isEach
      ? `Each of the ${people} pays ${usd.format(amount)}, so ${usd.format(amount * headcount)} in total.${resetNote}`
      : `${usd.format(amount)} shared by ${people} is ${usd.format(amount / headcount)} each.${resetNote}`;
  }
  if (isEach) {
    return isPick
      ? `Each of the ${people} you picked pays this much.${resetNote}`
      : `Everyone in the split pays this much, so the total grows with every person who joins.${resetNote}`;
  }
  return `We work out each person’s share for you.${resetNote}`;
};

type PlanGroup = 'TRAVEL' | 'ACTIVITY' | 'DINING' | 'STAY' | 'RENTAL' | 'OTHER';

const PLAN_GROUP_FILTERS: {
  value: 'ALL' | PlanGroup;
  label: string;
  emoji?: string;
}[] = [
  { value: 'ALL', label: 'All' },
  { value: 'TRAVEL', label: 'Travel', emoji: EVENT_TYPE_EMOJIS.TRAVEL },
  { value: 'ACTIVITY', label: 'Activities', emoji: EVENT_TYPE_EMOJIS.ACTIVITY },
  { value: 'DINING', label: 'Dining', emoji: EVENT_TYPE_EMOJIS.DINING },
  { value: 'STAY', label: 'Stays', emoji: '🏨' },
  { value: 'RENTAL', label: 'Rentals', emoji: '🚘' },
  { value: 'OTHER', label: 'Other' },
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

interface PriceValue {
  mode: 'amount' | 'range';
  isPerPerson: boolean;
  amount: string;
  min: string;
  max: string;
}

interface ExpenseFormData {
  title: string;
  category: ChoiceValue;
  price: PriceValue;
  dayIndex: string;
  note: string;
  group: ChoiceValue;
}

type Audience = 'EVERYONE' | 'PICK' | 'ME';

interface AudienceValue {
  audience: Audience;
  memberIds: string[];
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

export interface ExpensePrefill {
  attendeeIds: string[] | null;
  link: ExpenseLink;
  title: string;
  dayIndex: number | null;
  category: ExpenseCategory | null;
  prefersEstimate: boolean;
}

interface ExpenseFormModalProps {
  isOpen: boolean;
  trip: TripSpace;
  initialExpense?: TripExpense;
  /** Who "Add and mark paid" records as having paid. */
  currentUserId: string;
  prefill?: ExpensePrefill;
  /** Where a new expense starts: for the whole trip, or private to the person adding it. */
  initialAudience?: 'EVERYONE' | 'ME';
  /** `false` for someone who can't add trip expenses: the form is then only for private ones. */
  canShare?: boolean;
  categoryKeys: string[];
  /** Categories offered to a private expense: the trip's plus the person's own custom ones. */
  personalCategoryKeys?: string[];
  existingGroupLabels: string[];
  isSubmitting?: boolean;
  onSubmit: (values: ExpenseSubmitValues) => Promise<void> | void;
  /** Saves it as private to the person adding it; without it, "Just me" isn't offered. */
  onSubmitPersonal?: (
    values: PersonalExpenseSubmitValues,
  ) => Promise<void> | void;
  /** Hands what the form already knows to the receipt splitter; without it, the door isn't offered. */
  onSplitReceipt?: (prefill: ReceiptSplitPrefill) => void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

const { custom } = FormFactories;

function parseAmount(value: string): number | null {
  const parsed = Number(value);
  return value.trim() === '' || !Number.isFinite(parsed) || parsed < 0
    ? null
    : parsed;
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
): AudienceValue {
  const current = (attendeeIds ?? []).filter((uid) =>
    tripMemberIds.includes(uid),
  );
  return current.length === 0
    ? { audience: 'EVERYONE', memberIds: [] }
    : { audience: 'PICK', memberIds: current };
}

function getAudienceFromExpense(
  expense: TripExpense,
  tripMemberIds: string[],
): AudienceValue {
  const isEveryone =
    expense.targetType === 'EVERYONE_CURRENT' ||
    expense.targetType === 'EVERYONE_INCLUDING_FUTURE';
  return isEveryone
    ? { audience: 'EVERYONE', memberIds: [] }
    : {
        audience: 'PICK',
        memberIds: getSplitMemberIds(expense, tripMemberIds).filter((uid) =>
          tripMemberIds.includes(uid),
        ),
      };
}

function getDayValue(dayIndex: number | null | undefined): string {
  return dayIndex === null || dayIndex === undefined ? '' : String(dayIndex);
}

function isSameChoice(a: ChoiceValue, b: ChoiceValue) {
  return a.choice === b.choice && a.newLabel.trim() === b.newLabel.trim();
}

function isSameFormData(a: ExpenseFormData, b: ExpenseFormData) {
  return (
    a.title.trim() === b.title.trim() &&
    isSameChoice(a.category, b.category) &&
    a.price.mode === b.price.mode &&
    a.price.isPerPerson === b.price.isPerPerson &&
    a.price.amount.trim() === b.price.amount.trim() &&
    a.price.min.trim() === b.price.min.trim() &&
    a.price.max.trim() === b.price.max.trim() &&
    a.dayIndex === b.dayIndex &&
    a.note.trim() === b.note.trim() &&
    isSameChoice(a.group, b.group)
  );
}

function isSameAudience(a: AudienceValue, b: AudienceValue) {
  return (
    a.audience === b.audience &&
    a.memberIds.length === b.memberIds.length &&
    a.memberIds.every((uid) => b.memberIds.includes(uid))
  );
}

function getInitialFormData(
  initialExpense?: TripExpense,
  prefill?: ExpensePrefill,
): ExpenseFormData {
  return {
    title: initialExpense?.title ?? prefill?.title ?? '',
    category: {
      choice: initialExpense
        ? getExpenseCategoryKey(initialExpense)
        : (prefill?.category ?? ''),
      newLabel: '',
    },
    price: {
      mode: initialExpense
        ? initialExpense.amount === null
          ? 'range'
          : 'amount'
        : prefill?.prefersEstimate
          ? 'range'
          : 'amount',
      isPerPerson: initialExpense?.isPerPerson ?? false,
      amount:
        initialExpense?.amount === null
          ? ''
          : String(initialExpense?.amount ?? ''),
      min: String(initialExpense?.amountMin ?? ''),
      max: String(initialExpense?.amountMax ?? ''),
    },
    dayIndex: getDayValue(
      initialExpense ? initialExpense.dayIndex : prefill?.dayIndex,
    ),
    note: initialExpense?.note ?? '',
    group: { choice: initialExpense?.groupLabel ?? '', newLabel: '' },
  };
}

function ExpenseFormModal({
  isOpen,
  trip,
  initialExpense,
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
}: ExpenseFormModalProps) {
  const { confirm } = useActionModal();
  const [error, setError] = useState<string | null>(null);
  const events = useAppSelector(selectSortedTimelineEvents);
  const stays = useAppSelector(selectSortedStays);
  const rentals = useAppSelector(selectSortedRentals);
  const isEditing = Boolean(initialExpense);
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const expenseLinkKeys = useAppSelector(selectExpenseLinkKeys);
  const allSubjects = useMemo(
    () => (isOpen ? getLinkableSubjects(trip, events, stays, rentals) : []),
    [isOpen, trip, events, stays, rentals],
  );
  const linkables = useMemo(
    () => (prefill ? [] : allSubjects),
    [prefill, allSubjects],
  );
  const [openedFormData] = useState<ExpenseFormData>(() =>
    getInitialFormData(initialExpense, prefill),
  );
  const [formData, setFormData] = useState<ExpenseFormData>(openedFormData);
  // The form reads its data once, so picking a plan remounts it with the filled-in values.
  const [formKey, setFormKey] = useState(0);
  const [audienceValue, setAudienceValue] = useState<AudienceValue>(() => {
    if (initialExpense) {
      return getAudienceFromExpense(initialExpense, memberIds);
    }
    return onSubmitPersonal && (!canShare || initialAudience === 'ME')
      ? { audience: 'ME', memberIds: [] }
      : getAudienceFromAttendees(prefill?.attendeeIds, memberIds);
  });
  const autoFill = useRef({
    title: prefill?.title ?? '',
    category: prefill?.category ?? '',
    dayIndex: getDayValue(prefill?.dayIndex),
  });
  const hasChosenAudience = useRef(false);
  const isModeAutoSet = useRef(Boolean(prefill?.prefersEstimate));
  const startsPrivate =
    !initialExpense &&
    Boolean(onSubmitPersonal) &&
    (!canShare || initialAudience === 'ME');
  const [openedAudience] = useState(audienceValue);
  const [link, setLink] = useState<ExpenseLink | null>(
    initialExpense?.linkedTo ?? prefill?.link ?? null,
  );
  const [openedLink] = useState(link);
  const requestClose = useDiscardGuard({
    isDirty:
      !isSameFormData(formData, openedFormData) ||
      !isSameAudience(audienceValue, openedAudience) ||
      link?.kind !== openedLink?.kind ||
      link?.id !== openedLink?.id,
    onClose,
    isBusy: isSubmitting,
  });
  const [showGroupField, setShowGroupField] = useState(
    Boolean(initialExpense?.groupLabel),
  );
  const [showNoteField, setShowNoteField] = useState(
    Boolean(initialExpense?.note),
  );
  const [showDayField, setShowDayField] = useState(
    initialExpense
      ? initialExpense.dayIndex !== null
      : prefill?.dayIndex != null,
  );
  const [showTitleFields, setShowTitleFields] = useState(false);
  const [isPlanAnswered, setIsPlanAnswered] = useState(false);
  const [isLinkPickerOpen, setIsLinkPickerOpen] = useState(false);
  const [planGroup, setPlanGroup] = useState<'ALL' | PlanGroup>('ALL');
  const memberInfo = useUserInfo(memberIds);
  const { audience, memberIds: pickedIds } = audienceValue;
  const isPrivate = audience === 'ME';
  const { price } = formData;
  const mode = isPrivate ? 'amount' : price.mode;
  const rangeMin = parseAmount(price.min);
  const rangeMax = parseAmount(price.max);
  const isFormComplete =
    formData.title.trim() !== '' &&
    resolveChoice(formData.category) !== null &&
    (mode === 'amount'
      ? parseAmount(price.amount) !== null
      : rangeMin !== null && rangeMax !== null && rangeMax >= rangeMin) &&
    (isEditing || audience !== 'PICK' || pickedIds.length > 0);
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
  const shownPlanPills = planPills
    .filter(({ group }) => planGroup === 'ALL' || group === planGroup)
    .map(({ key, label }) => ({ value: key, label }));
  const pickedSubject = allSubjects.find(
    (subject) => getExpenseLinkKey(subject.link) === linkKey,
  );
  const linkedDay =
    !isEditing && pickedSubject?.dayIndex != null
      ? pickedSubject.dayIndex
      : null;
  const canChoosePlan =
    !isEditing && !prefill && (startsPrivate || (canShare && !isPrivate));
  const asksAboutPlan =
    canChoosePlan && planPills.length > 0 && !isPlanAnswered;
  const isLinked = !isEditing && Boolean(pickedSubject);
  const storedDayIndex =
    initialExpense?.dayIndex ??
    pickedSubject?.dayIndex ??
    prefill?.dayIndex ??
    null;
  const showLinkPicker = isEditing && linkables.length > 0;
  const dayOptions = useMemo(
    () => [
      { value: '', label: 'No specific day' },
      ...getDayOptions(
        trip.startDate,
        trip.endDate,
        storedDayIndex,
        MAX_DAYS_OUTSIDE_TRIP,
      ),
    ],
    [trip.startDate, trip.endDate, storedDayIndex],
  );
  const memberPillOptions = useMemo(
    () =>
      memberIds.map((uid) => ({
        value: uid,
        label: memberInfo?.map[uid]?.displayName || 'Trip member',
      })),
    [memberIds, memberInfo],
  );
  const categoryOptions = useMemo(
    () =>
      (isPrivate ? (personalCategoryKeys ?? categoryKeys) : categoryKeys).map(
        (key) => ({
          value: key,
          text: getExpenseCategoryKeyLabel(key),
          emoji: getExpenseCategoryKeyEmoji(key),
        }),
      ),
    [categoryKeys, isPrivate, personalCategoryKeys],
  );
  const groupOptions = useMemo(
    () => existingGroupLabels.map((label) => ({ value: label, text: label })),
    [existingGroupLabels],
  );
  const sharesPrice =
    !isPrivate && !(audience === 'PICK' && pickedIds.length <= 1);
  const hasPriceChanged =
    initialExpense !== undefined &&
    ((mode === 'amount' ? parseAmount(price.amount) : null) !==
      initialExpense.amount ||
      (sharesPrice && price.isPerPerson !== initialExpense.isPerPerson));
  const hasCustomSplit =
    initialExpense !== undefined &&
    getActiveSplitAmounts(initialExpense, memberIds) !== null;
  const willResetSplit = hasPriceChanged && hasCustomSplit;

  const areTitleFieldsVisible =
    isEditing ||
    !isLinked ||
    showTitleFields ||
    resolveChoice(formData.category) === null;
  const hasDayField =
    linkedDay === null && (showDayField || formData.dayIndex !== '');

  const resetField = (patch: Partial<ExpenseFormData>) => {
    setFormData((current) => ({ ...current, ...patch }));
    setFormKey((key) => key + 1);
  };

  const fields = useMemo(() => {
    const itemDay =
      pickedSubject?.dayIndex == null ? null : String(pickedSubject.dayIndex);
    const nextFields: FormField[] = areTitleFieldsVisible
      ? [
          custom({
            name: 'title',
            label: '',
            renderComponent: (props) => {
              const title = props.value as string;
              const itemTitle = pickedSubject?.title ?? null;
              return (
                <div className='space-y-1.5'>
                  <Label>Expense title</Label>
                  <Input
                    aria-label='Expense title'
                    placeholder='Dinner reservation'
                    variant='outline'
                    value={title}
                    onChange={(event) =>
                      props.onValueChange(event.target.value)
                    }
                  />
                  {itemTitle !== null && title.trim() !== itemTitle && (
                    <div className='flex justify-end'>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        className='text-muted-foreground h-auto px-0! py-0! text-xs font-normal'
                        onClick={() => props.onValueChange(itemTitle)}
                      >
                        Use the itinerary item title
                      </Button>
                    </div>
                  )}
                </div>
              );
            },
          }),
          custom({
            name: 'category',
            label: 'Category',
            renderComponent: (props) => (
              <ChoiceField
                value={props.value as ChoiceValue}
                onValueChange={
                  props.onValueChange as (value: ChoiceValue) => void
                }
                label='Category'
                options={categoryOptions}
                newPillLabel='New category'
                newPlaceholder='Souvenirs'
                showAll
              />
            ),
          }),
        ]
      : [];
    nextFields.push(
      custom({
        name: 'price',
        label: '',
        renderComponent: (props) => {
          const value = props.value as PriceValue;
          const valueMode = isPrivate ? 'amount' : value.mode;
          const isEach = value.isPerPerson && sharesPrice;
          const getAmountHeader = (label: string) => (
            <div className='flex items-center justify-between gap-3'>
              <p className='text-muted-foreground text-sm'>{label}</p>
              {sharesPrice && (
                <Button
                  type='button'
                  variant='link'
                  size='sm'
                  className='min-h-10 px-0!'
                  onClick={() =>
                    props.onValueChange({
                      ...value,
                      isPerPerson: !value.isPerPerson,
                    })
                  }
                >
                  {isEach ? 'Switch to total' : 'Switch to per person'}
                </Button>
              )}
            </div>
          );
          return (
            <div className='space-y-3'>
              <Label>How much is it?</Label>
              {!isPrivate && (
                <PillGroup
                  label='Exact or estimated'
                  options={[
                    { value: 'amount', label: 'Exact amount', emoji: '🧾' },
                    { value: 'range', label: 'Estimate', emoji: '🔮' },
                  ]}
                  value={value.mode}
                  onChange={(next) => {
                    isModeAutoSet.current = false;
                    props.onValueChange({ ...value, mode: next });
                  }}
                />
              )}
              {valueMode === 'amount' ? (
                <div className={sharesPrice ? '-mt-1' : 'mt-1'}>
                  {getAmountHeader(
                    isEach
                      ? 'Amount per person'
                      : sharesPrice
                        ? 'Total amount'
                        : 'Amount',
                  )}
                  <Input
                    type='number'
                    aria-label='Amount'
                    placeholder='0.00'
                    variant='outline'
                    value={value.amount}
                    onChange={(event) =>
                      props.onValueChange({
                        ...value,
                        amount: event.target.value,
                      })
                    }
                  />
                </div>
              ) : (
                <div className={sharesPrice ? '-mt-1' : 'mt-1'}>
                  {getAmountHeader(
                    isEach
                      ? 'Estimate per person'
                      : sharesPrice
                        ? 'Estimated total'
                        : 'Estimate',
                  )}
                  <div className='grid grid-cols-2 gap-3'>
                    <div className='space-y-1.5'>
                      <p className='text-muted-foreground text-xs'>Lowest</p>
                      <Input
                        type='number'
                        aria-label='Lowest it could be'
                        placeholder='0.00'
                        variant='outline'
                        value={value.min}
                        onChange={(event) =>
                          props.onValueChange({
                            ...value,
                            min: event.target.value,
                          })
                        }
                      />
                    </div>
                    <div className='space-y-1.5'>
                      <p className='text-muted-foreground text-xs'>Highest</p>
                      <Input
                        type='number'
                        aria-label='Highest it could be'
                        placeholder='0.00'
                        variant='outline'
                        value={value.max}
                        onChange={(event) =>
                          props.onValueChange({
                            ...value,
                            max: event.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
              {sharesPrice && (
                <p className='text-muted-foreground text-xs'>
                  {describePrice({
                    isEach,
                    amount:
                      valueMode === 'amount' ? parseAmount(value.amount) : null,
                    headcount:
                      audience === 'PICK' ? pickedIds.length : memberIds.length,
                    isPick: audience === 'PICK',
                    customSplit: !hasCustomSplit
                      ? null
                      : willResetSplit
                        ? 'reset'
                        : 'kept',
                  })}
                </p>
              )}
            </div>
          );
        },
      }),
    );

    if (hasDayField) {
      nextFields.push(
        custom({
          name: 'dayIndex',
          label: '',
          renderComponent: (props) => (
            <RemovableField
              label='Trip day'
              removeLabel='Remove day'
              onRemove={() => {
                setShowDayField(false);
                resetField({ dayIndex: '' });
              }}
            >
              <AppSelect
                options={dayOptions.map(({ value, label }) => ({
                  value,
                  text: label,
                }))}
                value={props.value as string}
                onChange={(value) => props.onValueChange(value)}
              />
              {itemDay !== null && props.value !== itemDay && (
                <div className='mt-1 flex justify-end'>
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='text-muted-foreground h-auto px-0! py-0! text-xs font-normal'
                    onClick={() => props.onValueChange(itemDay)}
                  >
                    Use the itinerary item day
                  </Button>
                </div>
              )}
            </RemovableField>
          ),
        }),
      );
    }

    if (showGroupField && !isPrivate) {
      nextFields.push(
        custom({
          name: 'group',
          label: '',
          renderComponent: (props) => (
            <RemovableField
              label='Group'
              removeLabel='Remove from group'
              onRemove={() => setShowGroupField(false)}
            >
              <ChoiceField
                value={props.value as ChoiceValue}
                onValueChange={
                  props.onValueChange as (value: ChoiceValue) => void
                }
                label='Group'
                options={groupOptions}
                newPillLabel='New group'
                newPlaceholder='Dinner at Ichiran'
              />
            </RemovableField>
          ),
        }),
      );
    }

    if (showNoteField) {
      nextFields.push(
        custom({
          name: 'note',
          label: '',
          renderComponent: (props) => (
            <RemovableField
              label='Note'
              removeLabel='Remove note'
              onRemove={() => setShowNoteField(false)}
            >
              <Textarea
                rows={2}
                value={props.value as string}
                onChange={(event) => props.onValueChange(event.target.value)}
                variant='outline'
                placeholder='Anything worth remembering about this expense'
              />
            </RemovableField>
          ),
        }),
      );
    }

    return nextFields;
  }, [
    areTitleFieldsVisible,
    pickedSubject?.title,
    pickedSubject?.dayIndex,
    categoryOptions,
    dayOptions,
    groupOptions,
    hasDayField,
    isPrivate,
    audience,
    memberIds.length,
    pickedIds.length,
    sharesPrice,
    hasCustomSplit,
    willResetSplit,
    showGroupField,
    showNoteField,
  ]);

  const pickLink = (nextKey: string) => {
    const picked = linkables.find(
      (subject) => getExpenseLinkKey(subject.link) === nextKey,
    );
    if (!picked) {
      return;
    }

    setLink(picked.link);
    setIsPlanAnswered(true);
    if (isEditing) {
      if (formData.dayIndex === '' && picked.dayIndex !== null) {
        setFormData((current) => ({
          ...current,
          dayIndex: getDayValue(picked.dayIndex),
        }));
        setFormKey((key) => key + 1);
      }
      return;
    }
    const nextAudience = getAudienceFromAttendees(
      picked.attendeeIds,
      memberIds,
    );
    const isAudienceUntouched = !hasChosenAudience.current && !isPrivate;
    const previous = autoFill.current;
    const isPriceUntouched =
      price.amount === '' && price.min === '' && price.max === '';
    const canFollowItem =
      isPriceUntouched &&
      !isPrivate &&
      (price.mode === 'amount' || isModeAutoSet.current);
    const nextMode = canFollowItem
      ? picked.prefersEstimate
        ? 'range'
        : 'amount'
      : price.mode;
    if (canFollowItem) {
      isModeAutoSet.current = picked.prefersEstimate;
    }
    setFormData((current) => ({
      ...current,
      price: { ...current.price, mode: nextMode },
      title:
        current.title.trim() === '' || current.title === previous.title
          ? picked.title
          : current.title,
      dayIndex:
        current.dayIndex === previous.dayIndex || current.dayIndex === ''
          ? getDayValue(picked.dayIndex)
          : current.dayIndex,
      category:
        picked.expenseCategory &&
        (current.category.choice === '' ||
          current.category.choice === previous.category)
          ? { choice: picked.expenseCategory, newLabel: '' }
          : current.category,
    }));
    autoFill.current = {
      title: picked.title,
      category: picked.expenseCategory ?? previous.category,
      dayIndex: getDayValue(picked.dayIndex),
    };
    if (isAudienceUntouched) {
      setAudienceValue(nextAudience);
    }
    setFormKey((key) => key + 1);
  };

  const handleSubmit = async (submitted: ExpenseFormData, markPaid = false) => {
    const data = { ...formData, ...submitted };
    const submittedMode = isPrivate ? 'amount' : data.price.mode;
    const amount =
      submittedMode === 'amount' ? parseAmount(data.price.amount) : null;
    const amountMin =
      submittedMode === 'range' ? parseAmount(data.price.min) : null;
    const amountMax =
      submittedMode === 'range' ? parseAmount(data.price.max) : null;
    const categoryChoice = resolveChoice(data.category);

    if (
      !data.title.trim() ||
      categoryChoice === null ||
      (submittedMode === 'amount' && amount === null) ||
      (submittedMode === 'range' && (amountMin === null || amountMax === null))
    ) {
      setError('Enter a title, a category, and a valid amount.');
      return;
    }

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

    setError(null);
    try {
      if (isPrivate && onSubmitPersonal && amount !== null) {
        await onSubmitPersonal({
          title: data.title,
          amount,
          status: markPaid ? 'PAID' : 'EXPECTED',
          dayIndex,
          category,
          customCategoryLabel,
          note: showNoteField ? data.note.trim() || null : null,
        });
        return;
      }
      await onSubmit({
        title: data.title,
        amount,
        amountMin,
        amountMax,
        payerUid: initialExpense
          ? initialExpense.payerUid
          : markPaid
            ? currentUserId
            : null,
        status: initialExpense?.status ?? (markPaid ? 'PAID' : 'EXPECTED'),
        dayIndex,
        currency: 'USD',
        paidAmount: initialExpense?.paidAmount ?? null,
        category,
        customCategoryLabel,
        note: showNoteField ? data.note.trim() || null : null,
        groupLabel: showGroupField ? resolveChoice(data.group) : null,
        isPerPerson: sharesPrice
          ? data.price.isPerPerson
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
      setError(
        getErrorMessage(
          submitError,
          isEditing
            ? 'Unable to update this expense.'
            : 'Unable to add this expense.',
        ),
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
      message: `Delete "${initialExpense?.title}"? This action cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    await onDelete();
  };

  const audienceOptions = [
    { value: 'EVERYONE' as const, label: 'Everyone', emoji: '👥' },
    { value: 'PICK' as const, label: 'Pick people', emoji: '🎯' },
    ...(onSubmitPersonal
      ? [{ value: 'ME' as const, label: 'Just me', emoji: '🔒' }]
      : []),
  ];
  const privateNote =
    'Only you can see this. It stays out of everyone’s list, totals and dues.';

  const getReceiptCategory = () => {
    const key = resolveChoice(formData.category);
    const parsed =
      key === null
        ? null
        : parseExpenseCategoryKey(
            formData.category.choice === NEW_CHOICE
              ? toCustomCategoryKey(key)
              : key,
          );
    return {
      category: parsed?.category ?? null,
      customCategoryLabel: parsed?.customCategoryLabel ?? null,
    };
  };
  const canSplitReceipt =
    !isEditing && !isPrivate && canShare && Boolean(onSplitReceipt);
  const receiptChip = {
    key: 'receipt',
    label: 'Split a receipt',
    icon: <Receipt className='h-4 w-4' />,
    isWide: true,
  };
  const splitReceipt = () =>
    onSplitReceipt?.({
      title: formData.title.trim() || pickedSubject?.title || '',
      dayIndex:
        linkedDay ??
        (formData.dayIndex === '' ? null : Number(formData.dayIndex)),
      link,
      ...getReceiptCategory(),
    });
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
    ...(showGroupField || isPrivate
      ? []
      : [
          { key: 'group', label: 'Group', icon: <Route className='h-4 w-4' /> },
        ]),
    ...(showNoteField
      ? []
      : [
          {
            key: 'note',
            label: 'Note',
            icon: <StickyNote className='h-4 w-4' />,
          },
        ]),
    ...(canSplitReceipt ? [receiptChip] : []),
  ];
  const addChip = (key: string) => {
    if (key === 'receipt') {
      splitReceipt();
    } else if (key === 'day') {
      setShowDayField(true);
    } else if (key === 'group') {
      setShowGroupField(true);
    } else {
      setShowNoteField(true);
    }
  };
  const summaryDay =
    formData.dayIndex === ''
      ? null
      : getDayDateLabel(trip.startDate, Number(formData.dayIndex));
  const summaryCategory = resolveChoice(formData.category);
  const planPicker = (
    <>
      <PillRow label='Kind'>
        {PLAN_GROUP_FILTERS.filter(
          ({ value }) =>
            value === 'ALL' || planPills.some(({ group }) => group === value),
        ).map(({ value, label, emoji }) => (
          <Pill
            key={value}
            emoji={emoji}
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
        options={shownPlanPills}
        value={linkKey || null}
        onChange={(key) => {
          pickLink(key);
          setIsLinkPickerOpen(false);
        }}
      />
    </>
  );
  const planQuestion = (
    <div className='space-y-4'>
      <div className='min-h-60 space-y-2'>
        <Label className='mb-1'>What&apos;s this expense for?</Label>
        {planPicker}
      </div>
      <Button
        type='button'
        variant='primary'
        className='w-full'
        onClick={() => {
          setLink(null);
          setIsPlanAnswered(true);
        }}
      >
        Something else
      </Button>
      {canSplitReceipt && (
        <AddFieldChips
          heading='Have the bill?'
          chips={[receiptChip]}
          onAdd={splitReceipt}
        />
      )}
    </div>
  );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={isPrivate ? 'Personal expense' : 'Expense'}
    >
      {asksAboutPlan ? (
        <>
          {planQuestion}
          <div className='mt-6'>
            <ModalFooterActions
              cancelAction={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={requestClose}
                >
                  Cancel
                </Button>
              }
              rightActions={null}
            />
          </div>
        </>
      ) : (
        <>
          {isLinked && pickedSubject && (
            <div className='bg-muted/50 mb-4 space-y-1 rounded-xl p-3'>
              <p className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
                {isPrivate ? 'Filled in from' : 'Linked to'}
              </p>
              <p className='font-semibold'>{pickedSubject.title}</p>
              <p className='text-muted-foreground text-sm'>
                {[
                  summaryCategory
                    ? getExpenseCategoryKeyLabel(summaryCategory)
                    : null,
                  summaryDay,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'No category or day yet'}
              </p>
              <div className='flex flex-wrap gap-x-4 gap-y-1 pt-1'>
                {!prefill && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='min-h-10 gap-1.5 px-0!'
                    onClick={() => setIsPlanAnswered(false)}
                  >
                    <ArrowLeftRight
                      className='h-3.5 w-3.5'
                      aria-hidden='true'
                    />
                    Change
                  </Button>
                )}
                {!showTitleFields && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='min-h-10 gap-1.5 px-0!'
                    onClick={() => setShowTitleFields(true)}
                  >
                    <Pencil className='h-3.5 w-3.5' aria-hidden='true' />
                    Edit title or category
                  </Button>
                )}
              </div>
            </div>
          )}
          {canChoosePlan && !isLinked && planPills.length > 0 && (
            <Button
              type='button'
              variant='link'
              size='sm'
              className='mb-2 min-h-10 gap-1.5 px-0!'
              onClick={() => setIsPlanAnswered(false)}
            >
              <Link2 className='h-3.5 w-3.5' aria-hidden='true' />
              Choose from your itinerary
            </Button>
          )}
          {!isEditing && canShare && !startsPrivate && (
            <div className='mb-4 space-y-2'>
              <Label>Who&apos;s this for?</Label>
              <PillGroup
                label="Who's this for"
                options={audienceOptions}
                value={audience}
                onChange={(next) => {
                  hasChosenAudience.current = true;
                  setIsPlanAnswered(true);
                  setAudienceValue((current) => ({
                    ...current,
                    audience: next,
                  }));
                  if (next !== 'ME' && expenseLinkKeys.has(linkKey)) {
                    setLink(null);
                  }
                  if (
                    next === 'ME' &&
                    price.mode === 'range' &&
                    price.amount.trim() === ''
                  ) {
                    resetField({
                      price: {
                        ...price,
                        mode: 'amount',
                        amount: price.max || price.min,
                      },
                    });
                  }
                }}
              />
              {audience === 'PICK' && (
                <>
                  <MultiPillGroup
                    label='People'
                    options={memberPillOptions}
                    values={pickedIds}
                    onChange={(next) => {
                      hasChosenAudience.current = true;
                      setAudienceValue((current) => ({
                        ...current,
                        memberIds: next,
                      }));
                    }}
                  />
                  {pickedIds.length === 0 && (
                    <p className='text-muted-foreground text-sm'>
                      Pick at least one person to share it.
                    </p>
                  )}
                </>
              )}
              {isPrivate && (
                <p className='text-muted-foreground text-xs'>{privateNote}</p>
              )}
            </div>
          )}
          {!isEditing && (!canShare || startsPrivate) && (
            <p className='text-muted-foreground mb-4 text-sm'>{privateNote}</p>
          )}
          {showLinkPicker && (
            <div className='mb-4 space-y-2'>
              {isLinkPickerOpen ? (
                <>
                  <Label>What&apos;s this expense for?</Label>
                  {planPicker}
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
                <div className='bg-muted/50 space-y-1 rounded-xl p-3'>
                  <p className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
                    Linked to
                  </p>
                  <p className='font-semibold'>{pickedSubject.title}</p>
                  <div className='flex flex-wrap gap-x-4 gap-y-1'>
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      className='min-h-10 gap-1.5 px-0!'
                      onClick={() => setIsLinkPickerOpen(true)}
                    >
                      <ArrowLeftRight
                        className='h-3.5 w-3.5'
                        aria-hidden='true'
                      />
                      Change
                    </Button>
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      className='min-h-10 px-0!'
                      onClick={() => setLink(null)}
                    >
                      Remove link
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  type='button'
                  variant='link'
                  size='sm'
                  className='min-h-10 gap-1.5 px-0!'
                  onClick={() => setIsLinkPickerOpen(true)}
                >
                  <Link2 className='h-3.5 w-3.5' aria-hidden='true' />
                  Choose from your itinerary
                </Button>
              )}
            </div>
          )}
          <Form
            key={formKey}
            id='waypoint-add-expense'
            form={fields}
            initialData={formData}
            columns={1}
            spacing='normal'
            onDataChange={(data) =>
              setFormData((current) => ({
                ...current,
                ...(data as ExpenseFormData),
              }))
            }
            onSubmit={(data) => void handleSubmit(data as ExpenseFormData)}
            submitButton={
              <div className='contents'>
                {!isEditing && (
                  <div className='col-span-full mb-3 space-y-1'>
                    <Button
                      type='button'
                      variant='secondary'
                      className='w-full'
                      disabled={
                        isSubmitting || !isFormComplete || mode === 'range'
                      }
                      onClick={() => void handleSubmit(formData, true)}
                    >
                      Add and mark paid
                    </Button>
                    <p className='text-muted-foreground text-center text-xs'>
                      {mode === 'range' ? (
                        'Pick an exact amount to mark it paid.'
                      ) : isPrivate ? null : (
                        <strong className='font-semibold'>
                          Recorded as paid by you.
                        </strong>
                      )}
                    </p>
                  </div>
                )}
                {!isFormComplete && !isSubmitting && (
                  <p className='text-muted-foreground col-span-full mb-3 text-center text-xs'>
                    {formData.title.trim() === ''
                      ? 'Add a title to continue.'
                      : resolveChoice(formData.category) === null
                        ? 'Pick a category to add it.'
                        : 'Enter an amount to add it.'}
                  </p>
                )}
                {chips.length > 0 && (
                  <div className='col-span-full mb-4'>
                    <AddFieldChips
                      heading='Add to this expense'
                      chips={chips}
                      onAdd={addChip}
                    />
                  </div>
                )}
                {error && (
                  <p
                    key={error}
                    role='alert'
                    ref={(node) => node?.scrollIntoView({ block: 'center' })}
                    className='text-destructive col-span-full mb-3 text-sm'
                  >
                    {error}
                  </p>
                )}
                <ModalFooterActions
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
                    <Button
                      type='button'
                      variant='secondary'
                      onClick={requestClose}
                    >
                      Cancel
                    </Button>
                  }
                  rightActions={
                    <Button
                      type='submit'
                      loading={isSubmitting}
                      disabled={isSubmitting || !isFormComplete}
                    >
                      {isSubmitting
                        ? isEditing
                          ? 'Saving…'
                          : 'Adding…'
                        : isEditing
                          ? 'Save'
                          : 'Add'}
                    </Button>
                  }
                />
              </div>
            }
          />
        </>
      )}
    </FormSheet>
  );
}

function ChoiceField({
  label,
  value,
  onValueChange,
  options,
  newPillLabel,
  newPlaceholder,
  showAll = false,
}: {
  label: string;
  value: ChoiceValue;
  onValueChange: (value: ChoiceValue) => void;
  options: { value: string; text: string; emoji?: string }[];
  newPillLabel: string;
  newPlaceholder: string;
  showAll?: boolean;
}) {
  return (
    <PickOrCreate
      label={label}
      options={options.map((option) => ({
        value: option.value,
        label: option.text,
        emoji: option.emoji,
      }))}
      choice={value.choice}
      newText={value.newLabel}
      newPillLabel={newPillLabel}
      newPlaceholder={newPlaceholder}
      showAll={showAll}
      onChange={(choice, newLabel) => onValueChange({ choice, newLabel })}
    />
  );
}

export default ExpenseFormModal;
