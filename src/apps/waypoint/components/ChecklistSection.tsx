import { useMemo, useState, type KeyboardEvent } from 'react';

import { Button, Tooltip } from '@moondreamsdev/dreamer-ui/components';
import AppCheckbox from '@/components/AppCheckbox';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import Drawer from '@/components/Drawer';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  getBucketLabel,
  getDayCount,
  groupByIndexBucket,
} from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import AppToggle from '@/components/AppToggle';
import UserAvatar from '@/ui/UserAvatar';
import ChecklistItemFormModal from '@apps/waypoint/components/ChecklistItemFormModal';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import SearchInput from '@/components/SearchInput';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import { Link2, Lock, Users } from 'lucide-react';
import {
  CHECKLIST_CATEGORIES,
  CHECKLIST_CATEGORY_LABELS,
  LIST_SEARCH_THRESHOLD,
} from '@apps/waypoint/constants';
import type {
  ChecklistCategory,
  ChecklistItem,
  ChecklistPick,
  TripSpace,
} from '@apps/waypoint/types';
import {
  createChecklistItem,
  deleteChecklistItem,
  toggleChecklistItem,
  updateChecklistItem,
} from '@apps/waypoint/store/actions/checklistActions';
import {
  selectPersonalChecklistItems,
  selectTimelineEvents,
} from '@apps/waypoint/store/selectors';
import {
  getChecklistSummary,
  getDueInfo,
  getEventDueLine,
  getShortName,
  getWhoLabel,
} from '@apps/waypoint/utils/checklistDue';
import {
  canEditExistingItem,
  hasTripRole,
} from '@apps/waypoint/utils/roleGuards';
import RemindButton from '@apps/waypoint/components/RemindButton';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { WAITING_WINDOW_DAYS } from '@apps/waypoint/store/waitingOnSelectors';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';

interface ChecklistSectionProps {
  trip: TripSpace;
  currentUserId: string;
  /** Held by the page, so the overview can open the list already filtered. */
  categoryPick: ChecklistPick;
  onCategoryPickChange: (category: ChecklistPick) => void;
  /** A to-do to open on arrival, when another screen sent the person to it. */
  initialItemId?: string | null;
}

function getChecklistCategoryLabel(item: ChecklistItem): string {
  return item.category === 'OTHER' && item.customCategoryLabel
    ? item.customCategoryLabel
    : (CHECKLIST_CATEGORY_LABELS[item.category] ??
        CHECKLIST_CATEGORY_LABELS.OTHER);
}

export default function ChecklistSection({
  trip,
  currentUserId,
  categoryPick,
  onCategoryPickChange,
  initialItemId = null,
}: ChecklistSectionProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ChecklistItem | null>(null);
  const [detailItemId, setDetailItemId] = useState<string | null>(
    initialItemId,
  );
  const isPhone = useMediaQuery().isBelow('sm');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [assignedToMeOnly, setAssignedToMeOnly] = useState(false);
  const [query, setQuery] = useState('');
  const sharedItems = useAppSelector((state) => state.waypoint.checklist.items);
  const allPersonalItems = useAppSelector(selectPersonalChecklistItems);
  const personalItems = useMemo(
    () => allPersonalItems.filter((item) => item.tripId === trip.id),
    [allPersonalItems, trip.id],
  );
  const items = useMemo(
    () => [...sharedItems, ...personalItems],
    [sharedItems, personalItems],
  );
  const events = useAppSelector(selectTimelineEvents);
  const eventTitles = useMemo(
    () => new Map(events.map((event) => [event.id, event.title])),
    [events],
  );
  const eventsById = useMemo(
    () => new Map(events.map((event) => [event.id, event])),
    [events],
  );
  const getLinkedTitle = (item: ChecklistItem) =>
    item.linkedTo?.kind === 'EVENT'
      ? (eventTitles.get(item.linkedTo.id) ?? null)
      : null;
  const privateIds = useMemo(
    () => new Set(personalItems.map((item) => item.id)),
    [personalItems],
  );
  const isPrivateItem = (item: ChecklistItem) => privateIds.has(item.id);
  const memberIds = Object.keys(trip.members);
  const members = useUserInfo(memberIds)?.map ?? {};
  const canEdit = hasTripRole(trip, currentUserId, ['ADMIN', 'EDITOR']);
  const canEditExisting = canEditExistingItem(trip, currentUserId);
  const mayModify = (item: ChecklistItem) =>
    isPrivateItem(item) || canEditExisting;

  const mayToggle = (item: ChecklistItem) =>
    isPrivateItem(item) ||
    canEditExisting ||
    item.assignedToUids.includes(currentUserId);

  const showSearch = items.length >= LIST_SEARCH_THRESHOLD;
  const needle = showSearch ? query.trim().toLowerCase() : '';
  const searchedItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (!assignedToMeOnly ||
            privateIds.has(item.id) ||
            item.assignedToUids.includes(currentUserId)) &&
          (needle === '' ||
            [item.title, item.note ?? '', getChecklistCategoryLabel(item)].some(
              (text) => text.toLowerCase().includes(needle),
            )),
      ),
    [assignedToMeOnly, currentUserId, items, needle, privateIds],
  );
  const categoryCounts = useMemo(
    () =>
      searchedItems.reduce<Partial<Record<ChecklistCategory, number>>>(
        (counts, item) => ({
          ...counts,
          [item.category]:
            (counts[item.category] ?? 0) + (item.isCompleted ? 0 : 1),
        }),
        {},
      ),
    [searchedItems],
  );
  const presentCategories = CHECKLIST_CATEGORIES.filter((category) =>
    searchedItems.some((item) => item.category === category),
  );
  const usedCategories = new Set(items.map((item) => item.category));
  const showCategoryFilter = usedCategories.size > 1;
  const categoryFilter =
    presentCategories.find((category) => category === categoryPick) ?? 'ALL';
  const categoryOptions: PillOption<ChecklistCategory | 'ALL'>[] = [
    {
      value: 'ALL',
      label: 'All',
      detail: String(searchedItems.filter((item) => !item.isCompleted).length),
    },
    ...presentCategories.map((category) => ({
      value: category,
      label: CHECKLIST_CATEGORY_LABELS[category],
      ...getPillMark(toMark('checklist', category), hasEmoji),
      detail: String(categoryCounts[category] ?? 0),
    })),
  ];
  const visibleItems = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? searchedItems
        : searchedItems.filter((item) => item.category === categoryFilter),
    [categoryFilter, searchedItems],
  );
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const dayGroups = useMemo(
    () =>
      groupByIndexBucket(
        visibleItems,
        (item) => item.completeByDayIndex,
        dayCount,
        Number.POSITIVE_INFINITY,
      ),
    [visibleItems, dayCount],
  );

  const completedCount = items.filter((item) => item.isCompleted).length;
  const completionPercent =
    items.length === 0 ? 0 : Math.round((completedCount / items.length) * 100);

  const handleToggle = async (item: ChecklistItem, isCompleted: boolean) => {
    if (!mayToggle(item)) {
      return;
    }

    try {
      await dispatch(
        toggleChecklistItem({
          tripId: trip.id,
          itemId: item.id,
          uid: currentUserId,
          isCompleted,
          isPrivate: isPrivateItem(item),
        }),
      ).unwrap();
    } catch (error) {
      addToast({
        title: 'Unable to update checklist',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const handleSave = async (values: {
    title: string;
    category: ChecklistCategory;
    customCategoryLabel: string | null;
    completeByDayIndex: number | null;
    note: string | null;
    assignedToUids: string[];
    isPrivate: boolean;
  }) => {
    setIsSubmitting(true);
    try {
      if (editingItem) {
        await dispatch(
          updateChecklistItem({
            trip,
            uid: currentUserId,
            itemId: editingItem.id,
            ...values,
            isPrivate: isPrivateItem(editingItem),
          }),
        ).unwrap();
      } else {
        await dispatch(
          createChecklistItem({
            tripId: trip.id,
            uid: currentUserId,
            ...values,
          }),
        ).unwrap();
      }
      setIsModalOpen(false);
      setEditingItem(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (item: ChecklistItem) => {
    setIsSubmitting(true);
    try {
      await dispatch(
        deleteChecklistItem({
          trip,
          uid: currentUserId,
          itemId: item.id,
          isPrivate: isPrivateItem(item),
        }),
      ).unwrap();
      setIsModalOpen(false);
      setEditingItem(null);
    } catch (error) {
      addToast({
        title: 'Unable to delete checklist item',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const now = useNow();
  const getName = (uid: string) => getShortName(members[uid]?.displayName);
  const summary = getChecklistSummary(
    items,
    currentUserId,
    trip.startDate,
    now,
    isPrivateItem,
  );

  const detailItem = items.find((item) => item.id === detailItemId) ?? null;
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const remindUid =
    isEasierPlanning &&
    detailItem !== null &&
    !isPrivateItem(detailItem) &&
    detailItem.createdBy === currentUserId &&
    !detailItem.isCompleted &&
    detailItem.assignedToUids.length === 1 &&
    detailItem.assignedToUids[0] !== currentUserId &&
    trip.members[detailItem.assignedToUids[0]] !== undefined &&
    detailItem.completeByDayIndex !== null &&
    detailItem.completeByDayIndex - toTripDayTime(trip, now).dayIndex <=
      WAITING_WINDOW_DAYS
      ? detailItem.assignedToUids[0]
      : null;
  const remindName = getMemberFirstName(
    remindUid === null ? null : members[remindUid]?.displayName,
  );
  const { dialogId, onDialogClose } = useSheetHistory(detailItem !== null, () =>
    setDetailItemId(null),
  );

  return (
    <section className='space-y-4 pt-4'>
      <SectionHeader
        title='Before the Road'
        subtitle={`${completedCount} of ${items.length} complete`}
        action={
          <Button
            onClick={() => {
              setEditingItem(null);
              setIsModalOpen(true);
            }}
          >
            Add
          </Button>
        }
      />
      <p className='text-sm font-medium'>{summary}</p>
      <div
        className='bg-muted h-2 overflow-hidden rounded-full'
        role='progressbar'
        aria-label={`${completionPercent}% complete`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={completionPercent}
      >
        <div
          className='bg-primary h-full rounded-full transition-all'
          style={{ width: `${completionPercent}%` }}
        />
      </div>
      {showSearch && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder='Search the checklist'
        />
      )}
      {showCategoryFilter && (
        <PillGroup
          label='Filter by category'
          isThin
          wrapsNarrow
          options={categoryOptions}
          value={categoryFilter}
          onChange={onCategoryPickChange}
        />
      )}
      <label className='text-muted-foreground flex items-center gap-2 text-sm'>
        <AppToggle
          size='sm'
          checked={assignedToMeOnly}
          onCheckedChange={setAssignedToMeOnly}
        />
        Assigned to me
      </label>

      {dayGroups.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {items.length === 0
            ? 'No checklist items yet.'
            : 'No items match this filter.'}
        </p>
      ) : (
        <div className='space-y-4'>
          {dayGroups.map(({ bucket, items: dayItems }) => (
            <div key={bucket} className='space-y-2'>
              <SectionDivider
                label={getBucketLabel(bucket, trip.startDate, dayCount)}
              />
              <ul className='divide-border divide-y'>
                {dayItems.map((item) => {
                  const due = getDueInfo(
                    trip.startDate,
                    item.completeByDayIndex,
                    now,
                  );
                  const eventLine = getEventDueLine(
                    item,
                    eventsById,
                    trip,
                    now,
                  );
                  const doneBy = item.markedCompletedByUid;
                  const status = item.isCompleted
                    ? doneBy === null
                      ? 'Done'
                      : `Done by ${doneBy === currentUserId ? 'you' : (getName(doneBy) ?? 'a trip member')}`
                    : [
                        getWhoLabel(
                          item,
                          currentUserId,
                          isPrivateItem(item),
                          getName,
                        ),
                        eventLine?.label ?? due?.label,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                  const assignedUsers = item.assignedToUids
                    .map((uid) => members[uid])
                    .filter(Boolean);

                  return (
                    <li
                      key={item.id}
                      className='flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0'
                    >
                      <div className='flex min-w-0 items-start gap-3'>
                        <Tooltip
                          message='Only assigned members or trip editors can update this item.'
                          placement='right'
                          disabled={mayToggle(item)}
                        >
                          {/* Checkbox doesn't forward children, so Tooltip's
                          child-cloning needs a plain wrapper to attach to. */}
                          <span className='mt-0.5 inline-flex'>
                            <AppCheckbox
                              checked={item.isCompleted}
                              disabled={!mayToggle(item)}
                              onCheckedChange={(checked) =>
                                void handleToggle(item, checked)
                              }
                            />
                          </span>
                        </Tooltip>
                        <div
                          className={join(
                            'min-w-0',
                            isPhone && mayModify(item) && 'cursor-pointer',
                          )}
                          {...(isPhone && mayModify(item)
                            ? {
                                role: 'button',
                                tabIndex: 0,
                                'aria-label': `Details for ${item.title}`,
                                onClick: () => setDetailItemId(item.id),
                                onKeyDown: (event: KeyboardEvent) => {
                                  if (
                                    event.key === 'Enter' ||
                                    event.key === ' '
                                  ) {
                                    event.preventDefault();
                                    setDetailItemId(item.id);
                                  }
                                },
                              }
                            : {})}
                        >
                          <div className='flex flex-wrap items-center gap-2'>
                            <span
                              className={
                                item.isCompleted
                                  ? 'text-muted-foreground line-through'
                                  : 'font-medium'
                              }
                            >
                              {item.title}
                            </span>
                            {isPrivateItem(item) && (
                              <span
                                className='text-muted-foreground inline-flex items-center gap-1 text-xs whitespace-nowrap'
                                title='Only you see this'
                              >
                                <Lock className='h-3 w-3' aria-hidden='true' />
                                Private
                              </span>
                            )}
                          </div>
                          <p className='text-muted-foreground mt-0.5 text-sm'>
                            <WaypointMark
                              mark={toMark('checklist', item.category)}
                              className='h-3.5 w-3.5'
                            >
                              {getChecklistCategoryLabel(item)}
                            </WaypointMark>
                          </p>
                          <p
                            className={join(
                              'mt-0.5 line-clamp-2 text-sm break-words',
                              !item.isCompleted && due?.isOverdue
                                ? 'text-foreground font-medium'
                                : 'text-muted-foreground',
                            )}
                          >
                            {status}
                          </p>
                          {getLinkedTitle(item) && (
                            <p className='text-muted-foreground mt-0.5 line-clamp-2 text-sm'>
                              <Link2
                                className='mr-1 inline h-3.5 w-3.5 align-[-2px]'
                                aria-hidden='true'
                              />
                              For {getLinkedTitle(item)}
                            </p>
                          )}
                          {item.note && (
                            <p className='text-muted-foreground mt-1 truncate text-sm italic'>
                              {item.note}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className='flex shrink-0 items-center gap-1'>
                        {isPrivateItem(item) ? null : assignedUsers.length >
                          0 ? (
                          assignedUsers.map((user) => (
                            <UserAvatar key={user.uid} user={user} size='sm' />
                          ))
                        ) : (
                          <span
                            className='bg-secondary text-muted-foreground flex h-7 w-7 items-center justify-center rounded-full'
                            title='Everyone'
                            role='img'
                            aria-label='Everyone'
                          >
                            <Users className='h-3.5 w-3.5' aria-hidden='true' />
                          </span>
                        )}
                        {mayModify(item) && !isPhone && (
                          <Button
                            type='button'
                            size='sm'
                            variant='secondary'
                            onClick={() => {
                              setEditingItem(item);
                              setIsModalOpen(true);
                            }}
                          >
                            Modify
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <Drawer
        id={dialogId}
        isOpen={detailItem !== null}
        onClose={onDialogClose}
        title={detailItem?.title ?? 'Checklist item'}
        showCloseButton
        footer={
          <div className='flex flex-col gap-2'>
            {remindUid !== null && detailItem && (
              <RemindButton
                trip={trip}
                currentUserId={currentUserId}
                targetUid={remindUid}
                firstName={remindName}
                from='TODO'
                itemId={detailItem.id}
              />
            )}
            <Button
              type='button'
              size='lg'
              variant='secondary'
              onClick={() => {
                setEditingItem(detailItem);
                setDetailItemId(null);
                setIsModalOpen(true);
              }}
            >
              Modify
            </Button>
          </div>
        }
      >
        {detailItem && (
          <div className='space-y-2 pb-2'>
            <p className='text-muted-foreground text-sm'>
              <WaypointMark
                mark={toMark('checklist', detailItem.category)}
                className='h-3.5 w-3.5'
              >
                {getChecklistCategoryLabel(detailItem)}
              </WaypointMark>
            </p>
            {getLinkedTitle(detailItem) && (
              <p className='text-muted-foreground text-sm'>
                <Link2
                  className='mr-1 inline h-3.5 w-3.5 align-[-2px]'
                  aria-hidden='true'
                />
                For {getLinkedTitle(detailItem)}
              </p>
            )}
            {isPrivateItem(detailItem) && (
              <p className='text-muted-foreground inline-flex items-center gap-1 text-xs'>
                <Lock className='h-3 w-3' aria-hidden='true' />
                Private
              </p>
            )}
            {detailItem.note && (
              <p className='text-muted-foreground text-sm italic'>
                {detailItem.note}
              </p>
            )}
          </div>
        )}
      </Drawer>

      <ChecklistItemFormModal
        key={`${editingItem?.id ?? 'new'}-${isModalOpen ? 'open' : 'closed'}`}
        isOpen={isModalOpen}
        trip={trip}
        currentUserId={currentUserId}
        item={editingItem}
        isItemPrivate={editingItem !== null && isPrivateItem(editingItem)}
        canShare={canEdit}
        memberOptions={memberIds.map((uid) => ({
          label: members[uid]?.displayName?.trim() || 'Trip member',
          value: uid,
        }))}
        isSubmitting={isSubmitting}
        onSubmit={handleSave}
        onDelete={editingItem ? () => handleDelete(editingItem) : undefined}
        onClose={() => {
          setIsModalOpen(false);
          setEditingItem(null);
        }}
      />
    </section>
  );
}
