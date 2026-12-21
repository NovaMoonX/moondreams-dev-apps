import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  Button,
  Form,
  FormFactories,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { CalendarDays, Keyboard, Plus, StickyNote, Undo2 } from 'lucide-react';
import type { FormField } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import AppSelect from '@/components/AppSelect';
import AppToggle from '@/components/AppToggle';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import { fromDateInputValue } from '@/utils/dateInputUtils';
import { getDayCount, getDayInputValue } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateShortUTC } from '@/utils/formatUtils';
import { canFocusFieldOnOpen, focusFieldQuietly } from '@/utils/focusUtils';
import {
  CHECKLIST_CATEGORIES,
  CHECKLIST_CATEGORY_LABELS,
} from '@apps/waypoint/constants';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import type {
  ChecklistCategory,
  ChecklistDueRule,
  ChecklistItem,
  ExpenseLink,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import DateInput from '@/components/DateInput';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';
import { toDisplayCase } from '@/utils/optionMatchUtils';
import { describeEventDue } from '@apps/waypoint/utils/checklistDue';
import {
  CHECKLIST_LABEL_LIMIT,
  findSavedLabel,
  LABEL_PICK_PREFIX as LABEL_PREFIX,
} from '@apps/waypoint/utils/checklistLabels';
import {
  PASTE_LINE_LIMIT,
  readPastedList,
  type PastedList,
} from '@apps/waypoint/utils/pasteList';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';

interface ChecklistFormData {
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string;
  /** A calendar day, turned into a day number from the trip's start on save, so it stays relative. */
  dueDate: {
    enabled: boolean;
    date: string;
    kind: 'DAY' | 'EVENT';
    eventId: string;
  };
  note: string;
  assignedToUids: string[];
}

export interface ChecklistPrefill {
  category: ChecklistCategory;
  completeByDayIndex: number | null;
  savedLabel?: string;
}

export interface ChecklistSubmitValues {
  title: string;
  category: ChecklistCategory;
  customCategoryLabel: string | null;
  completeByDayIndex: number | null;
  note: string | null;
  assignedToUids: string[];
  isPrivate: boolean;
  dueRule: ChecklistDueRule | null;
  /** The event a to-do due before it is linked to; `null` unlinks, `undefined` leaves a link as it is. */
  linkedTo?: ExpenseLink | null;
}

/** Adding one after another: the sheet stays open after Add, and a pasted list adds each line. */
export interface AddSeveral {
  existingTitles: string[];
  /** Whether this person may take back a shared to-do they just added; a private one always can be. */
  canUndoShared: boolean;
  onAdd: (values: ChecklistSubmitValues[]) => Promise<string[]>;
  onUndo: (ids: string[], isPrivate: boolean) => Promise<void>;
}

const formatAdded = (titles: string[], where: string) => {
  const what =
    titles.length <= 3
      ? titles.join(', ')
      : `${titles.slice(0, 2).join(', ')} and ${titles.length - 2} more`;
  return `Added ${what} to ${where}`;
};

interface ChecklistItemFormModalProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  memberOptions: { label: string; value: string }[];
  item?: ChecklistItem | null;
  /** The item being edited is one only its owner sees. */
  isItemPrivate?: boolean;
  /** A Commenter can only keep private tasks, so the audience question is skipped. */
  canShare?: boolean;
  /** Hides "Keep it private", for a to-do that has to stay linked to a plan the others see. */
  allowPrivate?: boolean;
  /** Names the plan a new to-do is being linked to. */
  forTitle?: string;
  prefill?: ChecklistPrefill;
  isSubmitting?: boolean;
  onSubmit: (values: ChecklistSubmitValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
  addSeveral?: AddSeveral;
  footerExtra?: ReactNode;
  savedLabels?: string[];
  /** The events a shared to-do can be due before, in trip order; offers "Before an event" when there are any. */
  events?: TimelineEvent[];
}

const { custom, input } = FormFactories;

const getLabelHint = (typed: string, savedLabels: string[] | undefined) => {
  if (savedLabels === undefined) return undefined;
  const match = findSavedLabel(typed, savedLabels);
  if (match !== null)
    return `Goes under ${match}, a label this trip already has.`;
  return savedLabels.length >= CHECKLIST_LABEL_LIMIT
    ? `This trip already has ${CHECKLIST_LABEL_LIMIT} labels, so this one stays on this to-do and won't get its own pill.`
    : undefined;
};

const DAY_MS = 86_400_000;

function getDayIndexFromDate(trip: TripSpace, date: string) {
  const parsed = fromDateInputValue(date);
  return parsed === undefined
    ? null
    : Math.round((parsed - trip.startDate) / DAY_MS);
}

/** How far a due day sits from the trip, in words — it is stored as that distance, so it moves with the trip. */
function describeDueDay(trip: TripSpace, dayIndex: number) {
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const plural = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`;
  if (dayIndex < 0) {
    return `${plural(-dayIndex)} before the trip starts`;
  }
  if (dayIndex >= dayCount) {
    return `${plural(dayIndex - dayCount + 1)} after the trip ends`;
  }
  return `Day ${dayIndex + 1} of the trip`;
}

function isSameFormData(a: ChecklistFormData, b: ChecklistFormData) {
  return (
    a.title.trim() === b.title.trim() &&
    a.category === b.category &&
    a.customCategoryLabel.trim() === b.customCategoryLabel.trim() &&
    a.dueDate.enabled === b.dueDate.enabled &&
    (!a.dueDate.enabled || a.dueDate.date === b.dueDate.date) &&
    a.note.trim() === b.note.trim() &&
    a.assignedToUids.length === b.assignedToUids.length &&
    a.assignedToUids.every((uid) => b.assignedToUids.includes(uid))
  );
}

function getInitialFormData(
  trip: TripSpace,
  item?: ChecklistItem | null,
  prefill?: ChecklistPrefill,
  events?: TimelineEvent[],
): ChecklistFormData {
  const dueDayIndex = item
    ? item.completeByDayIndex
    : (prefill?.completeByDayIndex ?? null);
  const dueEventId =
    item?.dueRule === 'BEFORE_EVENT' &&
    (item.eventRemovedAt ?? null) === null &&
    item.linkedTo?.kind === 'EVENT'
      ? item.linkedTo.id
      : null;
  const eventId =
    dueEventId !== null && events?.some((event) => event.id === dueEventId)
      ? dueEventId
      : '';
  const kind =
    eventId !== '' || (events !== undefined && item?.dueRule === 'BEFORE_EVENT')
      ? 'EVENT'
      : 'DAY';
  return {
    title: item?.title ?? '',
    category: item?.category ?? prefill?.category ?? 'DOCUMENTS',
    customCategoryLabel: item?.customCategoryLabel ?? '',
    dueDate:
      dueDayIndex === null
        ? {
            enabled: false,
            date: getDayInputValue(trip.startDate, 0),
            kind,
            eventId,
          }
        : {
            enabled: true,
            date: getDayInputValue(trip.startDate, dueDayIndex),
            kind,
            eventId,
          },
    note: item?.note ?? '',
    assignedToUids: item?.assignedToUids ?? [],
  };
}

export default function ChecklistItemFormModal({
  isOpen,
  trip,
  currentUserId,
  memberOptions,
  item = null,
  isItemPrivate = false,
  canShare = true,
  allowPrivate = true,
  forTitle,
  prefill,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
  addSeveral,
  footerExtra,
  savedLabels,
  events,
}: ChecklistItemFormModalProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const { confirm } = useActionModal();
  const initialData = useMemo(
    () => getInitialFormData(trip, item, prefill, events),
    [trip, item, prefill, events],
  );
  const [openedData] = useState(initialData);
  const [formData, setFormData] = useState<ChecklistFormData>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [showNoteField, setShowNoteField] = useState(Boolean(item?.note));
  const [audience, setAudience] = useState<'everyone' | 'pick' | 'me'>(() => {
    const assigned = item?.assignedToUids ?? [];
    if (isItemPrivate || !canShare) return 'me';
    if (assigned.length === 1 && assigned[0] === currentUserId) return 'me';
    return assigned.length > 0 ? 'pick' : 'everyone';
  });
  const [keepPrivate, setKeepPrivate] = useState(false);
  const [labelPick, setLabelPick] = useState<string | null>(() =>
    findSavedLabel(
      item
        ? item.category === 'OTHER'
          ? item.customCategoryLabel
          : null
        : (prefill?.savedLabel ?? null),
      savedLabels ?? [],
    ),
  );
  const [pastedList, setPasted] = useState<PastedList | null>(null);
  const pasted = pastedList?.lines ?? null;
  const leftOutCount = pastedList?.leftOutCount ?? 0;
  const [added, setAdded] = useState<
    { titles: string[]; ids: string[]; isPrivate: boolean; where: string }[]
  >([]);
  const [isAdding, setIsAdding] = useState(false);
  const newPasted = pasted?.filter((line) => !line.isDuplicate) ?? [];
  const titleRef = useRef<HTMLInputElement>(null);
  const isAddingSeveral = addSeveral !== undefined;
  useEffect(() => {
    if (!isOpen || !isAddingSeveral) {
      return undefined;
    }
    if (!canFocusFieldOnOpen()) {
      return undefined;
    }
    // The sheet takes focus as it opens, so the title asks for it once the sheet has settled.
    const timer = window.setTimeout(
      () => focusFieldQuietly(titleRef.current),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [isOpen, isAddingSeveral]);
  // The field remounts after an add, an undo or leaving a pasted list, so focus returns once it is back.
  const shouldFocusTitle = useRef(false);
  const [openedAudience] = useState(audience);
  const requestClose = useDiscardGuard({
    // Adding several keeps its pickers between adds, so only a typed title or an unadded list is unsaved.
    isDirty: isAddingSeveral
      ? formData.title.trim() !== '' || pasted !== null
      : !isSameFormData(formData, openedData) ||
        audience !== openedAudience ||
        keepPrivate ||
        pasted !== null,
    onClose,
    isBusy: isSubmitting,
  });
  const isAudienceAsked = canShare && !isItemPrivate;
  const isPrivate =
    isItemPrivate || !canShare || (!item && audience === 'me' && keepPrivate);
  // The form reads its data once, so a change made from outside it remounts it.
  const [formKey, setFormKey] = useState(0);
  const resetField = (patch: Partial<ChecklistFormData>) => {
    setFormData((current) => ({ ...current, ...patch }));
    setFormKey((key) => key + 1);
  };

  const eventChoices = useMemo(
    () =>
      (events ?? []).flatMap((event) => {
        const described = describeEventDue(trip, event);
        return described === null
          ? []
          : [
              {
                event,
                dayIndex: described.dayIndex,
                text: `${event.title} · ${described.when}`,
              },
            ];
      }),
    [events, trip],
  );
  const canPickEvent = eventChoices.length > 0 && !isPrivate;
  const isDueBeforeEvent =
    canPickEvent &&
    formData.dueDate.enabled &&
    formData.dueDate.kind === 'EVENT';

  const isFormComplete =
    (pasted === null ? formData.title.trim() !== '' : newPasted.length > 0) &&
    (formData.category !== 'OTHER' ||
      labelPick !== null ||
      formData.customCategoryLabel.trim() !== '') &&
    (!formData.dueDate.enabled ||
      (isDueBeforeEvent
        ? formData.dueDate.eventId !== ''
        : getDayIndexFromDate(trip, formData.dueDate.date) !== null));

  const handleUndo = useCallback(async () => {
    const last = added.at(-1);
    if (!addSeveral || last === undefined) {
      return;
    }
    setIsAdding(true);
    try {
      await addSeveral.onUndo(last.ids, last.isPrivate);
      setAdded((current) => current.slice(0, -1));
      setError(null);
      shouldFocusTitle.current = true;
    } catch (undoError) {
      setError(getErrorMessage(undoError, 'Unable to take that back.'));
    } finally {
      setIsAdding(false);
    }
  }, [addSeveral, added]);

  const fields = useMemo(() => {
    const lastAdded = added.at(-1);
    const nextFields: FormField[] = [
      addSeveral
        ? custom({
            name: 'title',
            label: pasted === null ? 'To-do' : '',
            renderComponent: (props) =>
              pasted === null ? (
                <div className='space-y-2'>
                  <Input
                    variant='outline'
                    ref={titleRef}
                    aria-label='To-do'
                    placeholder='What needs doing?'
                    value={props.value as string}
                    onChange={(event) =>
                      props.onValueChange(event.target.value)
                    }
                    onPaste={(event) => {
                      const list = readPastedList(
                        event.clipboardData.getData('text'),
                        addSeveral.existingTitles,
                      );
                      if (list !== null) {
                        event.preventDefault();
                        setPasted(list);
                      }
                    }}
                  />
                  <p className='text-muted-foreground flex h-8 items-center gap-2 text-sm'>
                    <span className='min-w-0 flex-1 truncate'>
                      {lastAdded === undefined
                        ? 'Paste a list to add several at once'
                        : formatAdded(lastAdded.titles, lastAdded.where)}
                    </span>
                    {lastAdded !== undefined &&
                      (lastAdded.isPrivate || addSeveral.canUndoShared) && (
                        <Button
                          type='button'
                          variant='tertiary'
                          size='sm'
                          className='relative h-8 shrink-0 gap-1.5 px-2 before:absolute before:inset-x-0 before:-inset-y-1'
                          disabled={isAdding}
                          onClick={() => void handleUndo()}
                        >
                          <Undo2 className='size-4' aria-hidden='true' />
                          Undo
                        </Button>
                      )}
                  </p>
                </div>
              ) : (
                <div className='space-y-2'>
                  <Label>From what you pasted</Label>
                  <ul className='divide-border border-border divide-y rounded-xl border'>
                    {pasted.map((line, index) => (
                      <li
                        key={`${index}-${line.title}`}
                        className='flex items-baseline justify-between gap-3 px-3 py-2 text-sm'
                      >
                        <span
                          className={
                            line.isDuplicate
                              ? 'text-muted-foreground min-w-0'
                              : 'min-w-0'
                          }
                        >
                          {line.title}
                        </span>
                        {line.isDuplicate && (
                          <span className='text-muted-foreground shrink-0 text-xs'>
                            Already on your list
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {leftOutCount > 0 && (
                    <p className='text-muted-foreground text-sm'>
                      The first {PASTE_LINE_LIMIT} lines are here; paste the
                      other {leftOutCount} after adding these.
                    </p>
                  )}
                  <Button
                    type='button'
                    variant='tertiary'
                    size='sm'
                    className='relative -ml-2 h-8 gap-1.5 px-2 before:absolute before:inset-x-0 before:-inset-y-1'
                    onClick={() => {
                      shouldFocusTitle.current = true;
                      setPasted(null);
                    }}
                  >
                    <Keyboard className='size-4' aria-hidden='true' />
                    Type one instead
                  </Button>
                </div>
              ),
          })
        : input({
            name: 'title',
            label: 'To-do',
            placeholder: 'Confirm passport expiration dates',
            variant: 'outline',
          }),
      custom({
        name: 'category',
        label: 'Category',
        renderComponent: (props) => (
          <PillGroup<string>
            label='Category'
            options={
              savedLabels === undefined
                ? CHECKLIST_CATEGORIES.map((category) => ({
                    value: category,
                    label: CHECKLIST_CATEGORY_LABELS[category],
                    ...getPillMark(toMark('checklist', category), hasEmoji),
                  }))
                : [
                    ...CHECKLIST_CATEGORIES.filter(
                      (category) => category !== 'OTHER',
                    ).map((category) => ({
                      value: category,
                      label: CHECKLIST_CATEGORY_LABELS[category],
                      ...getPillMark(toMark('checklist', category), hasEmoji),
                    })),
                    ...savedLabels.map((label) => ({
                      value: `${LABEL_PREFIX}${label}`,
                      label,
                      ...getPillMark(toMark('checklist', 'OTHER'), hasEmoji),
                    })),
                    {
                      value: 'OTHER',
                      label: 'New label',
                      icon: (
                        <Plus className='h-4 w-4 shrink-0' aria-hidden='true' />
                      ),
                    },
                  ]
            }
            value={
              labelPick === null
                ? (props.value as string)
                : `${LABEL_PREFIX}${labelPick}`
            }
            onChange={(value) => {
              const picked = value.startsWith(LABEL_PREFIX)
                ? value.slice(LABEL_PREFIX.length)
                : null;
              setLabelPick(picked);
              props.onValueChange(picked === null ? value : 'OTHER');
            }}
          />
        ),
      }),
    ];

    if (formData.category === 'OTHER' && labelPick === null) {
      nextFields.push(
        input({
          name: 'customCategoryLabel',
          label:
            savedLabels === undefined
              ? 'Custom category label'
              : 'Name the label',
          placeholder: 'Health & safety',
          variant: 'outline',
          description: getLabelHint(formData.customCategoryLabel, savedLabels),
        }),
      );
    }

    nextFields.push(
      custom({
        name: 'assignedToUids',
        label: '',
        renderComponent: (props) => (
          <div className='space-y-2'>
            {isAudienceAsked ? (
              <>
                <Label>Who&apos;s on it?</Label>
                <PillGroup
                  label="Who's on it"
                  options={[
                    {
                      value: 'everyone',
                      label: 'Everyone',
                      ...getPillMark(
                        toMark('misc', 'AUDIENCE_EVERYONE'),
                        hasEmoji,
                      ),
                    },
                    {
                      value: 'pick',
                      label: 'Pick people',
                      ...getPillMark(toMark('misc', 'AUDIENCE_PICK'), hasEmoji),
                    },
                    {
                      value: 'me',
                      label: 'Just me',
                      ...getPillMark(toMark('misc', 'AUDIENCE_ME'), hasEmoji),
                    },
                  ]}
                  value={audience}
                  onChange={(value) => {
                    setAudience(value as typeof audience);
                    if (value !== 'pick') {
                      props.onValueChange([]);
                    }
                  }}
                />
              </>
            ) : null}
            {isAudienceAsked && allowPrivate && audience === 'me' && !item && (
              <label className='flex items-start gap-3 text-sm'>
                <AppToggle
                  size='sm'
                  checked={keepPrivate}
                  onCheckedChange={(checked) => {
                    setKeepPrivate(checked);
                    if (checked) {
                      setFormData((current) => ({
                        ...current,
                        dueDate: {
                          ...current.dueDate,
                          kind: 'DAY',
                          eventId: '',
                        },
                      }));
                      setFormKey((key) => key + 1);
                    }
                  }}
                />
                <span>
                  <span className='font-medium'>Keep it private</span>
                  <span className='text-muted-foreground block'>
                    {keepPrivate
                      ? "Only you see it, and it stays off Overview. It can't be shared later."
                      : 'Everyone can follow along, with you as the person on it.'}
                  </span>
                </span>
              </label>
            )}
            {!isAudienceAsked && (
              <p className='text-muted-foreground text-sm'>
                <span className='text-foreground font-medium'>
                  Only you see this to-do,
                </span>{' '}
                in your own checklist. It doesn&apos;t show on Overview.
                {canShare && item
                  ? ' To share it, add it again for everyone.'
                  : ''}
              </p>
            )}
            {audience === 'pick' && (
              <MultiPillGroup
                label='People'
                options={memberOptions}
                values={props.value as string[]}
                onChange={(next) => props.onValueChange(next)}
              />
            )}
          </div>
        ),
      }),
    );

    if (formData.dueDate.enabled) {
      nextFields.push(
        custom({
          name: 'dueDate',
          label: '',
          renderComponent: (props) => {
            const due = props.value as ChecklistFormData['dueDate'];
            const dayIndex = getDayIndexFromDate(trip, due.date);
            return (
              <RemovableField
                label='Complete by'
                removeLabel='Remove date'
                onRemove={() =>
                  resetField({ dueDate: { ...due, enabled: false } })
                }
              >
                {canPickEvent && (
                  <div className='mb-2'>
                    <PillGroup<string>
                      label='Due'
                      options={[
                        { value: 'DAY', label: 'A day' },
                        { value: 'EVENT', label: 'Before an event' },
                      ]}
                      value={due.kind}
                      onChange={(value) =>
                        props.onValueChange({
                          ...due,
                          kind: value as typeof due.kind,
                        })
                      }
                    />
                  </div>
                )}
                {canPickEvent && due.kind === 'EVENT' ? (
                  <AppSelect
                    searchable
                    searchPlaceholder='Search events'
                    placeholder='Pick an event'
                    options={eventChoices.map(({ event, text }) => ({
                      text,
                      value: event.id,
                    }))}
                    value={due.eventId}
                    onChange={(value) => {
                      const choice = eventChoices.find(
                        ({ event }) => event.id === value,
                      );
                      props.onValueChange({
                        ...due,
                        eventId: value,
                        date: choice
                          ? getDayInputValue(trip.startDate, choice.dayIndex)
                          : due.date,
                      });
                    }}
                  />
                ) : (
                  <DateInput
                    variant='outline'
                    aria-label='Due date'
                    value={due.date}
                    onChange={(event) =>
                      props.onValueChange({
                        ...due,
                        enabled: true,
                        date: event.target.value,
                      })
                    }
                  />
                )}
                {canPickEvent && due.kind === 'EVENT' && (
                  <p className='text-muted-foreground mt-1 text-xs'>
                    {due.eventId === '' &&
                    item?.dueRule === 'BEFORE_EVENT' &&
                    dayIndex !== null
                      ? `Its event was removed. Pick another, or choose A day to keep ${formatDateShortUTC(trip.startDate + dayIndex * DAY_MS)}.`
                      : 'Due when you need to be there, or when it starts. It moves if the event does.'}
                  </p>
                )}
                {(!canPickEvent || due.kind === 'DAY') && dayIndex !== null && (
                  <p className='text-muted-foreground mt-1 text-xs'>
                    {describeDueDay(trip, dayIndex)}. It stays that far from the
                    trip if the trip&apos;s dates move.
                  </p>
                )}
              </RemovableField>
            );
          },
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
                placeholder='Anything worth remembering about this to-do'
              />
            </RemovableField>
          ),
        }),
      );
    }

    return nextFields;
  }, [
    trip,
    formData.category,
    formData.dueDate.enabled,
    canPickEvent,
    eventChoices,
    audience,
    keepPrivate,
    isAudienceAsked,
    allowPrivate,
    canShare,
    item,
    memberOptions,
    showNoteField,
    hasEmoji,
    addSeveral,
    pasted,
    leftOutCount,
    added,
    isAdding,
    handleUndo,
    labelPick,
    savedLabels,
    formData.customCategoryLabel,
  ]);

  const getAssignedUids = (data: ChecklistFormData) => {
    if (isPrivate) return [];
    if (audience === 'me') return [currentUserId];
    return audience === 'pick' ? data.assignedToUids : [];
  };

  const handleSubmit = async (data: ChecklistFormData) => {
    const title = data.title.trim();
    const typedLabel = data.customCategoryLabel.trim();
    const customCategoryLabel =
      data.category === 'OTHER'
        ? (labelPick ??
          findSavedLabel(typedLabel, savedLabels ?? []) ??
          (savedLabels === undefined || /\p{Lu}/u.test(typedLabel)
            ? typedLabel
            : toDisplayCase(typedLabel)))
        : null;

    if (
      (!title && pasted === null) ||
      (data.category === 'OTHER' && !customCategoryLabel)
    ) {
      setError('Name the to-do, and the label when it has a new one.');
      return;
    }

    const dueEvent = isDueBeforeEvent
      ? eventChoices.find(({ event }) => event.id === data.dueDate.eventId)
      : undefined;
    const completeByDayIndex = !data.dueDate.enabled
      ? null
      : dueEvent
        ? dueEvent.dayIndex
        : getDayIndexFromDate(trip, data.dueDate.date);
    if (data.dueDate.enabled && completeByDayIndex === null) {
      setError('Pick a valid due date, or choose No date.');
      return;
    }

    setError(null);
    const values: ChecklistSubmitValues = {
      title,
      category: data.category,
      customCategoryLabel,
      completeByDayIndex,
      note: data.note.trim() || null,
      assignedToUids: getAssignedUids(data),
      isPrivate,
      dueRule:
        completeByDayIndex === null
          ? null
          : dueEvent ||
              (events === undefined &&
                item?.dueRule === 'BEFORE_EVENT' &&
                completeByDayIndex === item.completeByDayIndex)
            ? 'BEFORE_EVENT'
            : 'DAY',
      linkedTo: dueEvent
        ? { kind: 'EVENT', id: dueEvent.event.id }
        : events !== undefined && item?.dueRule === 'BEFORE_EVENT'
          ? null
          : undefined,
    };
    try {
      if (addSeveral) {
        const titles =
          pasted === null ? [title] : newPasted.map((line) => line.title);
        setIsAdding(true);
        const ids = await addSeveral.onAdd(
          titles.map((each) => ({ ...values, title: each })),
        );
        setAdded((current) => [
          ...current,
          {
            titles,
            ids,
            isPrivate,
            where:
              customCategoryLabel ?? CHECKLIST_CATEGORY_LABELS[data.category],
          },
        ]);
        setPasted(null);
        if (
          customCategoryLabel !== null &&
          !isPrivate &&
          savedLabels !== undefined &&
          (savedLabels.includes(customCategoryLabel) ||
            savedLabels.length < CHECKLIST_LABEL_LIMIT)
        ) {
          setLabelPick(customCategoryLabel);
        }
        shouldFocusTitle.current = true;
        resetField({ title: '' });
        return;
      }
      await onSubmit(values);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to save checklist item.',
      );
    } finally {
      setIsAdding(false);
    }
  };

  useEffect(() => {
    if (shouldFocusTitle.current) {
      shouldFocusTitle.current = false;
      focusFieldQuietly(titleRef.current);
    }
  }, [formKey, added.length, pasted]);

  const isBusy = isSubmitting || isAdding;
  const getSubmitLabel = () => {
    if (isSubmitting) return 'Saving…';
    if (pasted !== null)
      return `Add ${newPasted.length} ${newPasted.length === 1 ? 'to-do' : 'to-dos'}`;
    return item ? 'Save' : 'Add';
  };
  const isDoneStep =
    addSeveral !== undefined && pasted === null && formData.title.trim() === '';

  const handleDelete = async () => {
    if (!onDelete) {
      return;
    }

    const confirmed = await confirm({
      title: 'Delete checklist item',
      message: `Delete "${item?.title}"? This action cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    await onDelete();
  };

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={addSeveral ? 'Add to-dos' : 'To-do'}
    >
      {forTitle && (
        <p className='text-muted-foreground mb-3 text-sm'>
          For <span className='text-foreground font-medium'>{forTitle}</span>
        </p>
      )}
      <Form
        key={formKey}
        id='waypoint-checklist-item'
        form={fields}
        initialData={formData}
        columns={1}
        onDataChange={(data) =>
          setFormData((current) => ({
            ...current,
            ...(data as ChecklistFormData),
          }))
        }
        onSubmit={(data) => {
          void handleSubmit(data as ChecklistFormData);
        }}
        submitButton={
          <div className='contents'>
            {(!formData.dueDate.enabled || !showNoteField) && (
              <div className='col-span-full mb-4'>
                <AddFieldChips
                  heading='Add to this to-do'
                  chips={[
                    ...(formData.dueDate.enabled
                      ? []
                      : [
                          {
                            key: 'due',
                            label: 'Complete by',
                            icon: <CalendarDays className='h-4 w-4' />,
                          },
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
                  ]}
                  onAdd={(key) =>
                    key === 'due'
                      ? resetField({
                          dueDate: { ...formData.dueDate, enabled: true },
                        })
                      : setShowNoteField(true)
                  }
                />
              </div>
            )}
            <ModalFooterActions
              top={footerExtra}
              note={
                isDueBeforeEvent && formData.dueDate.eventId === ''
                  ? 'Pick an event to save'
                  : undefined
              }
              leftActions={
                item &&
                onDelete && (
                  <DeleteIconButton
                    onClick={() => void handleDelete()}
                    disabled={isSubmitting}
                  />
                )
              }
              cancelAction={
                addSeveral ? undefined : (
                  <Button
                    type='button'
                    variant='secondary'
                    onClick={requestClose}
                  >
                    Cancel
                  </Button>
                )
              }
              rightActions={
                isDoneStep ? (
                  <Button type='button' onClick={onClose}>
                    Done
                  </Button>
                ) : (
                  <Button
                    type='submit'
                    loading={isBusy}
                    disabled={isBusy || !isFormComplete}
                  >
                    {getSubmitLabel()}
                  </Button>
                )
              }
            />
          </div>
        }
      />
      {error && <p className='text-destructive mt-3 text-sm'>{error}</p>}
    </FormSheet>
  );
}
