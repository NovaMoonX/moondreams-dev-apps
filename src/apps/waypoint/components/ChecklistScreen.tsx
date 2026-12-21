import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Lock, Pencil, Plus } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import LazyMount from '@/components/LazyMount';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import SearchInput from '@/components/SearchInput';
import { useNow } from '@/hooks/useNow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { generateUuid } from '@/utils';
import ChecklistItemFormModal, {
  type ChecklistSubmitValues,
} from '@apps/waypoint/components/ChecklistItemFormModal';
import ChecklistLabelSheet from '@apps/waypoint/components/ChecklistLabelSheet';
import RemindButton from '@apps/waypoint/components/RemindButton';
import {
  CHECKLIST_CATEGORIES,
  CHECKLIST_CATEGORY_LABELS,
  LIST_SEARCH_THRESHOLD,
} from '@apps/waypoint/constants';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';
import {
  createChecklistItems,
  saveChecklistLabel,
  deleteChecklistItem,
  deleteChecklistItems,
  toggleChecklistItem,
  updateChecklistItem,
} from '@apps/waypoint/store/actions/checklistActions';
import {
  selectPersonalChecklistItems,
  selectSortedTimelineEvents,
  selectTimelineEvents,
} from '@apps/waypoint/store/selectors';
import { WAITING_WINDOW_DAYS } from '@apps/waypoint/store/waitingOnSelectors';
import type {
  ChecklistItem,
  ChecklistPick,
  TripSpace,
} from '@apps/waypoint/types';
import {
  createDueComparator,
  getDueInfo,
  getEventDueLine,
  getShortName,
  getWhoLabel,
  isMineItem,
} from '@apps/waypoint/utils/checklistDue';
import {
  getItemSavedLabel,
  getLabelToSave,
  LABEL_PICK_PREFIX,
} from '@apps/waypoint/utils/checklistLabels';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import {
  canEditExistingItem,
  hasTripRole,
} from '@apps/waypoint/utils/roleGuards';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';

interface ChecklistScreenProps {
  trip: TripSpace;
  currentUserId: string;
  pick: ChecklistPick;
  onPickChange: (pick: ChecklistPick) => void;
  initialItemId?: string | null;
}

const ROWS_PER_CHUNK = 20;
const ROW_HEIGHT = 64;
/** How long a ticked row stays where it was, so a mis-tap can be unticked before it folds away. */
const TICK_HOLD_MS = 1500;

const toChunks = (items: ChecklistItem[]) =>
  Array.from({ length: Math.ceil(items.length / ROWS_PER_CHUNK) }, (_, index) =>
    items.slice(index * ROWS_PER_CHUNK, (index + 1) * ROWS_PER_CHUNK),
  );

const getCategoryLabel = (item: ChecklistItem) =>
  item.category === 'OTHER' && item.customCategoryLabel
    ? item.customCategoryLabel
    : CHECKLIST_CATEGORY_LABELS[item.category];

export default function ChecklistScreen({
  trip,
  currentUserId,
  pick,
  onPickChange,
  initialItemId = null,
}: ChecklistScreenProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const dispatch = useAppDispatch();
  const { addToast, removeToast } = useToast();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(initialItemId);
  const [labelSheetFor, setLabelSheetFor] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDoneOpen, setIsDoneOpen] = useState(false);
  const [heldIds, setHeldIds] = useState<ReadonlySet<string>>(new Set());
  const holdTimers = useRef(new Map<string, number>());
  const tickToasts = useRef(new Map<string, string>());
  useEffect(() => {
    const timers = holdTimers.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const sharedItems = useAppSelector((state) =>
    state.waypoint.checklist.tripId === trip.id
      ? state.waypoint.checklist.items
      : null,
  );
  const allPersonalItems = useAppSelector(selectPersonalChecklistItems);
  const events = useAppSelector(selectTimelineEvents);
  const sortedEvents = useAppSelector(selectSortedTimelineEvents);
  const eventsById = useMemo(
    () => new Map(events.map((event) => [event.id, event])),
    [events],
  );
  const dueEvents = useMemo(
    () => sortedEvents.filter((event) => !event.isArchived),
    [sortedEvents],
  );
  const privateIds = useMemo(
    () =>
      new Set(
        allPersonalItems
          .filter((item) => item.tripId === trip.id)
          .map((item) => item.id),
      ),
    [allPersonalItems, trip.id],
  );
  const items = useMemo(
    () =>
      [
        ...(sharedItems ?? []),
        ...allPersonalItems.filter((item) => item.tripId === trip.id),
      ].sort(createDueComparator(trip, eventsById, now)),
    [sharedItems, allPersonalItems, trip, eventsById, now],
  );
  const eventTitles = useMemo(
    () => new Map(events.map((event) => [event.id, event.title])),
    [events],
  );
  const memberIds = Object.keys(trip.members);
  const members = useUserInfo(memberIds)?.map ?? {};
  const getName = (uid: string) => getShortName(members[uid]?.displayName);

  const isPrivate = (item: ChecklistItem) => privateIds.has(item.id);
  const canShare = hasTripRole(trip, currentUserId, ['ADMIN', 'EDITOR']);
  const canEditExisting = canEditExistingItem(trip, currentUserId);
  const mayModify = (item: ChecklistItem) => isPrivate(item) || canEditExisting;
  const mayToggle = (item: ChecklistItem) =>
    mayModify(item) || item.assignedToUids.includes(currentUserId);
  const isMine = (item: ChecklistItem) =>
    isMineItem(item, currentUserId, isPrivate(item));

  const showSearch = items.length >= LIST_SEARCH_THRESHOLD;
  const needle = showSearch ? query.trim().toLowerCase() : '';
  const searched = items.filter(
    (item) =>
      needle === '' ||
      [item.title, item.note ?? '', getCategoryLabel(item)].some((text) =>
        text.toLowerCase().includes(needle),
      ),
  );
  const countOpen = (list: ChecklistItem[]) =>
    list.filter((item) => !item.isCompleted).length;
  const savedLabels = trip.checklistLabels;
  const labelOf = (item: ChecklistItem) => getItemSavedLabel(item, savedLabels);
  const presentCategories = CHECKLIST_CATEGORIES.filter((category) =>
    items.some(
      (item) =>
        item.category === category &&
        (category !== 'OTHER' || labelOf(item) === null),
    ),
  );
  const hasMine = items.some(isMine) && !items.every(isMine);
  const pickedLabel = pick.startsWith(LABEL_PICK_PREFIX)
    ? (savedLabels.find((label) => `${LABEL_PICK_PREFIX}${label}` === pick) ??
      null)
    : null;
  const isPickShown = () => {
    if (pick === 'ALL') return true;
    if (pick === 'MINE') return hasMine;
    if (pick.startsWith(LABEL_PICK_PREFIX)) return pickedLabel !== null;
    return presentCategories.some((category) => category === pick);
  };
  const effectivePick: ChecklistPick = isPickShown() ? pick : 'ALL';
  const pickedCategory =
    CHECKLIST_CATEGORIES.find((category) => category === effectivePick) ?? null;
  const addPrefill = useMemo(() => {
    if (pickedLabel !== null) {
      return {
        category: 'OTHER' as const,
        completeByDayIndex: null,
        savedLabel: pickedLabel,
      };
    }
    return pickedCategory === null
      ? undefined
      : { category: pickedCategory, completeByDayIndex: null };
  }, [pickedCategory, pickedLabel]);
  const matchesPick = (item: ChecklistItem) => {
    if (effectivePick === 'ALL') return true;
    if (effectivePick === 'MINE') return isMine(item);
    if (pickedLabel !== null) return labelOf(item) === pickedLabel;
    return (
      item.category === effectivePick &&
      (effectivePick !== 'OTHER' || labelOf(item) === null)
    );
  };
  const pickOptions: PillOption<ChecklistPick>[] = [
    ...(hasMine
      ? [
          {
            value: 'MINE' as const,
            label: 'Mine',
            detail: String(countOpen(searched.filter(isMine))),
          },
        ]
      : []),
    { value: 'ALL', label: 'All', detail: String(countOpen(searched)) },
    ...presentCategories
      .filter((category) => category !== 'OTHER')
      .map((category) => ({
        value: category,
        label: CHECKLIST_CATEGORY_LABELS[category],
        ...getPillMark(toMark('checklist', category), hasEmoji),
        detail: String(
          countOpen(searched.filter((item) => item.category === category)),
        ),
      })),
    ...savedLabels.map((label) => ({
      value: `${LABEL_PICK_PREFIX}${label}` as const,
      label,
      ...getPillMark(toMark('checklist', 'OTHER'), hasEmoji),
      detail: String(
        countOpen(searched.filter((item) => labelOf(item) === label)),
      ),
    })),
    ...(presentCategories.includes('OTHER')
      ? [
          {
            value: 'OTHER' as const,
            label: CHECKLIST_CATEGORY_LABELS.OTHER,
            ...getPillMark(toMark('checklist', 'OTHER'), hasEmoji),
            detail: String(
              countOpen(
                searched.filter(
                  (item) => item.category === 'OTHER' && labelOf(item) === null,
                ),
              ),
            ),
          },
        ]
      : []),
  ];
  const shown = searched.filter(matchesPick);
  const openItems = shown.filter(
    (item) => !item.isCompleted || heldIds.has(item.id),
  );
  const doneItems = shown
    .filter((item) => item.isCompleted && !heldIds.has(item.id))
    .sort((a, b) => (b.markedCompletedAt ?? 0) - (a.markedCompletedAt ?? 0));
  const doneCount = items.filter((item) => item.isCompleted).length;

  const setDone = (item: ChecklistItem, isCompleted: boolean) =>
    dispatch(
      toggleChecklistItem({
        tripId: trip.id,
        itemId: item.id,
        uid: currentUserId,
        isCompleted,
        isPrivate: isPrivate(item),
      }),
    ).unwrap();

  const release = (itemId: string) => {
    window.clearTimeout(holdTimers.current.get(itemId));
    holdTimers.current.delete(itemId);
    setHeldIds(
      (current) => new Set([...current].filter((id) => id !== itemId)),
    );
  };

  const clearTickToasts = (itemId: string | null) =>
    [...tickToasts.current]
      .filter(([id]) => itemId === null || id === itemId)
      .forEach(([id, toastId]) => {
        removeToast(toastId);
        tickToasts.current.delete(id);
      });

  const handleTick = (item: ChecklistItem, isCompleted: boolean) => {
    release(item.id);
    clearTickToasts(item.id);
    if (isCompleted) {
      setHeldIds((current) => new Set(current).add(item.id));
      holdTimers.current.set(
        item.id,
        window.setTimeout(() => release(item.id), TICK_HOLD_MS),
      );
    }
    void setDone(item, isCompleted)
      .then(() => {
        if (!isCompleted) {
          return;
        }
        const toastId = generateUuid();
        tickToasts.current.set(item.id, toastId);
        addToast({
          id: toastId,
          title: `Ticked ${item.title}`,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () => {
              tickToasts.current.delete(item.id);
              void setDone(item, false).catch((error) =>
                addToast({
                  title: 'Unable to undo that',
                  description: getErrorMessage(error, 'Please try again.'),
                  type: 'error',
                }),
              );
            },
          },
        });
      })
      .catch((error) => {
        release(item.id);
        addToast({
          title: 'Unable to update this to-do',
          description: getErrorMessage(error, 'Please try again.'),
          type: 'error',
        });
      });
  };

  const editingItem = items.find((item) => item.id === editingId) ?? null;
  const sheetItem =
    editingItem !== null && mayModify(editingItem) ? editingItem : null;

  const handleSave = async (values: ChecklistSubmitValues) => {
    if (sheetItem === null) {
      return;
    }
    setIsSubmitting(true);
    try {
      await dispatch(
        updateChecklistItem({
          trip,
          uid: currentUserId,
          itemId: sheetItem.id,
          ...values,
          isPrivate: isPrivate(sheetItem),
        }),
      ).unwrap();
      const labelToSave = getLabelToSave(
        { ...values, isPrivate: isPrivate(sheetItem) },
        savedLabels,
      );
      if (labelToSave !== null) {
        await dispatch(
          saveChecklistLabel({ tripId: trip.id, label: labelToSave }),
        ).unwrap();
      }
      setEditingId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (sheetItem === null) {
      return;
    }
    setIsSubmitting(true);
    try {
      await dispatch(
        deleteChecklistItem({
          trip,
          uid: currentUserId,
          itemId: sheetItem.id,
          isPrivate: isPrivate(sheetItem),
        }),
      ).unwrap();
      setEditingId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const remindUid =
    sheetItem !== null &&
    !isPrivate(sheetItem) &&
    sheetItem.createdBy === currentUserId &&
    !sheetItem.isCompleted &&
    sheetItem.assignedToUids.length === 1 &&
    sheetItem.assignedToUids[0] !== currentUserId &&
    trip.members[sheetItem.assignedToUids[0]] !== undefined &&
    sheetItem.completeByDayIndex !== null &&
    sheetItem.completeByDayIndex - toTripDayTime(trip, now).dayIndex <=
      WAITING_WINDOW_DAYS
      ? sheetItem.assignedToUids[0]
      : null;

  const getMeta = (item: ChecklistItem) => {
    const due = getDueInfo(trip.startDate, item.completeByDayIndex, now);
    const linkedTitle =
      item.linkedTo?.kind === 'EVENT'
        ? (eventTitles.get(item.linkedTo.id) ?? null)
        : null;
    const eventLine = getEventDueLine(item, eventsById, trip, now);
    const when =
      eventLine?.label ??
      due?.label ??
      (linkedTitle === null ? null : `For ${linkedTitle}`);
    const isUrgent =
      !item.isCompleted &&
      (eventLine
        ? eventLine.isUrgent
        : due !== null &&
          (due.isOverdue || due.when === 'today' || due.when === 'tomorrow'));
    const isWhoShown =
      isPrivate(item) || effectivePick !== 'MINE' || when === null;
    return (
      <>
        {isPrivate(item) && (
          <span className='inline-flex items-center gap-1'>
            <Lock className='size-3.5' aria-hidden='true' />
            Only you
          </span>
        )}
        {!isPrivate(item) &&
          isWhoShown &&
          getWhoLabel(item, currentUserId, false, getName)}
        {when !== null && (
          <>
            {isWhoShown && ' · '}
            <span
              className={join(isUrgent && 'dark:text-warning text-amber-800')}
            >
              {when}
            </span>
          </>
        )}
      </>
    );
  };

  const renderRow = (item: ChecklistItem) => {
    const isStruck = item.isCompleted;
    const words = (
      <span className='min-w-0 flex-1 text-left'>
        <span
          className={join(
            'line-clamp-2 break-words',
            isStruck ? 'text-muted-foreground line-through' : 'font-medium',
          )}
        >
          {item.title}
        </span>
        <span className='text-muted-foreground line-clamp-2 text-sm font-normal break-words'>
          {getMeta(item)}
        </span>
      </span>
    );
    return (
      <li key={item.id} className='flex min-h-16 items-center gap-1'>
        <span className='-ml-2.5 flex size-10 shrink-0 items-center justify-center'>
          <AppCheckbox
            checked={item.isCompleted}
            disabled={!mayToggle(item)}
            aria-label={`${item.isCompleted ? 'Untick' : 'Tick'} ${item.title}`}
            onCheckedChange={(checked) => handleTick(item, checked)}
          />
        </span>
        {mayModify(item) ? (
          <Button
            type='button'
            variant='tertiary'
            className='h-auto min-h-16 min-w-0 flex-1 justify-between gap-3 px-0! py-2! text-left'
            onClick={() => {
              clearTickToasts(null);
              setEditingId(item.id);
            }}
          >
            {words}
            <ChevronRight
              className='text-muted-foreground size-4 shrink-0'
              aria-hidden='true'
            />
          </Button>
        ) : (
          <div className='flex min-w-0 flex-1 py-2'>{words}</div>
        )}
      </li>
    );
  };

  const renderList = (list: ChecklistItem[]) =>
    toChunks(list).map((chunk, index) => (
      <LazyMount
        key={chunk[0].id}
        eager={index === 0}
        estimatedHeight={chunk.length * ROW_HEIGHT}
      >
        <ul className='divide-border divide-y'>{chunk.map(renderRow)}</ul>
      </LazyMount>
    ));

  const memberOptions = memberIds.map((uid) => ({
    label: members[uid]?.displayName?.trim() || 'Trip member',
    value: uid,
  }));

  return (
    <div className='space-y-4 pt-2'>
      <p className='text-muted-foreground text-sm'>
        {items.length === 0
          ? 'Nothing to do yet. Add what to book, bring or confirm.'
          : `${items.length - doneCount} open · ${doneCount} done`}
      </p>
      <Button
        type='button'
        variant='outline'
        className='text-muted-foreground h-14 w-full justify-start gap-3 rounded-xl px-4 text-left font-normal'
        onClick={() => {
          clearTickToasts(null);
          setIsAdding(true);
        }}
      >
        <Plus className='size-5 shrink-0' aria-hidden='true' />
        Add a to-do
      </Button>
      {showSearch && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder='Search the checklist'
        />
      )}
      {items.length > 1 && (
        <PillGroup
          label='Show'
          isThin
          wrapsNarrow
          options={pickOptions}
          value={effectivePick}
          onChange={onPickChange}
        />
      )}
      {pickedLabel !== null && canEditExisting && (
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          className='text-muted-foreground relative -ml-2 h-8 gap-1.5 px-2 before:absolute before:inset-x-0 before:-inset-y-1'
          onClick={() => setLabelSheetFor(pickedLabel)}
        >
          <Pencil className='size-4' aria-hidden='true' />
          Rename or remove {pickedLabel}
        </Button>
      )}
      {items.length > 0 && openItems.length === 0 && (
        <p className='text-muted-foreground py-2 text-sm'>
          {needle === '' ? 'Nothing left to do here' : 'No to-dos match'}
        </p>
      )}
      {renderList(openItems)}
      {doneItems.length > 0 && (
        <div className='space-y-1'>
          <Button
            type='button'
            variant='tertiary'
            aria-expanded={isDoneOpen}
            onClick={() => setIsDoneOpen((current) => !current)}
            className='text-muted-foreground! h-11 w-full justify-between! rounded-none px-0! text-left text-sm font-normal'
          >
            <span>Done · {doneItems.length}</span>
            <ChevronRight
              className={join('size-4 shrink-0', isDoneOpen && 'rotate-90')}
              aria-hidden='true'
            />
          </Button>
          {isDoneOpen && renderList(doneItems)}
        </div>
      )}

      <ChecklistLabelSheet
        key={`label-${labelSheetFor ?? 'closed'}`}
        tripId={trip.id}
        label={labelSheetFor}
        savedLabels={savedLabels}
        sharedCount={
          items.filter(
            (item) => !isPrivate(item) && labelOf(item) === labelSheetFor,
          ).length
        }
        onClose={() => setLabelSheetFor(null)}
        onRenamed={(to) => {
          setLabelSheetFor(null);
          onPickChange(`${LABEL_PICK_PREFIX}${to}`);
        }}
        onRemoved={() => {
          setLabelSheetFor(null);
          onPickChange('ALL');
        }}
      />
      <ChecklistItemFormModal
        key={isAdding ? 'adding' : (sheetItem?.id ?? 'closed')}
        isOpen={isAdding || sheetItem !== null}
        trip={trip}
        currentUserId={currentUserId}
        item={isAdding ? null : sheetItem}
        isItemPrivate={!isAdding && sheetItem !== null && isPrivate(sheetItem)}
        prefill={isAdding ? addPrefill : undefined}
        savedLabels={savedLabels}
        events={dueEvents}
        canShare={canShare}
        memberOptions={memberOptions}
        isSubmitting={isSubmitting}
        onSubmit={handleSave}
        onDelete={isAdding ? undefined : handleDelete}
        onClose={() => {
          setIsAdding(false);
          setEditingId(null);
        }}
        addSeveral={
          isAdding
            ? {
                existingTitles: items.map((item) => item.title),
                canUndoShared: canEditExisting,
                onAdd: async (values) => {
                  const created = await dispatch(
                    createChecklistItems({
                      tripId: trip.id,
                      uid: currentUserId,
                      items: values,
                      labelToSave:
                        values[0] === undefined
                          ? null
                          : getLabelToSave(values[0], savedLabels),
                    }),
                  ).unwrap();
                  return created.map((item) => item.id);
                },
                onUndo: (ids, isItemPrivate) =>
                  dispatch(
                    deleteChecklistItems({
                      tripId: trip.id,
                      uid: currentUserId,
                      itemIds: ids,
                      isPrivate: isItemPrivate,
                    }),
                  ).unwrap(),
              }
            : undefined
        }
        footerExtra={
          remindUid !== null && sheetItem !== null ? (
            <RemindButton
              trip={trip}
              currentUserId={currentUserId}
              targetUid={remindUid}
              firstName={getMemberFirstName(members[remindUid]?.displayName)}
              from='TODO'
              itemId={sheetItem.id}
            />
          ) : undefined
        }
      />
    </div>
  );
}
