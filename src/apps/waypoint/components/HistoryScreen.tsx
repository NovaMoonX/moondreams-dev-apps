import { useEffect, useMemo, useRef, useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { BookmarkPlus, ChevronRight } from 'lucide-react';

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
  type HistoryMarker,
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

const ROW_CLASS = 'h-auto w-full justify-between gap-3 px-0! py-3! text-left';
const MARKER_CLASS =
  'bg-primary/10 h-auto w-full justify-between gap-3 rounded-xl px-4! py-3! text-left';
const LAZY_DAY_ITEMS = 10;
const ESTIMATED_ITEM_HEIGHT = 60;

interface Loaded {
  since: number;
  entries: TripHistoryEntry[];
}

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
        description: `"${trimmed}" is in History now.`,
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
        <p className='text-muted-foreground text-sm'>
          Give today&apos;s plan a name so everyone can look back at how it was.
        </p>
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
  const [weeks, setWeeks] = useState(1);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [versions, setVersions] = useState<TripVersion[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<HistoryRow | null>(null);
  const [openMarker, setOpenMarker] = useState<HistoryMarker | null>(null);
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const since = now - weeks * HISTORY_WEEK_MS;
  const isLoaded = loaded?.since === since;
  const hasMore = since > trip.createdAt;
  const isAdmin = isTripAdmin(trip, currentUserId);

  useEffect(
    () =>
      startTripHistoryListener(
        trip.id,
        since,
        (entries) => {
          setFailure(null);
          setLoaded({ since, entries });
        },
        (error) => setFailure(error.message),
      ),
    [trip.id, since],
  );

  useEffect(() => startTripVersionsListener(trip.id, setVersions), [trip.id]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || !isLoaded) return undefined;
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) {
          setWeeks((count) => count + 1);
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoaded]);

  const entries = useMemo(() => loaded?.entries ?? [], [loaded]);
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
        since: loaded?.since ?? since,
      }),
    [entries, versions, trip, now, loaded, since],
  );

  const saveAction = isAdmin ? (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      aria-label='Save this version'
      className="relative gap-1.5 before:absolute before:-inset-1.5 before:content-[''] max-sm:size-9 max-sm:px-0!"
      onClick={() => setIsSaveOpen(true)}
    >
      <BookmarkPlus className='size-4' />
      <span className='max-sm:sr-only'>Save this version</span>
    </Button>
  ) : undefined;

  const renderItem = (item: (typeof days)[number]['items'][number]) =>
    item.kind === 'marker' ? (
      <Button
        key={item.id}
        type='button'
        variant='tertiary'
        className={MARKER_CLASS}
        onClick={() => setOpenMarker(item)}
      >
        <span className='min-w-0 flex-1 text-left'>
          <span className='block font-medium [overflow-wrap:anywhere]'>
            {item.name}
          </span>
          <span className='text-muted-foreground block text-xs font-normal'>
            {formatDateTime(item.at)}
          </span>
        </span>
        <ChevronRight className='text-muted-foreground size-4 shrink-0' />
      </Button>
    ) : (
      <Button
        key={item.id}
        type='button'
        variant='tertiary'
        className={ROW_CLASS}
        onClick={() => setOpenRow(item)}
      >
        <span className='min-w-0 flex-1 text-left'>
          <span className='block text-sm font-normal [overflow-wrap:anywhere]'>
            {describeRow(item, nameOf, trip)}
          </span>
          <span className='text-muted-foreground block text-xs font-normal'>
            {formatTime(item.at)}
          </span>
        </span>
        <ChevronRight className='text-muted-foreground size-4 shrink-0' />
      </Button>
    );

  const isEmpty = isLoaded && entries.length === 0 && versions.length === 0;

  return (
    <Subview
      overlay
      title='History'
      onClose={onClose}
      headerAction={saveAction}
    >
      <div className='space-y-4 pb-6'>
        {failure !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>
              We couldn&apos;t load History just now.
            </p>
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
          nameOf={nameOf}
          onClose={() => setOpenRow(null)}
        />
      )}
      {openMarker !== null && (
        <PlanAtSheet
          key={openMarker.id}
          trip={trip}
          marker={openMarker}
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
