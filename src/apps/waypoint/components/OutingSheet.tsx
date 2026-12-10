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
import MoveChoices from '@/components/MoveChoices';
import ReorderList from '@/components/ReorderList';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useOpenInMaps } from '@apps/waypoint/hooks/useOpenInMaps';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, type RootState } from '@/store';
import { formatClockTime } from '@/utils/formatUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { canCreateItem } from '@apps/waypoint/utils/roleGuards';
import { getMapNavigationUrl } from '@/utils/mapUrlUtils';
import { waitUntil } from '@/utils/waitUntil';
import { formatOutingSpan, formatStopCount } from '@apps/waypoint/utils/outingFormat';
import OutingNameSheet from '@apps/waypoint/components/OutingNameSheet';
import OutingSpanSheet from '@apps/waypoint/components/OutingSpanSheet';
import {
  addOutingStop,
  convertLegacyOuting,
  deleteLegacyOuting,
  deleteOuting,
  makeOuting,
  renameOuting,
  reorderOutingStops,
  setOutingSpan,
  splitLegacyOuting,
  splitOuting,
} from '@apps/waypoint/store/actions/eventActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { getOutingAttendees, reorderStopIds, type Outing } from '@apps/waypoint/utils/eventGroups';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';

type View = 'main' | 'order' | 'more';
type Asking = 'rename' | 'stop' | 'span' | null;

const MAX_NAMED = 3;
const normalise = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

interface OutingSheetProps {
  trip: TripSpace;
  currentUserId: string;
  outing: Outing;
  canEdit: boolean;
  onClose: () => void;
  onOpenStop: (stop: TimelineEvent) => void;
  onConverted: (outingId: string) => void;
}

function OutingSheet({ trip, currentUserId, outing, canEdit: canEditTrip, onClose, onOpenStop, onConverted }: OutingSheetProps) {
  const { navigate } = useOpenInMaps();
  // Editing a legacy outing first converts it into a parent, which only someone who may create items can do.
  const canEdit = canEditTrip && (outing.parent !== null || canCreateItem(trip, currentUserId));
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const [view, setView] = useState<View>('main');
  const [asking, setAsking] = useState<Asking>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [conversions] = useState(() => new Map<string, Promise<string>>());

  const { stops } = outing;
  const stopLocation = (stop: TimelineEvent) => getEventNavigationLocation(stop);
  const navStop = stops.find((stop) => getMapNavigationUrl(stopLocation(stop)) !== null) ?? null;
  const isAddInFooter = canEdit && navStop === null;
  const span = formatOutingSpan(outing.startTime, outing.endTime);
  const weekday = outing.dayIndex === null ? null : WEEKDAY_FORMAT.format(new Date(trip.startDate + outing.dayIndex * 86_400_000));
  const memberIds = Object.keys(trip.members);
  const attendees = getOutingAttendees(stops, memberIds);
  const attendeeIds = getEventAttendeeIds(attendees, memberIds);
  const users = useUserInfo(attendeeIds)?.map ?? {};
  const names = [...attendeeIds.filter((uid) => uid !== currentUserId), ...attendeeIds.filter((uid) => uid === currentUserId)].map(
    (uid) => (uid === currentUserId ? 'you' : users[uid]?.displayName?.trim().split(/\s+/)[0] || 'a trip member'),
  );
  const peopleWords =
    attendees.attendeeTargetType !== 'SPECIFIC_MEMBERS'
      ? 'Everyone'
      : names.length <= MAX_NAMED
        ? names.join(', ')
        : `${names.slice(0, MAX_NAMED - 1).join(', ')} and ${names.length - (MAX_NAMED - 1)} more`;
  const metaLine = [weekday, span, peopleWords].filter(Boolean).join(' · ');

  const convert = async () => {
    const parentId = await dispatch(convertLegacyOuting({ tripId: trip.id, outing })).unwrap();
    const isShown = await waitUntil(() => store.getState().waypoint.events.items.some((event) => event.id === parentId));
    if (!isShown) {
      throw new Error('Still saving. Try again in a moment.');
    }
    onConverted(parentId);
    return parentId;
  };

  const ensureParent = () => {
    if (outing.parent) {
      return Promise.resolve(outing.parent.id);
    }
    const inFlight = conversions.get(outing.key);
    if (inFlight) {
      return inFlight;
    }
    const promise = convert().catch((error: unknown) => {
      conversions.delete(outing.key);
      throw error;
    });
    conversions.set(outing.key, promise);
    return promise;
  };

  const fail = (title: string, error: unknown) =>
    addToast({ title, description: getErrorMessage(error, 'Please try again.'), type: 'error' });

  const move = (stopId: string, toIndex: number) => {
    const stopIds = reorderStopIds(
      stops.map((stop) => stop.id),
      stopId,
      toIndex,
    );
    if (isBusy) {
      return;
    }
    setIsBusy(true);
    void ensureParent()
      .then((outingId) => dispatch(reorderOutingStops({ tripId: trip.id, outingId, stopIds })).unwrap())
      .catch((error: unknown) => fail('Unable to move that stop', error))
      .finally(() => setIsBusy(false));
  };

  const split = async () => {
    setIsBusy(true);
    try {
      if (outing.parent) {
        await dispatch(splitOuting({ tripId: trip.id, outingId: outing.parent.id })).unwrap();
      } else {
        await dispatch(splitLegacyOuting({ tripId: trip.id, outing })).unwrap();
      }
      addToast({
        title: `Split ${outing.name} into ${stops.length} events`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void dispatch(
              makeOuting({
                tripId: trip.id,
                name: outing.name,
                dayIndex: outing.dayIndex,
                startTime: outing.startTime,
                endTime: outing.endTime,
                stopIds: stops.map((stop) => stop.id),
              }),
            )
              .unwrap()
              .catch((error: unknown) => fail('Unable to undo that', error));
          },
        },
      });
      onClose();
    } catch (error) {
      fail('Unable to split that', error);
      setIsBusy(false);
    }
  };

  const remove = async () => {
    const isConfirmed = await confirm({
      title: `Delete ${outing.name}?`,
      message:
        stops.length === 0
          ? 'This deletes the outing.'
          : `This deletes the outing and its ${formatStopCount(stops.length).toLowerCase()}.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!isConfirmed) {
      return;
    }
    setIsBusy(true);
    try {
      if (outing.parent) {
        await dispatch(deleteOuting({ tripId: trip.id, outingId: outing.parent.id })).unwrap();
      } else {
        await dispatch(deleteLegacyOuting({ tripId: trip.id, outing })).unwrap();
      }
      addToast({ title: `Deleted ${outing.name}`, type: 'success' });
      onClose();
    } catch (error) {
      fail('Unable to delete that', error);
      setIsBusy(false);
    }
  };

  const openAddStop = () => setAsking('stop');

  const footer = navStop ? (
    <div className='px-6 pt-3 pb-3'>
      <Button type='button' className='h-11 w-full min-w-0' onClick={() => navigate(stopLocation(navStop))}>
        <span className='truncate'>Navigate to {navStop.locationName ?? navStop.title}</span>
      </Button>
    </div>
  ) : isAddInFooter ? (
    <div className='px-6 pt-3 pb-3'>
      <Button type='button' className='h-11 w-full' onClick={openAddStop}>
        Add a stop
      </Button>
    </div>
  ) : undefined;

  const renderStop = (stop: TimelineEvent) => {
    const name = formatEventTitle(stop);
    const place = stop.locationName?.trim() ?? '';
    const isPlaceNew = place !== '' && ![name, stop.title].some((text) => normalise(text) === normalise(place));
    const detail = [stop.startTime ? formatClockTime(stop.startTime) : null, isPlaceNew ? place : null].filter(Boolean).join(' · ');
    return (
      <span className='block min-w-0'>
        <span className='line-clamp-2 font-medium wrap-break-word'>{name}</span>
        {detail !== '' && <span className='text-muted-foreground line-clamp-1 text-sm'>{detail}</span>}
      </span>
    );
  };

  const renderMain = () => (
    <div className='space-y-5'>
      <p className='text-muted-foreground text-sm'>{metaLine}</p>
      {stops.length > 0 ? (
        <div inert={isBusy} className='pr-1'>
        <ReorderList
          groups={[{ id: 'stops', label: null, items: stops, isOrdered: canEdit && stops.length > 1 }]}
          handleLabel='Reorder stop'
          getItemLabel={(stop) => stop.title}
          renderRow={renderStop}
          onMove={({ itemId, toIndex }) => move(itemId, toIndex)}
          onOpen={onOpenStop}
        />
        </div>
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
          {stops.length === 0 ? (
            <ActionRow
              isGrouped
              isDestructive
              icon={<Trash2 />}
              label='Delete outing'
              subtitle='It has no stops yet'
              isDisabled={isBusy}
              onClick={() => void remove()}
            />
          ) : (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Ellipsis />}
              label='More'
              subtitle='Split into events, delete'
              onClick={() => setView('more')}
            />
          )}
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
            <fieldset disabled={isBusy} className='m-0 min-w-0 border-0 p-0'>
              <MoveChoices
                isCompact
                itemNoun={stop.title}
                onMoveUp={index > 0 ? () => move(stop.id, index - 1) : undefined}
                onMoveDown={index < stops.length - 1 ? () => move(stop.id, index + 1) : undefined}
              />
            </fieldset>
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMore = () => (
    <div className='space-y-4'>
      <BackLink onBack={() => setView('main')} />
      <ActionGroup>
        {stops.length > 0 && (
          <ActionRow
            isGrouped
            icon={<Scissors />}
            label='Split into events'
            subtitle='Each stop stays on the timeline by itself'
            isDisabled={isBusy}
            onClick={() => void split()}
          />
        )}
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
