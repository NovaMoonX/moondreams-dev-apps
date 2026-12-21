import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  BedDouble,
  Bookmark,
  BookmarkPlus,
  CalendarClock,
  Car,
  ChevronRight,
  Clock,
  Layers,
  Plane,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import LazyMount from '@/components/LazyMount';
import ModalFooterActions from '@/components/ModalFooterActions';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils';
import { formatDate, formatDateTime, formatTime } from '@/utils/formatUtils';
import {
  createTripVersion,
  MAX_VERSION_NAME_LENGTH,
} from '@apps/waypoint/store/actions/historyActions';
import {
  getTripHistoryBetween,
  startTripHistoryListener,
  startTripVersionsListener,
} from '@apps/waypoint/store/listeners/historyListeners';
import type {
  TripHistoryEntry,
  TripSpace,
  TripVersion,
} from '@apps/waypoint/types';
import {
  buildHistoryDays,
  describeRow,
  HISTORY_WEEK_MS,
  type HistoryItem,
  type HistoryMarker,
  type HistoryMarkerKind,
  type HistoryRow,
} from '@apps/waypoint/utils/historyRows';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import HistoryRowSheet from './HistoryRowSheet';
import PlanAtSheet from './PlanAtSheet';

interface HistoryScreenProps {
  trip: TripSpace;
  currentUserId: string;
  onClose: () => void;
}

const ITEM_CLASS =
  'h-auto w-full justify-between gap-3 rounded-xl px-3! py-2.5! text-left';
const LAZY_DAY_ITEMS = 10;
const ESTIMATED_ITEM_HEIGHT = 64;

const ITEM_ICONS: Record<TripHistoryEntry['itemKind'], LucideIcon> = {
  EVENT: CalendarClock,
  STAY: BedDouble,
  RENTAL: Car,
  TRAVEL: Plane,
};

const MARKER_LOOKS: Record<
  HistoryMarkerKind,
  { icon: LucideIcon; word: string }
> = {
  NAMED: { icon: Bookmark, word: 'Saved version' },
  BEFORE_RESTORE: { icon: RotateCcw, word: 'Before a restore' },
  BEFORE_TRIP: { icon: Clock, word: 'Checkpoint' },
  MORNING: { icon: Clock, word: 'Checkpoint' },
};

const getItemIcon = (item: HistoryItem): LucideIcon => {
  if (item.kind === 'marker') return MARKER_LOOKS[item.markerKind].icon;
  if (item.entries.length > 1) return Layers;
  return ITEM_ICONS[item.entries[0].itemKind];
};

interface SaveVersionSheetProps {
  trip: TripSpace;
  currentUserId: string;
  onClose: () => void;
}

function SaveVersionSheet({
  trip,
  currentUserId,
  onClose,
}: SaveVersionSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ plain: string; raw: string } | null>(
    null,
  );
  const trimmed = name.trim();

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await dispatch(
        createTripVersion({ uid: currentUserId, trip, name: trimmed }),
      ).unwrap();
      addToast({
        title: 'Version saved',
        description: 'Open it any time from History.',
        type: 'success',
      });
      onClose();
    } catch (saveError) {
      setError({
        plain: getErrorMessage(saveError, "We couldn't save this version."),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title='Save this version'>
      <div className='space-y-2'>
        <Label htmlFor='history-version-name'>Name</Label>
        <Input
          id='history-version-name'
          aria-label='Name'
          variant='outline'
          value={name}
          maxLength={MAX_VERSION_NAME_LENGTH}
          placeholder='Before we booked dinners'
          onChange={(event) => setName(event.target.value)}
        />
        {error !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{error.plain}</p>
            <DebugDetails message={error.raw} />
          </div>
        )}
      </div>
      <ModalFooterActions
        note={trimmed === '' ? 'Name this version to save it.' : undefined}
        leftActions={
          <Button type='button' variant='tertiary' onClick={onClose}>
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            disabled={trimmed === '' || isSaving}
            onClick={() => void handleSave()}
          >
            {isSaving ? 'Saving…' : 'Save version'}
          </Button>
        }
      />
    </FormSheet>
  );
}

function HistoryScreen({ trip, currentUserId, onClose }: HistoryScreenProps) {
  const [now] = useState(() => Date.now());
  const [attempt, setAttempt] = useState(0);
  const [recent, setRecent] = useState<TripHistoryEntry[] | null>(null);
  const [older, setOlder] = useState<TripHistoryEntry[][]>([]);
  const [isFetchingOlder, setIsFetchingOlder] = useState(false);
  const [versions, setVersions] = useState<TripVersion[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [openMarker, setOpenMarker] = useState<HistoryMarker | null>(null);
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const recentSince = now - HISTORY_WEEK_MS;
  const since = recentSince - older.length * HISTORY_WEEK_MS;
  const isLoaded = recent !== null && !isFetchingOlder;
  const hasMore = since > trip.createdAt;
  const isAdmin = isTripAdmin(trip, currentUserId);

  // The latest week stays live; each older week is read once as it scrolls into reach.
  useEffect(
    () =>
      startTripHistoryListener(
        trip.id,
        recentSince,
        (entries) => {
          setFailure(null);
          setRecent(entries);
        },
        (error) => setFailure(error.message),
      ),
    [trip.id, recentSince, attempt],
  );

  useEffect(
    () =>
      startTripVersionsListener(trip.id, setVersions, (error) =>
        setFailure(error.message),
      ),
    [trip.id, attempt],
  );

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || !isLoaded || failure !== null) return undefined;
    const observer = new IntersectionObserver(
      (observed) => {
        if (!observed.some((item) => item.isIntersecting)) return;
        observer.disconnect();
        setIsFetchingOlder(true);
        getTripHistoryBetween(trip.id, since - HISTORY_WEEK_MS, since)
          .then((week) => setOlder((weeks) => [...weeks, week]))
          .catch((error: unknown) =>
            setFailure(error instanceof Error ? error.message : String(error)),
          )
          .finally(() => setIsFetchingOlder(false));
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [trip.id, since, hasMore, isLoaded, failure]);

  const entries = useMemo(
    () => [...(recent ?? []), ...older.flat()],
    [recent, older],
  );
  const authorIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...Object.keys(trip.members),
          ...entries.map((entry) => entry.by),
        ]),
      ),
    [trip.members, entries],
  );
  const people = useUserInfo(authorIds)?.map ?? {};
  const nameOf = (uid: string) =>
    getMemberFirstName(people[uid]?.displayName, 'Someone');

  const days = useMemo(
    () =>
      buildHistoryDays({
        entries,
        versions,
        trip,
        now,
        since,
      }),
    [entries, versions, trip, now, since],
  );

  const saveAction = isAdmin ? (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      className="relative gap-1.5 before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-['']"
      onClick={() => setIsSaveOpen(true)}
    >
      <BookmarkPlus className='size-4' />
      Save version
    </Button>
  ) : undefined;

  const renderItem = (item: HistoryItem) => {
    const Icon = getItemIcon(item);
    const isMarker = item.kind === 'marker';
    return (
      <Button
        key={item.id}
        type='button'
        variant='tertiary'
        className={join(ITEM_CLASS, isMarker && 'bg-primary/10')}
        onClick={() => (isMarker ? setOpenMarker(item) : setOpenRowId(item.id))}
      >
        <span
          aria-hidden='true'
          className={join(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            isMarker
              ? 'bg-primary/15 text-primary'
              : 'bg-muted text-muted-foreground',
          )}
        >
          <Icon className='size-4' />
        </span>
        <span className='min-w-0 flex-1 text-left'>
          {isMarker && (
            <span className='text-primary block text-xs font-medium'>
              {MARKER_LOOKS[item.markerKind].word}
            </span>
          )}
          <span
            className={join(
              'line-clamp-2 [overflow-wrap:anywhere]',
              isMarker ? 'font-medium' : 'text-sm font-normal',
            )}
          >
            {isMarker ? item.name : describeRow(item, nameOf, trip)}
          </span>
          <span className='text-muted-foreground mt-0.5 block text-xs font-normal'>
            {isMarker ? formatDateTime(item.at) : formatTime(item.at)}
            {!isMarker &&
              item.putBack !== null &&
              ` · Put back by ${nameOf(item.putBack.by)}`}
          </span>
        </span>
        <ChevronRight className='text-muted-foreground size-4 shrink-0' />
      </Button>
    );
  };

  const openRow =
    openRowId === null
      ? null
      : (days
          .flatMap((day) => day.items)
          .find(
            (item): item is HistoryRow =>
              item.kind === 'row' && item.id === openRowId,
          ) ?? null);

  const isEmpty = isLoaded && entries.length === 0 && versions.length === 0;

  return (
    <Subview
      overlay
      title='History'
      onClose={onClose}
      headerAction={saveAction}
    >
      <div className='space-y-4 pb-6'>
        <p className='text-muted-foreground px-1 text-xs'>
          Changes to events, stays and rentals.
          {!isAdmin && ' Admins can save a version to look back on.'}
        </p>
        {failure !== null && (
          <div className='space-y-2'>
            <p className='text-destructive text-sm'>
              We couldn&apos;t load History just now.
            </p>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={() => {
                setFailure(null);
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </Button>
            <DebugDetails message={failure} />
          </div>
        )}
        {isEmpty && days.length === 0 && (
          <p className='text-muted-foreground px-1 text-sm'>
            No changes yet. Edits to the plan show up here.
          </p>
        )}
        {days.map((day, index) => {
          const content = (
            <div className='space-y-1'>{day.items.map(renderItem)}</div>
          );
          return (
            <section key={day.key} className='space-y-2'>
              <SectionDivider label={formatDate(day.dayStart)} />
              {day.items.length > LAZY_DAY_ITEMS ? (
                <LazyMount
                  eager={index === 0}
                  estimatedHeight={day.items.length * ESTIMATED_ITEM_HEIGHT}
                >
                  {content}
                </LazyMount>
              ) : (
                content
              )}
            </section>
          );
        })}
        {!isLoaded && failure === null && (
          <div
            className='flex items-center justify-center py-6'
            role='status'
            aria-label='Loading History'
          >
            <span
              aria-hidden='true'
              className='border-foreground/20 border-t-accent size-6 animate-spin rounded-full border-2'
            />
          </div>
        )}
        {hasMore && (
          <div ref={sentinelRef} aria-hidden='true' className='h-px' />
        )}
      </div>
      {openRow !== null && (
        <HistoryRowSheet
          row={openRow}
          trip={trip}
          entries={entries}
          versions={versions}
          currentUserId={currentUserId}
          nameOf={nameOf}
          onOpenVersion={(marker) => {
            setOpenRowId(null);
            setOpenMarker(marker);
          }}
          onClose={() => setOpenRowId(null)}
        />
      )}
      {openMarker !== null && (
        <PlanAtSheet
          key={openMarker.id}
          trip={trip}
          marker={openMarker}
          canRestore={isAdmin}
          onClose={() => setOpenMarker(null)}
        />
      )}
      {isSaveOpen && (
        <SaveVersionSheet
          trip={trip}
          currentUserId={currentUserId}
          onClose={() => setIsSaveOpen(false)}
        />
      )}
    </Subview>
  );
}

export default HistoryScreen;
