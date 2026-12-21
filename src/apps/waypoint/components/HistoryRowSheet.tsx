import { useMemo, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import InlineNotice from '@/components/InlineNotice';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, useAppSelector } from '@/store';
import { formatDateTime, formatTime } from '@/utils/formatUtils';
import { restoreTripVersion } from '@apps/waypoint/store/actions/restoreActions';
import {
  applyUndo,
  getRemovalWay,
} from '@apps/waypoint/store/actions/undoActions';
import type {
  TrackedValue,
  TripHistoryEntry,
  TripSpace,
  TripVersion,
} from '@apps/waypoint/types';
import {
  describeChange,
  describeFieldChanges,
  describeRow,
  describeUndoItem,
  type HistoryMarker,
  type HistoryRow,
} from '@apps/waypoint/utils/historyRows';
import { pickTracked } from '@apps/waypoint/utils/planAt';
import {
  canChangeEvent,
  canEditExistingItem,
  isTripAdmin,
} from '@apps/waypoint/utils/roleGuards';
import {
  canPutBack,
  canUndo,
  itemKey,
  type CurrentItems,
  type UndoItemPlan,
  type UndoPlan,
} from '@apps/waypoint/utils/undo';

interface HistoryRowSheetProps {
  row: HistoryRow;
  trip: TripSpace;
  entries: TripHistoryEntry[];
  versions: TripVersion[];
  currentUserId: string;
  nameOf: (uid: string) => string;
  onOpenVersion: (marker: HistoryMarker) => void;
  onClose: () => void;
}

const SHOWN_AT_FIRST = 8;
const EFFECTS_SHOWN = 3;

interface UndoView {
  /** Why it can or can't be undone, or what else it takes back. */
  line: string | null;
  label: string | null;
  /** The label for the narrowest phones, where the full one would wrap. */
  shortLabel?: string;
  plan: UndoPlan | null;
  batchKind: 'UNDO' | 'REDO';
  /** The line says why it can't be undone, so it is drawn as a notice. */
  isRefusal: boolean;
  /** The effects say something the rows above don't: a single item, a reach past the row, a removal. */
  showsEffects: boolean;
}

const asRow = (entry: TripHistoryEntry): HistoryRow => ({
  kind: 'row',
  id: entry.id,
  at: entry.at,
  by: entry.by,
  batchKind: null,
  entries: [entry],
  undone: null,
  putBack: null,
  restoredName: null,
});

const plural = (count: number, one: string, many: string) =>
  count === 1 ? one : many;

const hasRemoval = (plan: UndoPlan) =>
  plan.items.some((item) => item.write === 'REMOVE');

const getUndoView = (
  row: HistoryRow,
  entries: TripHistoryEntry[],
  current: CurrentItems,
  trip: TripSpace,
  nameOf: (uid: string) => string,
): UndoView => {
  const none = (line: string | null, isRefusal = true): UndoView => ({
    line,
    label: null,
    plan: null,
    batchKind: 'UNDO',
    isRefusal,
    showsEffects: false,
  });
  if (row.batchKind === 'UNDO') {
    if (row.putBack !== null) {
      return none(
        `Put back by ${nameOf(row.putBack.by)} at ${formatTime(row.putBack.at)}.`,
        false,
      );
    }
    const status = canPutBack(row, entries, current);
    if (status.kind === 'gone')
      return none(
        `${status.title} was deleted since, so this can't be put back.`,
      );
    if (status.kind === 'changed') {
      return none(
        `Changed since by ${nameOf(status.by)} at ${formatTime(status.at)}, so this can't be put back.`,
      );
    }
    return status.plan.items.length === 0
      ? none('Everything here already reads as it did before the undo.', false)
      : {
          line: null,
          label: 'Put it back',
          plan: status.plan,
          batchKind: 'REDO',
          isRefusal: false,
          showsEffects: true,
        };
  }
  const status = canUndo(row, entries, current);
  if (status.kind === 'notHere') {
    return none(
      status.batchKind === 'SHIFT_DATES'
        ? "To undo this, change the trip's dates back."
        : 'To undo a restore, open the version saved just before it and restore that.',
    );
  }
  if (status.kind === 'deleted') {
    return none(
      status.count === 1
        ? `${status.title} was deleted, so it can't be brought back from here. Add it again from the timeline.`
        : `${status.count} items were deleted, so they can't be brought back from here. Add them again from the timeline.`,
    );
  }
  if (status.kind === 'blockedByDelete')
    return none(`${status.title} was deleted since, so this can't be undone.`);
  if (status.kind === 'already')
    return none(
      'Everything here already reads as it did before this change.',
      false,
    );
  if (status.kind === 'partial') {
    const [first, ...rest] = status.changedTitles;
    const changedCount = status.changedTitles.length;
    const changed =
      rest.length === 0 ? first : `${first} and ${rest.length} more`;
    const count = status.plan.items.length;
    return {
      line: `${changed} changed since, so ${plural(changedCount, 'it stays', 'they stay')} as ${plural(changedCount, 'it is', 'they are')}.`,
      label: `Undo the ${count} that ${plural(count, "hasn't", "haven't")} changed`,
      shortLabel: `Undo the ${count} unchanged`,
      plan: status.plan,
      batchKind: 'UNDO',
      isRefusal: false,
      showsEffects: hasRemoval(status.plan),
    };
  }
  if (status.kind === 'stacked') {
    const { later, otherItemCount } = status;
    const [only] = later;
    const after =
      later.length === 1
        ? `${nameOf(only.by)} ${describeChange(asRow(only), trip)} at ${formatTime(only.at)}, after this.`
        : `${later.length} later changes touched ${plural(row.entries.length, 'this', 'these')} after this.`;
    const others =
      otherItemCount > 0
        ? ` Undoing this also undoes their changes to ${otherItemCount} other ${plural(otherItemCount, 'item', 'items')}.`
        : '';
    return {
      line: `${after}${others}`,
      label: later.length === 1 ? 'Undo both' : `Undo all ${later.length + 1}`,
      plan: status.plan,
      batchKind: 'UNDO',
      isRefusal: false,
      showsEffects: true,
    };
  }
  const count = status.plan.items.length;
  return {
    line: null,
    label: count === 1 ? 'Undo this change' : `Undo these ${count}`,
    plan: status.plan,
    batchKind: 'UNDO',
    isRefusal: false,
    showsEffects: count === 1 || hasRemoval(status.plan),
  };
};

const describeEffect = (item: UndoItemPlan, trip: TripSpace) => {
  if (item.write !== 'REMOVE')
    return describeUndoItem({ ...item, write: item.write }, trip);
  const removal = getRemovalWay(trip, item.itemKind, item.itemId);
  if (removal.way === 'DELETE') return `${item.title} is taken out of the plan`;
  if (removal.reason === 'started')
    return `${item.title} is archived, since the trip has started`;
  return `${item.title} is archived, since ${removal.linkedCount === 1 ? 'a to-do or expense is' : `${removal.linkedCount} to-dos or expenses are`} linked to it`;
};

/** The plan that takes an undo back: each item to the fields it had just before. */
const toPutBackPlan = (plan: UndoPlan, relatedId: string): UndoPlan => ({
  relatedId,
  items: plan.items.flatMap((item): UndoItemPlan[] => {
    if (item.write === 'REMOVE') {
      return item.itemKind === 'EVENT'
        ? [
            {
              ...item,
              expected: { ...item.expected, isArchived: true },
              write: { isArchived: false },
            },
          ]
        : [];
    }
    const written = item.write;
    return [
      {
        ...item,
        expected: { ...item.expected, ...written },
        write: Object.fromEntries(
          Object.keys(written).map((field): [string, TrackedValue] => [
            field,
            item.expected[field] ?? null,
          ]),
        ),
      },
    ];
  }),
});

/** A restore is undone by restoring the version it saved just before, while nothing has changed since. */
interface RestoreUndo {
  line: string | null;
  at: number | null;
  saved: TripVersion | null;
}

const getRestoreUndo = (
  row: HistoryRow,
  entries: TripHistoryEntry[],
  versions: TripVersion[],
  isAdmin: boolean,
): RestoreUndo => {
  const saved =
    versions.find((version) => version.id === row.entries[0]?.relatedId) ??
    null;
  if (!isAdmin)
    return {
      line: 'Ask a trip Admin to undo this restore.',
      at: null,
      saved: null,
    };
  if (entries.some((entry) => entry.at > row.at)) {
    return {
      line: 'The plan changed since, so this can’t be undone here.',
      at: null,
      saved,
    };
  }
  if (saved === null)
    return {
      line: 'Open “Before restoring” in History and restore it to undo this.',
      at: null,
      saved,
    };
  return { line: null, at: saved.at, saved };
};

function HistoryRowSheet({
  row,
  trip,
  entries,
  versions,
  currentUserId,
  nameOf,
  onOpenVersion,
  onClose,
}: HistoryRowSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const events = useAppSelector((state) => state.waypoint.events.items);
  const stays = useAppSelector((state) => state.waypoint.stays.items);
  const rentals = useAppSelector((state) => state.waypoint.rentals.items);
  const travelInfo = useAppSelector((state) => state.waypoint.travelInfo.items);
  const isBatch = row.entries.length > 1;
  const [isShowingAll, setIsShowingAll] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const shown = isShowingAll
    ? row.entries
    : row.entries.slice(0, SHOWN_AT_FIRST);
  const hiddenCount = row.entries.length - shown.length;

  const current = useMemo<CurrentItems>(
    () =>
      new Map([
        ...events
          .filter((event) => event.tripId === trip.id)
          .map(
            (event) =>
              [
                itemKey({ itemKind: 'EVENT', itemId: event.id }),
                pickTracked('EVENT', { ...event }),
              ] as const,
          ),
        ...stays
          .filter((stay) => stay.tripId === trip.id)
          .map(
            (stay) =>
              [
                itemKey({ itemKind: 'STAY', itemId: stay.id }),
                pickTracked('STAY', { ...stay }),
              ] as const,
          ),
        ...rentals
          .filter((rental) => rental.tripId === trip.id)
          .map(
            (rental) =>
              [
                itemKey({ itemKind: 'RENTAL', itemId: rental.id }),
                pickTracked('RENTAL', { ...rental }),
              ] as const,
          ),
        ...travelInfo
          .filter((journey) => journey.tripId === trip.id)
          .map(
            (journey) =>
              [
                itemKey({ itemKind: 'TRAVEL', itemId: journey.id }),
                pickTracked('TRAVEL', { ...journey }),
              ] as const,
          ),
      ]),
    [events, stays, rentals, travelInfo, trip.id],
  );

  const view = getUndoView(row, entries, current, trip, nameOf);
  const restoreUndo =
    row.batchKind === 'RESTORE'
      ? getRestoreUndo(row, entries, versions, isTripAdmin(trip, currentUserId))
      : null;
  const { plan } = view;
  const isPutBack = view.batchKind === 'REDO';
  const canWrite =
    plan !== null &&
    plan.items.every((item) => {
      if (item.itemKind !== 'EVENT')
        return canEditExistingItem(trip, currentUserId);
      const event = events.find((candidate) => candidate.id === item.itemId);
      return event !== undefined && canChangeEvent(trip, currentUserId, event);
    });
  const effects = plan?.items.map((item) => describeEffect(item, trip)) ?? [];
  const effectsLine = [
    ...effects.slice(0, EFFECTS_SHOWN),
    ...(effects.length > EFFECTS_SHOWN
      ? [`and ${effects.length - EFFECTS_SHOWN} more`]
      : []),
  ].join('; ');

  const handleUndo = async (chosen: UndoPlan) => {
    setIsWorking(true);
    setFailure(null);
    const outcome = await applyUndo({
      trip,
      uid: currentUserId,
      plan: chosen,
      batchKind: view.batchKind,
      dispatch,
    });
    setIsWorking(false);
    if (outcome.kind === 'failed') {
      setFailure(outcome.message);
      return;
    }
    onClose();
    if (outcome.kind === 'deferred') return;
    if (isPutBack) {
      addToast({ title: 'Put back', type: 'success' });
      return;
    }
    const putBack = toPutBackPlan(chosen, outcome.batchId);
    addToast({
      title:
        chosen.items.length === 1
          ? `Undone: ${chosen.items[0].title}`
          : `Undone: ${chosen.items.length} items`,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      ...(putBack.items.length > 0 && {
        action: {
          label: 'Put it back',
          onClick: () => {
            void applyUndo({
              trip,
              uid: currentUserId,
              plan: putBack,
              batchKind: 'REDO',
              dispatch,
            }).then((result) => {
              if (result.kind === 'failed') {
                addToast({
                  title: "Couldn't put it back",
                  description: result.message,
                  type: 'error',
                });
              }
            });
          },
        },
      }),
    });
  };

  const handleUndoRestore = async (at: number) => {
    setIsWorking(true);
    setFailure(null);
    const outcome = await restoreTripVersion({
      tripId: trip.id,
      at,
      dryRun: false,
      name: null,
      latestAt: row.at,
    });
    setIsWorking(false);
    if (outcome.kind === 'failed') {
      setFailure(outcome.message);
      return;
    }
    onClose();
    addToast({ title: 'Restore undone', type: 'success' });
  };

  const restoreFooter =
    restoreUndo === null ? null : (
      <div className='space-y-2'>
        {restoreUndo.line !== null && (
          <InlineNotice tone='info'>{restoreUndo.line}</InlineNotice>
        )}
        {restoreUndo.at !== null && (
          <Button
            type='button'
            size='lg'
            variant='secondary'
            className='w-full'
            disabled={isWorking}
            onClick={() =>
              restoreUndo.at !== null && void handleUndoRestore(restoreUndo.at)
            }
          >
            {isWorking ? 'Working…' : 'Undo this restore'}
          </Button>
        )}
        {restoreUndo.at === null && restoreUndo.saved !== null && (
          <Button
            type='button'
            size='lg'
            variant='secondary'
            className='w-full'
            onClick={() => {
              if (restoreUndo.saved === null) return;
              onOpenVersion({
                kind: 'marker',
                id: `version-${restoreUndo.saved.id}`,
                at: restoreUndo.saved.at,
                name: restoreUndo.saved.name,
                markerKind: restoreUndo.saved.kind,
              });
            }}
          >
            Open the plan from before
          </Button>
        )}
        {failure !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{failure}</p>
            <DebugDetails message={failure} />
          </div>
        )}
      </div>
    );

  const footerLine =
    plan !== null && !canWrite
      ? `${view.line === null ? '' : `${view.line} `}Ask a trip Admin to ${isPutBack ? 'put it back' : 'undo it'}.`
      : view.line;
  const hasAction = plan !== null && canWrite && view.label !== null;
  const isNotice = view.isRefusal || (plan !== null && !canWrite);

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={describeRow(row, nameOf, trip)}
      footer={
        restoreFooter ??
        (footerLine !== null || hasAction ? (
          <div className='space-y-2'>
            {footerLine !== null &&
              (isNotice ? (
                <InlineNotice tone='info'>{footerLine}</InlineNotice>
              ) : (
                <p className='text-muted-foreground text-sm [overflow-wrap:anywhere]'>
                  {footerLine}
                </p>
              ))}
            {hasAction && (
              <Button
                type='button'
                size='lg'
                variant='secondary'
                className='w-full'
                disabled={isWorking}
                onClick={() => void handleUndo(plan)}
              >
                {isWorking ? (
                  'Working…'
                ) : view.shortLabel ? (
                  <span>
                    <span className='max-[359px]:hidden'>{view.label}</span>
                    <span className='min-[360px]:hidden'>
                      {view.shortLabel}
                    </span>
                  </span>
                ) : (
                  view.label
                )}
              </Button>
            )}
            {hasAction && view.showsEffects && effectsLine !== '' && (
              <p className='text-muted-foreground text-sm [overflow-wrap:anywhere]'>
                {effectsLine}.
              </p>
            )}
            {failure !== null && (
              <div className='space-y-1'>
                <p className='text-destructive text-sm'>{failure}</p>
                <DebugDetails message={failure} />
              </div>
            )}
          </div>
        ) : undefined)
      }
    >
      <div className='space-y-4 pb-2'>
        <p className='text-muted-foreground text-sm'>
          {nameOf(row.by)} · {formatDateTime(row.at)}
        </p>
        <div className='space-y-2'>
          <h3 className='text-sm font-semibold'>What changed</h3>
          <ul className='space-y-2'>
            {shown.map((entry) => (
              <li key={entry.id} className='text-sm [overflow-wrap:anywhere]'>
                {isBatch && (
                  <span className='font-medium'>{entry.itemTitle}: </span>
                )}
                {describeFieldChanges(entry, trip).join('. ')}
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='px-0!'
              onClick={() => setIsShowingAll(true)}
            >
              Show {hiddenCount} more
            </Button>
          )}
        </div>
      </div>
    </DetailSheet>
  );
}

export default HistoryRowSheet;
