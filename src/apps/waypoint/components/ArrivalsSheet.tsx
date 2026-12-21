import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, House, Plus } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import DetailSheet from '@/components/DetailSheet';
import SegmentedControl from '@/components/SegmentedControl';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useUserInfo } from '@/hooks/useUserInfo';
import UserAvatar from '@/ui/UserAvatar';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { formatClockTime } from '@/utils/formatUtils';

import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import TravelMarkerIcon from '@apps/waypoint/components/TravelMarkerIcon';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import type { TravelInfo, TripSpace } from '@apps/waypoint/types';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import {
  countTravellers,
  formatTravellerNames,
  getMissingTravellers,
  getTravelMarkers,
  getTripLeg,
  type TravelMarker,
} from '@apps/waypoint/utils/travelInfo';
import type { TravelDirectionKey } from '@apps/waypoint/utils/travelRows';

interface ArrivalsSheetProps {
  trip: TripSpace;
  dayIndex: number;
  initialDirection: TravelDirectionKey;
  isOpen: boolean;
  onClose: () => void;
  onOpenTravel?: (travelInfoId: string | null) => void;
  /** An Admin adding travel for a member who hasn't added theirs. */
  onAddTravelFor?: (uid: string, direction: TravelDirectionKey) => void;
  currentUserId: string;
}

const DIRECTION_OPTIONS = [
  { value: 'THERE', label: 'Arriving' },
  { value: 'HOME', label: 'Leaving' },
] as const;

function getMeta(marker: TravelMarker, info: TravelInfo | undefined) {
  const leg = info === undefined ? null : getTripLeg(info);
  const time = marker.time === null ? null : formatClockTime(marker.time);
  const isHome = marker.direction === 'HOME';
  const place = marker.place;
  if (marker.way === 'FLYING') {
    const verb = isHome ? 'leaves' : 'lands';
    return [marker.flightLabel, time && `${verb} ${time}`, place]
      .filter(Boolean)
      .join(' · ');
  }
  const noun =
    marker.way === 'DRIVING'
      ? 'Driving'
      : leg?.kind === 'BUS'
        ? 'Bus'
        : 'Train';
  const end = isHome ? leg?.to : leg?.from;
  const route = end ? `${noun} ${isHome ? 'to' : 'from'} ${end.label}` : noun;
  const clock =
    time &&
    (marker.way === 'DRIVING'
      ? `around ${time}`
      : `${isHome ? 'leaves' : 'arrives'} ${time}`);
  return [route, clock].filter(Boolean).join(' · ');
}

function ArrivalsSheet({
  trip,
  dayIndex,
  initialDirection,
  isOpen,
  onClose,
  onOpenTravel,
  onAddTravelFor,
  currentUserId,
}: ArrivalsSheetProps) {
  const [chosen, setChosen] = useState(initialDirection);
  const [isPicking, setIsPicking] = useState(false);
  const infos = useShownTravelInfos();
  const memberName = useMemberNames(trip);
  const nameOf = (uid: string) => memberName(uid) ?? 'Someone';
  const dayMarkers = getTravelMarkers(infos).filter(
    (marker) => marker.dayIndex === dayIndex,
  );
  const hasBoth = (['THERE', 'HOME'] as const).every((direction) =>
    dayMarkers.some((marker) => marker.direction === direction),
  );
  const direction =
    hasBoth || dayMarkers.some((marker) => marker.direction === chosen)
      ? chosen
      : chosen === 'THERE'
        ? 'HOME'
        : 'THERE';
  const isArriving = direction === 'THERE';
  const markers = dayMarkers.filter((marker) => marker.direction === direction);
  const livesHere = isArriving
    ? infos
        .filter(
          (info) => info.direction === 'THERE' && info.way === 'LIVES_THERE',
        )
        .flatMap((info) => info.travellerIds)
    : [];
  const people = countTravellers(markers);
  const countLine = [
    `${people} ${isArriving ? 'arriving' : 'leaving'}`,
    livesHere.length > 0 ? `${livesHere.length} already there` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const date = getDayDateLabel(trip.startDate, dayIndex);
  const missing =
    onAddTravelFor !== undefined && isTripAdmin(trip, currentUserId)
      ? getMissingTravellers(infos, Object.keys(trip.members), direction)
      : [];
  const users = useUserInfo(missing)?.map ?? {};
  const picker = (
    <div className='space-y-3'>
      <BackHeading onBack={() => setIsPicking(false)} title='Who is it for?' />
      <p className='text-muted-foreground text-sm'>
        {isArriving
          ? 'They haven’t said how they’re getting there.'
          : 'They haven’t said how they’re getting home.'}
      </p>
      <ul className='divide-border border-border divide-y rounded-xl border'>
        {missing.map((uid) => (
          <li key={uid}>
            <Button
              type='button'
              variant='tertiary'
              onClick={() => {
                onClose();
                onAddTravelFor?.(uid, direction);
              }}
              className='h-14 w-full justify-start gap-3 rounded-none px-3 text-left'
            >
              <UserAvatar user={users[uid] ?? null} size='sm' />
              <span className='min-w-0 flex-1 truncate text-sm font-medium'>
                {nameOf(uid)}
              </span>
              <ChevronRight
                className='text-muted-foreground h-4 w-4 shrink-0'
                aria-hidden='true'
              />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={onClose}
      title={`${isArriving ? 'Arriving' : 'Leaving'} ${date}`}
    >
      {isPicking && missing.length > 0 ? (
        picker
      ) : (
        <div className='space-y-3'>
          <p className='text-muted-foreground text-sm'>{countLine}</p>
          {hasBoth && (
            <SegmentedControl
              label='Arriving or leaving'
              options={DIRECTION_OPTIONS}
              value={direction}
              onChange={setChosen}
            />
          )}
          <ul className='divide-border border-border divide-y rounded-xl border'>
            {markers.map((marker) => {
              const info = infos.find(
                (candidate) => candidate.id === marker.travelInfoId,
              );
              const canOpen = canWriteTravel(
                trip,
                currentUserId,
                marker.travellerIds,
              );
              const icon = (
                <span
                  className='bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-lg'
                  aria-hidden='true'
                >
                  <TravelMarkerIcon marker={marker} className='h-5 w-5' />
                </span>
              );
              const words = (
                <span className='min-w-0 flex-1'>
                  <span className='line-clamp-2 text-sm font-medium'>
                    {formatTravellerNames(marker.travellerIds, nameOf)}
                  </span>
                  <span className='text-muted-foreground line-clamp-2 text-xs'>
                    {getMeta(marker, info)}
                  </span>
                  <FlightStatusText
                    trip={trip}
                    marker={marker}
                    hasCheckedAt
                    className='block'
                  />
                </span>
              );
              const chevron = canOpen && (
                <ChevronRight
                  className='text-muted-foreground h-4 w-4 shrink-0'
                  aria-hidden='true'
                />
              );
              return (
                <li key={marker.key}>
                  {canOpen ? (
                    <Button
                      type='button'
                      variant='tertiary'
                      onClick={() =>
                        afterBackLayersClose(() => {
                          onClose();
                          onOpenTravel?.(marker.travelInfoId);
                        })
                      }
                      className='h-auto min-h-16 w-full justify-start gap-3 rounded-none px-3 py-2 text-left'
                    >
                      {icon}
                      {words}
                      {chevron}
                    </Button>
                  ) : (
                    <div className='flex min-h-16 w-full items-center gap-3 px-4 py-2'>
                      {icon}
                      {words}
                    </div>
                  )}
                </li>
              );
            })}
            {livesHere.map((uid) => (
              <li
                key={`lives-${uid}`}
                className='flex h-16 items-center gap-3 px-4'
              >
                <span
                  className='bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-lg'
                  aria-hidden='true'
                >
                  <House className='h-5 w-5' />
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-sm font-medium'>
                    {nameOf(uid)}
                  </span>
                  <span className='text-muted-foreground block truncate text-xs'>
                    Lives here
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {missing.length > 0 && (
            <div className='mt-3'>
              <ActionRow
                icon={<Plus />}
                label={
                  missing.length === 1
                    ? `Add travel for ${nameOf(missing[0] ?? '')}`
                    : 'Add travel for someone'
                }
                subtitle={
                  missing.length === 1
                    ? 'Not added yet'
                    : `${missing.length} people haven’t added it yet`
                }
                hasChevron
                onClick={() => {
                  const [only, ...rest] = missing;
                  if (only === undefined || rest.length > 0) {
                    setIsPicking(true);
                    return;
                  }
                  afterBackLayersClose(() => {
                    onClose();
                    onAddTravelFor?.(only, direction);
                  });
                }}
              />
            </div>
          )}
        </div>
      )}
    </DetailSheet>
  );
}

export default ArrivalsSheet;
