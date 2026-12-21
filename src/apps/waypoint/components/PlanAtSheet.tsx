import { useEffect, useState } from 'react';
import { useStore } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import InlineNotice from '@/components/InlineNotice';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import type { RootState } from '@/store';
import { getErrorMessage } from '@/utils';
import {
  getDayCount,
  getDayLabel,
  getLocalDayIndex,
} from '@/utils/dateRangeUtils';
import {
  formatClockTime,
  formatDateTime,
  formatTime,
} from '@/utils/formatUtils';
import {
  PART_OF_DAY_SORT_TIME,
  TIME_BLOCK_LABELS,
} from '@apps/waypoint/constants';
import {
  describeRestoreEffect,
  describeRestoreLinked,
  describeRestoreKept,
  restoreTripVersion,
  type RestoreResult,
} from '@apps/waypoint/store/actions/restoreActions';
import { getTripHistorySince } from '@apps/waypoint/store/listeners/historyListeners';
import type { TimeBlock, TrackedValue, TripSpace } from '@apps/waypoint/types';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import type { HistoryMarker } from '@apps/waypoint/utils/historyRows';
import {
  planAt,
  toPlanItems,
  type PlanItem,
} from '@apps/waypoint/utils/planAt';

interface PlanAtSheetProps {
  trip: TripSpace;
  marker: HistoryMarker;
  canRestore: boolean;
  onClose: () => void;
}

type Restore =
  | { step: 'idle' }
  | { step: 'checking' }
  | { step: 'confirm'; result: RestoreResult }
  | { step: 'restoring'; result: RestoreResult }
  | { step: 'failed'; message: string; raw: string };

const LEFT_ALONE = 'Travel info, the checklist and money stay as they are.';

type Load =
  | { status: 'loading' }
  | { status: 'ready'; items: PlanItem[] }
  | { status: 'failed'; plain: string; raw: string };

interface PlanLine {
  key: string;
  sortTime: string;
  text: string;
}

const asText = (value: TrackedValue | undefined) =>
  typeof value === 'string' && value !== '' ? value : null;

const asNumber = (value: TrackedValue | undefined) =>
  typeof value === 'number' ? value : null;

const toLine = (
  id: string,
  sortTime: string | null,
  time: string | null,
  text: string,
): PlanLine => ({
  key: id,
  sortTime: sortTime ?? '99:99',
  text: time === null ? text : `${time} · ${text}`,
});

const toClock = (time: string | null) =>
  time === null ? null : formatClockTime(time);

/** Each item with the day it sits on; undated events come last under their own heading. */
const toDayLines = (
  item: PlanItem,
  trip: TripSpace,
): { dayIndex: number | null; line: PlanLine }[] => {
  const { fields, itemId, itemKind } = item;
  if (itemKind === 'TRAVEL') return [];
  if (itemKind === 'STAY') {
    const name = asText(fields.name) ?? 'Stay';
    const inTime = asText(fields.checkInTime);
    const outTime = asText(fields.checkOutTime);
    return [
      {
        dayIndex: asNumber(fields.checkInDayIndex),
        line: toLine(
          `${itemId}-in`,
          inTime,
          toClock(inTime),
          `Check in at ${name}`,
        ),
      },
      {
        dayIndex: asNumber(fields.checkOutDayIndex),
        line: toLine(
          `${itemId}-out`,
          outTime,
          toClock(outTime),
          `Check out of ${name}`,
        ),
      },
    ];
  }
  if (itemKind === 'RENTAL') {
    const name = asText(fields.name) ?? 'Rental';
    const pickup = asText(fields.pickupTime);
    const back = asText(fields.returnTime);
    return [
      {
        dayIndex: asNumber(fields.pickupDayIndex),
        line: toLine(
          `${itemId}-pick`,
          pickup,
          toClock(pickup),
          `Pick up ${name}`,
        ),
      },
      {
        dayIndex: asNumber(fields.returnDayIndex),
        line: toLine(`${itemId}-back`, back, toClock(back), `Return ${name}`),
      },
    ];
  }
  if (fields.isArchived === true) return [];
  const title = formatEventTitle({
    title: asText(fields.title) ?? 'Untitled',
    isPlaceholder: fields.isPlaceholder === true,
  });
  const startAt = asNumber(fields.startAt);
  const startTime = asText(fields.startTime);
  const part = asText(fields.partOfDay);
  const dayIndex =
    asNumber(fields.dayIndex) ??
    (startAt === null ? null : getLocalDayIndex(trip.startDate, startAt));
  const time =
    startTime !== null
      ? formatClockTime(startTime)
      : part !== null
        ? (TIME_BLOCK_LABELS[part as TimeBlock] ?? null)
        : startAt !== null
          ? formatTime(startAt)
          : null;
  const sortTime =
    startTime ?? PART_OF_DAY_SORT_TIME[part as TimeBlock] ?? null;
  return [{ dayIndex, line: toLine(itemId, sortTime, time, title) }];
};

const toDays = (items: PlanItem[], trip: TripSpace) => {
  const byDay = items
    .flatMap((item) => toDayLines(item, trip))
    .reduce<Record<string, PlanLine[]>>((found, { dayIndex, line }) => {
      const key = String(dayIndex ?? 'none');
      return { ...found, [key]: [...(found[key] ?? []), line] };
    }, {});
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  return Object.entries(byDay)
    .map(([key, lines]) => ({
      key,
      sortDay: key === 'none' ? Number.MAX_SAFE_INTEGER : Number(key),
      label:
        key === 'none'
          ? 'Not on a day yet'
          : getDayLabel(trip.startDate, Number(key), dayCount),
      lines: [...lines].sort((a, b) => a.sortTime.localeCompare(b.sortTime)),
    }))
    .sort((a, b) => a.sortDay - b.sortDay);
};

function PlanAtSheet({ trip, marker, canRestore, onClose }: PlanAtSheetProps) {
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [restore, setRestore] = useState<Restore>({ step: 'idle' });

  useEffect(() => {
    let isCurrent = true;
    const run = async () => {
      try {
        const entries = await getTripHistorySince(trip.id, marker.at);
        const { waypoint } = store.getState();
        const isLoaded =
          waypoint.events.tripId === trip.id &&
          waypoint.stays.tripId === trip.id &&
          waypoint.rentals.tripId === trip.id;
        if (!isLoaded)
          throw new Error('The plan is not loaded for this trip yet');
        const items = planAt(
          toPlanItems({
            events: waypoint.events.items.map((item) => ({ ...item })),
            stays: waypoint.stays.items.map((item) => ({ ...item })),
            rentals: waypoint.rentals.items.map((item) => ({ ...item })),
          }),
          entries,
          marker.at,
        );
        if (isCurrent) setLoad({ status: 'ready', items });
      } catch (error) {
        if (isCurrent) {
          setLoad({
            status: 'failed',
            plain: getErrorMessage(
              error,
              "We couldn't work out how the plan looked.",
            ),
            raw: error instanceof Error ? error.message : String(error),
          });
        }
      }
    };
    void run();
    return () => {
      isCurrent = false;
    };
  }, [store, trip.id, marker.at]);

  const days = load.status === 'ready' ? toDays(load.items, trip) : [];

  const handleCheck = async () => {
    setRestore({ step: 'checking' });
    const outcome = await restoreTripVersion({
      tripId: trip.id,
      at: marker.at,
      dryRun: true,
      name: null,
      latestAt: null,
    });
    setRestore(
      outcome.kind === 'done'
        ? { step: 'confirm', result: outcome.result }
        : { step: 'failed', message: outcome.message, raw: outcome.raw },
    );
  };

  const handleRestore = async (checked: RestoreResult) => {
    setRestore({ step: 'restoring', result: checked });
    const outcome = await restoreTripVersion({
      tripId: trip.id,
      at: marker.at,
      dryRun: false,
      name: marker.markerKind === 'BEFORE_RESTORE' ? null : marker.name,
      latestAt: null,
    });
    if (outcome.kind === 'failed') {
      setRestore({
        step: 'failed',
        message: outcome.message,
        raw: outcome.raw,
      });
      return;
    }
    onClose();
    const { versionAt, batchAt, remindersSynced } = outcome.result;
    const description = remindersSynced
      ? undefined
      : "Reminders didn't update yet. They catch up the next time this trip changes.";
    if (versionAt === null || batchAt === null) {
      addToast({
        title: `Restored ${marker.name}`,
        description,
        type: 'success',
      });
      return;
    }
    const handleUndoRestore = async () => {
      const undone = await restoreTripVersion({
        tripId: trip.id,
        at: versionAt,
        dryRun: false,
        name: null,
        latestAt: batchAt,
      });
      if (undone.kind === 'failed') {
        addToast({
          title: "Couldn't undo the restore",
          description: undone.message,
          type: 'error',
        });
      }
    };
    addToast({
      title: `Restored ${marker.name}`,
      description,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: 'Undo', onClick: () => void handleUndoRestore() },
    });
  };

  const checked =
    restore.step === 'confirm' || restore.step === 'restoring'
      ? restore.result
      : null;
  const effect =
    checked === null ? null : describeRestoreEffect(checked.counts);
  const linked =
    checked === null ? null : describeRestoreLinked(checked.counts);

  const footer = canRestore ? (
    <div className='space-y-2'>
      {checked !== null && (
        <div className='space-y-1.5 text-sm [overflow-wrap:anywhere]'>
          {effect === null ? (
            <InlineNotice tone='info'>
              The plan already matches this version.
            </InlineNotice>
          ) : (
            <p>
              {effect}{' '}
              <span className='text-muted-foreground'>
                {[
                  ...describeRestoreKept(checked.counts),
                  'Today’s plan is saved first.',
                ].join(' ')}
              </span>
            </p>
          )}
          {linked !== null && (
            <InlineNotice tone='warning'>{linked}</InlineNotice>
          )}
        </div>
      )}
      {restore.step === 'failed' && (
        <div className='space-y-1'>
          <p className='text-destructive text-sm'>{restore.message}</p>
          <DebugDetails message={restore.raw} />
        </div>
      )}
      {checked === null ? (
        <>
          <Button
            type='button'
            size='lg'
            className='w-full'
            disabled={restore.step === 'checking'}
            onClick={() => void handleCheck()}
          >
            {restore.step === 'checking'
              ? 'Checking what changes…'
              : 'Restore this version'}
          </Button>
          <p className='text-muted-foreground text-sm'>{LEFT_ALONE}</p>
        </>
      ) : (
        <div className='flex gap-2'>
          <Button
            type='button'
            size='lg'
            variant='outline'
            className='flex-1'
            disabled={restore.step === 'restoring'}
            onClick={() => setRestore({ step: 'idle' })}
          >
            {effect === null ? 'Got it' : 'Cancel'}
          </Button>
          {effect !== null && (
            <Button
              type='button'
              size='lg'
              className='flex-1'
              disabled={restore.step === 'restoring'}
              onClick={() => void handleRestore(checked)}
            >
              {restore.step === 'restoring' ? 'Restoring…' : 'Restore'}
            </Button>
          )}
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <DetailSheet isOpen onClose={onClose} title={marker.name} footer={footer}>
      <div className='space-y-4 pb-2'>
        <p className='text-muted-foreground text-sm'>
          How the plan looked on {formatDateTime(marker.at)}.
        </p>
        {load.status === 'loading' && (
          <div
            className='flex items-center justify-center gap-3 py-8'
            role='status'
          >
            <span
              aria-hidden='true'
              className='border-foreground/20 border-t-accent size-6 animate-spin rounded-full border-2'
            />
            <span className='text-muted-foreground text-sm'>Looking back…</span>
          </div>
        )}
        {load.status === 'failed' && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{load.plain}</p>
            <DebugDetails message={load.raw} />
          </div>
        )}
        {load.status === 'ready' && days.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            Nothing was planned yet.
          </p>
        )}
        {days.map((day) => (
          <section key={day.key} className='space-y-1.5'>
            <h3 className='text-sm font-semibold'>{day.label}</h3>
            <ul className='space-y-1'>
              {day.lines.map((line) => (
                <li key={line.key} className='text-sm [overflow-wrap:anywhere]'>
                  {line.text}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </DetailSheet>
  );
}

export default PlanAtSheet;
