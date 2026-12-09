import { useState } from 'react';
import { useStore } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ArrowUpDown, Clock, Ellipsis, Pencil, Plus, Scissors, Trash2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoveChoices from '@/components/MoveChoices';
import ReorderList from '@/components/ReorderList';
import { useAppDispatch, type RootState } from '@/store';
import { formatClockTime } from '@/utils/formatUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { getMapNavigationUrl, openMapNavigation } from '@/utils/mapUrlUtils';
import { waitUntil } from '@/utils/waitUntil';
import EventPeopleLine from '@apps/waypoint/components/EventPeopleLine';
import { formatOutingSpan, formatStopCount } from '@apps/waypoint/utils/outingFormat';
import OutingNameSheet from '@apps/waypoint/components/OutingNameSheet';
import OutingSpanSheet from '@apps/waypoint/components/OutingSpanSheet';
import {
  addOutingStop,
  convertLegacyOuting,
  deleteOuting,
  renameOuting,
  reorderOutingStops,
  setOutingSpan,
  splitOuting,
} from '@apps/waypoint/store/actions/eventActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getOutingAttendees, reorderStopIds, type Outing } from '@apps/waypoint/utils/eventGroups';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';

type View = 'main' | 'order' | 'more';
type Asking = 'rename' | 'stop' | 'span' | null;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

interface OutingSheetProps {
  trip: TripSpace;
  currentUserId: string;
  outing: Outing;
  /** Whether the person may change the plan; everyone else reads it. */
  canEdit: boolean;
  onClose: () => void;
  onOpenStop: (stop: TimelineEvent) => void;
  /** A legacy outing became a real one, so the sheet follows it under its new key. */
  onConverted: (outingId: string) => void;
}

/** An outing's stops in order, with its name and span; the people who can change the plan rename it, reorder and add stops. */
function OutingSheet({ trip, currentUserId, outing, canEdit, onClose, onOpenStop, onConverted }: OutingSheetProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [view, setView] = useState<View>('main');
  const [asking, setAsking] = useState<Asking>(null);
  const [isBusy, setIsBusy] = useState(false);

  const { stops } = outing;
  const stopLocation = (stop: TimelineEvent) => getEventNavigationLocation(stop);
  const navStop = stops.find((stop) => getMapNavigationUrl(stopLocation(stop)) !== null) ?? null;
  const isAddInFooter = canEdit && navStop === null;
  const span = formatOutingSpan(outing.startTime, outing.endTime);
  const weekday = outing.dayIndex === null ? null : WEEKDAY_FORMAT.format(new Date(trip.startDate + outing.dayIndex * 86_400_000));
  const people = {
    ...(outing.parent ?? stops[0]),
    ...getOutingAttendees(stops, Object.keys(trip.members)),
  } as TimelineEvent;

  const ensureParent = async () => {
    if (outing.parent) {
      return outing.parent.id;
    }
    const parentId = await dispatch(convertLegacyOuting({ tripId: trip.id, outing })).unwrap();
    await waitUntil(() => store.getState().waypoint.events.items.some((event) => event.id === parentId));
    onConverted(parentId);
    return parentId;
  };

  const fail = (title: string, error: unknown) =>
    addToast({ title, description: getErrorMessage(error, 'Please try again.'), type: 'error' });

  const move = (stopId: string, toIndex: number) => {
    const stopIds = reorderStopIds(
      stops.map((stop) => stop.id),
      stopId,
      toIndex,
    );
    void ensureParent()
      .then((outingId) => dispatch(reorderOutingStops({ tripId: trip.id, outingId, stopIds })).unwrap())
      .catch((error: unknown) => fail('Unable to move that stop', error));
  };

  const split = async () => {
    setIsBusy(true);
    try {
      const outingId = await ensureParent();
      await dispatch(splitOuting({ tripId: trip.id, outingId })).unwrap();
      addToast({ title: `Split ${outing.name} into ${stops.length} events`, type: 'success' });
      onClose();
    } catch (error) {
      fail('Unable to split that', error);
      setIsBusy(false);
    }
  };

  const remove = async () => {
    const isConfirmed = await confirm({
      title: `Delete ${outing.name}?`,
      message: `This deletes the outing and its ${formatStopCount(stops.length).toLowerCase()}.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!isConfirmed) {
      return;
    }
    setIsBusy(true);
    try {
      const outingId = await ensureParent();
      await dispatch(deleteOuting({ tripId: trip.id, outingId })).unwrap();
      addToast({ title: `Deleted ${outing.name}`, type: 'success' });
      onClose();
    } catch (error) {
      fail('Unable to delete that', error);
      setIsBusy(false);
    }
  };

  const openAddStop = () => setAsking('stop');

  const footer = navStop ? (
    <ModalFooterActions
      rightActions={
        <Button type='button' className='min-w-0' onClick={() => openMapNavigation(stopLocation(navStop))}>
          <span className='truncate'>Navigate to {navStop.locationName ?? navStop.title}</span>
        </Button>
      }
    />
  ) : isAddInFooter ? (
    <ModalFooterActions
      rightActions={
        <Button type='button' onClick={openAddStop}>
          Add a stop
        </Button>
      }
    />
  ) : undefined;

  const renderStop = (stop: TimelineEvent) => (
    <span className='flex min-w-0 items-baseline gap-3'>
      <span className='text-muted-foreground w-[4.5rem] shrink-0 text-xs'>
        {stop.startTime ? formatClockTime(stop.startTime) : ''}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate font-medium'>{formatEventTitle(stop)}</span>
        {stop.locationName && stop.locationName.trim().toLowerCase() !== stop.title.trim().toLowerCase() && <span className='text-muted-foreground block truncate text-sm'>{stop.locationName}</span>}
      </span>
    </span>
  );

  const renderMain = () => (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <p className='text-muted-foreground text-sm'>{[weekday, span].filter(Boolean).join(' · ')}</p>
        <EventPeopleLine trip={trip} event={people} currentUserId={currentUserId} isDetailed />
      </div>
      {stops.length > 0 ? (
        <ReorderList
          groups={[{ id: 'stops', label: null, items: stops, isOrdered: canEdit && stops.length > 1 }]}
          handleLabel='Reorder stop'
          getItemLabel={(stop) => stop.title}
          renderRow={renderStop}
          onMove={({ itemId, toIndex }) => move(itemId, toIndex)}
          onOpen={canEdit ? onOpenStop : undefined}
        />
      ) : (
        <p className='text-muted-foreground text-sm'>
          {canEdit ? 'Nothing here yet. Add the first stop.' : 'No stops yet.'}
        </p>
      )}
      {canEdit && !isAddInFooter && (
        <ActionRow icon={<Plus />} label='Add a stop' onClick={openAddStop} />
      )}
      {canEdit && (
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<Clock />}
            label='Change time'
            subtitle={span}
            onClick={() => setAsking('span')}
          />
          {stops.length > 1 && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ArrowUpDown />}
              label='Change the order'
              subtitle='Move a stop up or down'
              onClick={() => setView('order')}
            />
          )}
          <ActionRow
            isGrouped
            hasChevron
            icon={<Ellipsis />}
            label='More'
            subtitle='Split into events, delete'
            onClick={() => setView('more')}
          />
        </ActionGroup>
      )}
    </div>
  );

  const renderOrder = () => (
    <div className='space-y-4'>
      <BackHeading onBack={() => setView('main')} title='Order of stops' />
      <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
        {stops.map((stop, index) => (
          <li key={stop.id} className='space-y-2 px-3 py-3'>
            {renderStop(stop)}
            <MoveChoices
              isCompact
              itemNoun={stop.title}
              onMoveUp={index > 0 ? () => move(stop.id, index - 1) : undefined}
              onMoveDown={index < stops.length - 1 ? () => move(stop.id, index + 1) : undefined}
            />
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMore = () => (
    <div className='space-y-4'>
      <BackLink onBack={() => setView('main')} />
      <ActionGroup>
        <ActionRow
          isGrouped
          icon={<Scissors />}
          label='Split into events'
          subtitle='Each stop stays on the timeline by itself'
          isDisabled={isBusy}
          onClick={() => void split()}
        />
        <ActionRow
          isGrouped
          isDestructive
          icon={<Trash2 />}
          label='Delete outing'
          subtitle={`Deletes ${formatStopCount(stops.length).toLowerCase()} too`}
          isDisabled={isBusy}
          onClick={() => void remove()}
        />
      </ActionGroup>
    </div>
  );

  return (
    <>
      <DetailSheet
        isOpen
        onClose={onClose}
        title={outing.name}
        viewKey={view}
        footer={view === 'main' ? footer : undefined}
        actions={
          canEdit ? (
            <Button
              type='button'
              variant='tertiary'
              size='icon'
              aria-label='Rename outing'
              title='Rename outing'
              className='text-foreground! size-10 min-w-10 shrink-0 p-0'
              onClick={() => setAsking('rename')}
            >
              <Pencil className='size-4' aria-hidden='true' />
            </Button>
          ) : undefined
        }
      >
        {view === 'order' ? renderOrder() : view === 'more' ? renderMore() : renderMain()}
      </DetailSheet>
      {asking === 'rename' && (
        <OutingNameSheet
          title='Rename outing'
          submitLabel='Save'
          initialName={outing.name}
          onClose={() => setAsking(null)}
          onSubmit={async (name) => {
            const outingId = await ensureParent();
            await dispatch(renameOuting({ tripId: trip.id, outingId, name })).unwrap();
            setAsking(null);
          }}
        />
      )}
      {asking === 'stop' && (
        <OutingNameSheet
          hasTime
          title='Add a stop'
          submitLabel='Add'
          question='What’s the stop?'
          placeholder='Heard Museum'
          onClose={() => setAsking(null)}
          onSubmit={async (title, startTime) => {
            const outingId = await ensureParent();
            await dispatch(addOutingStop({ tripId: trip.id, outingId, title, startTime })).unwrap();
            setAsking(null);
          }}
        />
      )}
      {asking === 'span' && (
        <OutingSpanSheet
          startTime={outing.startTime}
          endTime={outing.endTime}
          onClose={() => setAsking(null)}
          onSubmit={async (startTime, endTime) => {
            const outingId = await ensureParent();
            await dispatch(
              setOutingSpan({ tripId: trip.id, outingId, dayIndex: outing.dayIndex, startTime, endTime }),
            ).unwrap();
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

export default OutingSheet;
