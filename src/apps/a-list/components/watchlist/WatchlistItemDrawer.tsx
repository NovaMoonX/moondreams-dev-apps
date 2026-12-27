import { useRef, useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import {
  Archive,
  ArchiveRestore,
  CalendarCheck,
  CalendarPlus,
  Pencil,
  Trash2,
} from 'lucide-react';

import Drawer from '@/components/Drawer';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { generateUuid } from '@/utils';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAuth } from '@/hooks/useAuth';
import { useBackStep, useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  fromDateInputValue,
  toDateInputValue,
  toLocalDateInputValue,
} from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDate, formatDuration, formatNearDay } from '@/utils/formatUtils';
import Pill from '@/components/Pill';
import { AddFlow } from '@apps/a-list/components/add/AddFlow';
import FormatBadge from '@apps/a-list/components/shared/FormatBadge';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import PriorityBadge from '@apps/a-list/components/shared/PriorityBadge';
import { ViewingPanel } from '@apps/a-list/components/viewing/ViewingDrawer';
import WatchlistDetailsFields, {
  type WatchlistDetailsValues,
} from '@apps/a-list/components/watchlist/WatchlistDetailsFields';
import {
  ARCHIVE_GATE_ID,
  ARCHIVE_REASONS,
  MAX_ARCHIVE_REASON_LENGTH,
} from '@apps/a-list/constants';
import {
  archiveWatchlistItem,
  removeWatchlistItem,
  restoreWatchlistItem,
  updateWatchlistItem,
} from '@apps/a-list/store/actions/watchlistActions';
import { selectWatchlistRows } from '@apps/a-list/store/selectors';
import { getMovedNote } from '@apps/a-list/utils/linkedNote';
import { getReleaseLabel } from '@apps/a-list/utils/releaseLabel';
import { UNDO_WINDOW_MS } from '@/lib/undo';

const undoneToasts = new Set<string>();

type DrawerView = 'details' | 'addToCalendar' | 'edit' | 'archive' | 'plan';

interface WatchlistItemDrawerProps {
  movieKey: string;
  linkedWeek?: string | null;
  onClose: () => void;
}

function WatchlistItemDrawer({
  movieKey,
  linkedWeek = null,
  onClose,
}: WatchlistItemDrawerProps) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const { addToast, removeToast } = useToast();
  const now = useNow();
  const canArchive = useIsGateOpen('a-list', ARCHIVE_GATE_ID);
  const row = useAppSelector(
    (state) =>
      selectWatchlistRows(state, now).find(
        (candidate) => candidate.item.movieKey === movieKey,
      ) ?? null,
  );
  const [view, setView] = useState<DrawerView>('details');
  const [editValues, setEditValues] = useState<WatchlistDetailsValues | null>(
    null,
  );
  const [openedEditValues, setOpenedEditValues] =
    useState<WatchlistDetailsValues | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [archiveReason, setArchiveReason] = useState<string | null>(null);
  const [customReason, setCustomReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditDirty =
    editValues !== null &&
    openedEditValues !== null &&
    (editValues.priority !== openedEditValues.priority ||
      editValues.preferredFormat !== openedEditValues.preferredFormat);
  const isArchiveDirty = archiveReason !== null || customReason.trim() !== '';
  const isViewDirty =
    (view === 'edit' && isEditDirty) || (view === 'archive' && isArchiveDirty);
  const showView = (next: DrawerView) => {
    setError(null);
    setEditValues(null);
    setOpenedEditValues(
      next === 'edit' && row !== null
        ? {
            priority: row.item.priority,
            preferredFormat: row.item.preferredFormat ?? 'NONE',
          }
        : null,
    );
    setArchiveReason(null);
    setCustomReason('');
    setView(next);
  };
  const requestClose = useDiscardGuard({
    isDirty: isViewDirty,
    onClose,
    isBusy: isSaving,
    title: 'Discard your changes?',
  });
  const requestDetails = useDiscardGuard({
    isDirty: isViewDirty,
    onClose: () => showView('details'),
    isBusy: isSaving,
    title: 'Discard your changes?',
  });
  const addCloseRef = useRef<(() => void) | null>(null);
  const planCloseRef = useRef<(() => void) | null>(null);
  const showDetails = () => showView('details');
  // The plan's forms have one guarded way out, shared by Back and by closing the sheet.
  const isSteppingBackRef = useRef(false);
  const { dialogId, onDialogClose } = useSheetHistory(user !== null, () => {
    isSteppingBackRef.current = false;
    (addCloseRef.current ?? planCloseRef.current ?? requestClose)();
  });
  useBackStep(view === 'plan', () => {
    isSteppingBackRef.current = true;
    (planCloseRef.current ?? showDetails)();
  });

  if (!user) {
    return null;
  }

  if (!row) {
    return (
      <Drawer id={dialogId} isOpen onClose={onDialogClose} title='Movie'>
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            Looks like this movie is already off your watchlist.
          </p>
          <Button type='button' variant='secondary' onClick={onClose}>
            Close
          </Button>
        </div>
      </Drawer>
    );
  }

  const { item, nextPlannedId } = row;
  const todayKey = toLocalDateInputValue(now);
  const todayDay = fromDateInputValue(todayKey) ?? 0;
  const releaseKey =
    item.movie.releaseDate === null
      ? null
      : toDateInputValue(item.movie.releaseDate);
  const startDate =
    releaseKey !== null && releaseKey > todayKey ? releaseKey : todayKey;
  const savedValues: WatchlistDetailsValues = {
    priority: item.priority,
    preferredFormat: item.preferredFormat ?? 'NONE',
  };
  const draft = editValues ?? savedValues;
  const hasChanges =
    draft.priority !== savedValues.priority ||
    draft.preferredFormat !== savedValues.preferredFormat;

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);

    try {
      await dispatch(
        updateWatchlistItem({
          uid: user.uid,
          movieKey,
          priority: draft.priority,
          preferredFormat:
            draft.preferredFormat === 'NONE' ? null : draft.preferredFormat,
        }),
      ).unwrap();
      showView('details');
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Unable to save this movie.'));
    } finally {
      setIsSaving(false);
    }
  };

  const finalReason =
    archiveReason === 'OTHER' ? customReason.trim() : (archiveReason ?? '');

  const handleArchive = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const archivedAt = await dispatch(
        archiveWatchlistItem({
          uid: user.uid,
          movieKey,
          reason: finalReason,
        }),
      ).unwrap();
      const toastId = generateUuid();
      addToast({
        id: toastId,
        title: 'Archived',
        description: item.movie.title,
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            removeToast(toastId);
            if (undoneToasts.has(toastId)) return;

            undoneToasts.add(toastId);
            void dispatch(
              restoreWatchlistItem({
                uid: user.uid,
                movieKey,
                ifArchivedAt: archivedAt,
              }),
            )
              .unwrap()
              .then(({ restored }) =>
                addToast({
                  title: restored
                    ? 'Back on your watchlist'
                    : 'Already changed on another device',
                  description: item.movie.title,
                }),
              )
              .catch((undoError) =>
                addToast({
                  title: getErrorMessage(
                    undoError,
                    'Unable to restore this movie.',
                  ),
                  description: 'You can still find it under Archived.',
                  type: 'error',
                }),
              );
          },
        },
      });
      onClose();
    } catch (archiveError) {
      setError(getErrorMessage(archiveError, 'Unable to archive this movie.'));
      setIsSaving(false);
    }
  };

  const handleRestore = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const { restored } = await dispatch(
        restoreWatchlistItem({ uid: user.uid, movieKey }),
      ).unwrap();
      addToast({
        title: restored
          ? 'Back on your watchlist'
          : 'Already changed on another device',
        description: item.movie.title,
      });
      onClose();
    } catch (restoreError) {
      setError(getErrorMessage(restoreError, 'Unable to restore this movie.'));
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    const confirmed = await confirm({
      title: 'Remove from watchlist',
      message: `Take ${item.movie.title} off your watchlist? Showings already on your calendar stay put.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    onClose();
    try {
      await dispatch(removeWatchlistItem({ uid: user.uid, movieKey })).unwrap();
      addToast({
        title: 'Removed from watchlist',
        description: item.movie.title,
      });
    } catch (removeError) {
      addToast({
        title: getErrorMessage(removeError, 'Unable to remove this movie.'),
      });
    }
  };

  const getContent = () => {
    if (view === 'addToCalendar') {
      return (
        <AddFlow
          overlay={{
            kind: 'add',
            destination: 'calendar',
            date: startDate,
            mode: 'single',
          }}
          initialSelection={{
            kind: 'known',
            movieKey,
            movie: item.movie,
            isManual: false,
          }}
          onBack={() => showView('details')}
          onClose={onClose}
          closeRef={addCloseRef}
        />
      );
    }

    if (view === 'plan' && planId !== null) {
      return (
        <ViewingPanel
          viewingId={planId}
          onClose={showDetails}
          onBack={showDetails}
          backLabel='Back to movie'
          onCloseDrawer={() =>
            isSteppingBackRef.current ? showDetails() : onClose()
          }
          closeRef={planCloseRef}
        />
      );
    }

    if (view === 'archive') {
      return (
        <div className='space-y-4'>
          <BackLink label='Back to movie' onBack={requestDetails} />
          <p className='text-lg leading-tight font-semibold'>
            {item.movie.title}
          </p>
          <div className='space-y-2'>
            <Label>Why set it aside?</Label>
            <div className='flex flex-wrap gap-2'>
              {ARCHIVE_REASONS.map((reason) => (
                <Pill
                  key={reason}
                  isSelected={archiveReason === reason}
                  onClick={() => setArchiveReason(reason)}
                >
                  {reason}
                </Pill>
              ))}
              <Pill
                isSelected={archiveReason === 'OTHER'}
                onClick={() => setArchiveReason('OTHER')}
              >
                Something else
              </Pill>
            </div>
            {archiveReason === 'OTHER' && (
              <Input
                variant='outline'
                rounded='full'
                aria-label='Your reason'
                placeholder='What changed?'
                maxLength={MAX_ARCHIVE_REASON_LENGTH}
                value={customReason}
                onChange={(event) => setCustomReason(event.target.value)}
              />
            )}
            <p className='text-muted-foreground text-sm'>
              It leaves your list but stays under Archived, and its showings
              stay on your calendar.
            </p>
          </div>
          {error && <p className='text-destructive text-sm'>{error}</p>}
          <ModalFooterActions
            note={finalReason === '' ? 'Pick a reason to archive.' : undefined}
            rightActions={
              <>
                <Button
                  type='button'
                  rounded='full'
                  variant='secondary'
                  disabled={isSaving}
                  onClick={requestDetails}
                >
                  Cancel
                </Button>
                <Button
                  type='button'
                  rounded='full'
                  loading={isSaving}
                  disabled={finalReason === '' || isSaving}
                  onClick={() => void handleArchive()}
                >
                  Archive
                </Button>
              </>
            }
          />
        </div>
      );
    }

    if (view === 'edit') {
      return (
        <div className='space-y-4'>
          <BackLink label='Back to movie' onBack={requestDetails} />
          <div className='flex items-center gap-3'>
            <span className='h-24 w-16 shrink-0 overflow-hidden rounded-xl shadow-md'>
              <PosterCover
                title={item.movie.title}
                posterUrl={item.movie.posterUrl}
                compact
              />
            </span>
            <p className='text-lg leading-tight font-semibold'>
              {item.movie.title}
            </p>
          </div>
          <WatchlistDetailsFields values={draft} onChange={setEditValues} />
          <ModalFooterActions
            rightActions={
              <>
                <Button
                  type='button'
                  rounded='full'
                  variant='secondary'
                  disabled={isSaving}
                  onClick={requestDetails}
                >
                  Cancel
                </Button>
                <Button
                  type='button'
                  rounded='full'
                  loading={isSaving}
                  disabled={!hasChanges || isSaving}
                  onClick={() => void handleSave()}
                >
                  Save
                </Button>
              </>
            }
          />
        </div>
      );
    }

    const movedNote = getMovedNote(item.movie.releaseDate, linkedWeek);
    const detailLines = [
      ...(movedNote === null ? [] : [{ emoji: '🎬', parts: [movedNote] }]),
      {
        emoji: movedNote === null ? '🎬' : '⏱️',
        parts: [
          movedNote === null
            ? getReleaseLabel(item.movie.releaseDate, todayDay)
            : null,
          item.movie.runtimeMinutes === null
            ? null
            : formatDuration(item.movie.runtimeMinutes * 60_000),
          item.movie.contentRating,
        ].filter((part): part is string => part !== null),
      },
      ...(row.isArchived && item.archiveReason
        ? [{ emoji: '🗄️', parts: [`Archived: ${item.archiveReason}`] }]
        : []),
      ...(row.nextPlannedAt === null
        ? []
        : [
            {
              emoji: '📅',
              parts: [
                `Planned ${formatNearDay(row.nextPlannedAt, now, formatDate)}`,
              ],
            },
          ]),
      ...(row.lastWatchedAt === null
        ? []
        : [
            {
              emoji: '🍿',
              parts: [`Seen ${formatDate(row.lastWatchedAt)}`],
              count: row.seenCount > 1 ? `×${row.seenCount}` : null,
            },
          ]),
    ].filter((line) => line.parts.length > 0);

    return (
      <div className='space-y-5'>
        <div className='flex gap-4'>
          <span className='h-44 w-30 shrink-0 overflow-hidden rounded-2xl shadow-lg'>
            <PosterCover
              title={item.movie.title}
              posterUrl={item.movie.posterUrl}
            />
          </span>
          <div className='min-w-0 flex-1 space-y-2'>
            <p className='text-xl leading-tight font-semibold'>
              {item.movie.title}
            </p>
            <div className='flex flex-wrap items-center gap-1.5'>
              <PriorityBadge priority={item.priority} />
              {item.preferredFormat !== null && (
                <FormatBadge format={item.preferredFormat} />
              )}
            </div>
            <ul className='space-y-1.5 pt-1'>
              {detailLines.map((line) => (
                <li
                  key={line.emoji}
                  className='text-muted-foreground flex items-start gap-2 text-sm'
                >
                  <span className='w-5 shrink-0 text-center' aria-hidden='true'>
                    {line.emoji}
                  </span>
                  <span className='min-w-0 flex-1 break-words'>
                    {line.parts.map((part, index) => (
                      <span
                        key={part}
                        className={join(index > 0 && 'whitespace-nowrap')}
                      >
                        {index > 0 && '· '}
                        {part}{' '}
                      </span>
                    ))}
                  </span>
                  {line.count && (
                    <span className='bg-muted shrink-0 rounded-full px-2 text-xs font-medium whitespace-nowrap'>
                      {line.count}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className='bg-muted/50 divide-border divide-y overflow-hidden rounded-2xl'>
          {nextPlannedId !== null && (
            <Button
              type='button'
              variant='tertiary'
              className='w-full justify-start gap-2 rounded-none'
              onClick={() => {
                setPlanId(nextPlannedId);
                showView('plan');
              }}
            >
              <CalendarCheck className='h-4 w-4' /> See your plan
            </Button>
          )}
          <Button
            type='button'
            variant='tertiary'
            className='w-full justify-start gap-2 rounded-none'
            onClick={() => showView('addToCalendar')}
          >
            <CalendarPlus className='h-4 w-4' /> Add to calendar
          </Button>
          <Button
            type='button'
            variant='tertiary'
            className='w-full justify-start gap-2 rounded-none'
            onClick={() => showView('edit')}
          >
            <Pencil className='h-4 w-4' /> Edit
          </Button>
          {row.isArchived ? (
            <Button
              type='button'
              variant='tertiary'
              className='w-full justify-start gap-2 rounded-none'
              disabled={isSaving}
              onClick={() => void handleRestore()}
            >
              <ArchiveRestore className='h-4 w-4' /> Back on my watchlist
            </Button>
          ) : canArchive ? (
            <Button
              type='button'
              variant='tertiary'
              className='w-full justify-start gap-2 rounded-none'
              onClick={() => showView('archive')}
            >
              <Archive className='h-4 w-4' /> Archive
            </Button>
          ) : null}
        </div>
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <Button
          type='button'
          variant='tertiary'
          className='text-destructive! w-full justify-start gap-2'
          onClick={() => void handleRemove()}
        >
          <Trash2 className='h-4 w-4' /> Remove
        </Button>
      </div>
    );
  };

  return (
    <Drawer id={dialogId} isOpen onClose={onDialogClose} title='Movie'>
      {getContent()}
      {error && <p className='text-destructive mt-3 text-sm'>{error}</p>}
    </Drawer>
  );
}

export default WatchlistItemDrawer;
