import { Fragment, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Car, KeyRound, LogIn, Route } from 'lucide-react';

import { useAppDispatch, useAppSelector } from '@/store';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import FallbackImage from '@/components/FallbackImage';
import ExternalLinkText from '@/components/ExternalLinkText';
import { formatClockTime, formatCountdown } from '@/utils/formatUtils';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import { isSameLocalCalendarDay } from '@/utils/dateInputUtils';
import { getDisplayImage } from '@/utils/enrichmentUtils';
import { formatTimezoneAbbreviation, formatTimezoneLabel } from '@/utils/timezoneUtils';

import DayWeather from '@apps/waypoint/components/DayWeather';
import TripScrubber from '@apps/waypoint/components/TripScrubber';
import WeatherDetailSheet from '@apps/waypoint/components/WeatherDetailSheet';
import { EventDetailLines } from '@apps/waypoint/components/EventDetails';
import { RentalDetailLines } from '@apps/waypoint/components/RentalCard';
import { StayDetailLines } from '@apps/waypoint/components/StayCard';
import LocationLink from '@apps/waypoint/components/LocationLink';
import MapNavigationButton from '@apps/waypoint/components/MapNavigationButton';
import { EVENT_LINK_KIND_LABELS } from '@apps/waypoint/constants';
import { getPrimaryEventLink, readEventLinks } from '@apps/waypoint/utils/eventLinks';
import { getEventPhoto } from '@apps/waypoint/utils/eventMark';
import { getEventNavigationLocation, getStayNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import PlaceDetailsDrawer from '@apps/waypoint/components/PlaceDetailsDrawer';
import SharedAlbumSection from '@apps/waypoint/components/SharedAlbumSection';
import NotesViewButton from '@apps/waypoint/components/NotesViewButton';
import TodayAgenda, { TravelAgendaRow } from '@apps/waypoint/components/TodayAgenda';
import ArrivalsSheet from '@apps/waypoint/components/ArrivalsSheet';
import { groupDayMarkers, type TravelDirectionKey, type TravelRowGroup } from '@apps/waypoint/utils/travelRows';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import { getMissingTravellers, getTravelMarkers } from '@apps/waypoint/utils/travelInfo';
import GoingHomeRow from '@apps/waypoint/components/GoingHomeRow';
import { getLogisticsEntries, type LogisticsEntry } from '@apps/waypoint/utils/timelineLogistics';
import { toLocalHour } from '@apps/waypoint/utils/weather';
import LiveOverview from '@apps/waypoint/components/LiveOverview';
import WeatherAttribution from '@apps/waypoint/components/WeatherAttribution';
import { useEventEditor } from '@apps/waypoint/hooks/useEventEditor';
import { useRentalEditor } from '@apps/waypoint/hooks/useRentalEditor';
import { useStayEditor } from '@apps/waypoint/hooks/useStayEditor';
import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { useHeadsUp } from '@apps/waypoint/hooks/useHeadsUp';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import ReplanToday from '@apps/waypoint/components/ReplanToday';
import { getRemainingToday } from '@apps/waypoint/utils/remainingToday';
import { markEventSeen } from '@apps/waypoint/store/actions/eventActions';
import {
  getTripStatus,
  selectActiveEvent,
  selectRentals,
  selectSortedTimelineEvents,
  selectStays,
  selectUpNextEvent,
} from '@apps/waypoint/store/selectors';
import type { Rental, Stay, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { canEditExistingItem, isTripAdmin } from '@apps/waypoint/utils/roleGuards';
import {
  getEventTime,
  getRentalTime,
  getRentalTimezoneLabel,
  getStayTime,
  getStayTimezoneLabel,
  isRelativeTrip,
} from '@apps/waypoint/utils/tripTime';

type OverviewDetail =
  | { type: 'event'; event: TimelineEvent }
  | { type: 'stay'; stay: Stay }
  | { type: 'rental'; rental: Rental; leg: RentalLeg };

type RentalLeg = 'pickup' | 'return';

interface RentalToday {
  rental: Rental;
  leg: RentalLeg;
}

interface OverviewSectionProps {
  trip: TripSpace;
  currentUserId: string;
  onViewDay: (dayIndex: number) => void;
  onOpenToDo: (itemId: string) => void;
  /** Where the trip strip docks, on the nav; `null` when the page shows the plain progress bar. */
  scrubberSlot: HTMLElement | null;
  /** Opens one journey in the travel flow; `null` opens it to add one. */
  onOpenTravel?: (travelInfoId: string | null) => void;
  /** An Admin adding travel for a member who hasn't added theirs. */
  onAddTravelFor?: (uid: string, direction: TravelDirectionKey) => void;
}

function getRentalLocation(rental: Rental, leg: RentalLeg) {
  if (leg === 'return' && rental.returnAddress !== null) {
    return {
      locationName: null,
      address: rental.returnAddress,
      latitude: rental.returnLatitude,
      longitude: rental.returnLongitude,
    };
  }
  return {
    locationName: null,
    address: rental.pickupAddress,
    latitude: rental.pickupLatitude,
    longitude: rental.pickupLongitude,
  };
}

function getOpenDetailsProps(label: string, onOpenDetails: () => void) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `Open details for ${label}`,
    onClick: onOpenDetails,
    onKeyDown: (keyEvent: KeyboardEvent<HTMLElement>) => {
      if (keyEvent.target === keyEvent.currentTarget && (keyEvent.key === 'Enter' || keyEvent.key === ' ')) {
        keyEvent.preventDefault();
        onOpenDetails();
      }
    },
  };
}

function OverviewSection({
  trip,
  currentUserId,
  onViewDay,
  onOpenToDo,
  scrubberSlot,
  onOpenTravel,
  onAddTravelFor,
}: OverviewSectionProps) {
  const now = useNow();
  const dispatch = useAppDispatch();
  const isLive = getTripStatus(trip, now) === 'ACTIVE';
  const activeEvent = useAppSelector(selectActiveEvent(trip, now, currentUserId));
  const upNextEvent = useAppSelector(selectUpNextEvent(trip, now, currentUserId));
  const stays = useAppSelector(selectStays);
  const events = useAppSelector(selectSortedTimelineEvents);
  const weather = useTripWeather(trip, events, now);
  const rentals = useAppSelector(selectRentals);
  const travelInfos = useShownTravelInfos();
  const [arrivals, setArrivals] = useState<{ dayIndex: number; direction: TravelDirectionKey } | null>(null);
  const openTravelGroup = (group: TravelRowGroup) => {
    const [first] = group.markers;
    const isOne = group.markers.length === 1;
    if (isOne && onOpenTravel && canWriteTravel(trip, currentUserId, first.travellerIds)) {
      onOpenTravel(first.travelInfoId);
      return;
    }
    setArrivals({ dayIndex: first.dayIndex, direction: group.direction });
  };
  const [detail, setDetail] = useState<OverviewDetail | null>(null);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const primaryEventLink = detail?.type === 'event' ? getPrimaryEventLink(readEventLinks(detail.event), { isAnyKind: !isEasierPlanning }) : null;
  const canEdit = canEditExistingItem(trip, currentUserId);
  const eventEditor = useEventEditor(trip, currentUserId, events);
  const stayEditor = useStayEditor(trip, currentUserId);
  const rentalEditor = useRentalEditor(trip, currentUserId);
  const [weatherDay, setWeatherDay] = useState<number | null>(null);
  const [weatherFocusAt, setWeatherFocusAt] = useState<number | null>(null);
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const [isReplanOpen, setIsReplanOpen] = useState(false);
  const headsUp = useHeadsUp(trip, currentUserId, now, weather, isEasierPlanning);

  if (!isLive) {
    return null;
  }

  const todayIndex = getLocalDayIndex(trip.startDate, now);
  const todayWeather = weather.getDay(todayIndex);
  const weatherZone = weather.getTimezone(todayIndex);
  const showWeatherZone = weatherZone !== null && weatherZone !== Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hasTomorrow = todayIndex + 1 < getDayCount(trip.startDate, trip.endDate);
  const isCheckInToday = (stay: Stay) =>
    isRelativeTrip(trip)
      ? getStayTime(trip, stay).checkIn.dayIndex === todayIndex
      : stay.checkInAt !== null && isSameLocalCalendarDay(stay.checkInAt, now);
  const checkInStays = stays
    .filter(isCheckInToday)
    .sort((a, b) => (getStayTime(trip, a).checkInMs ?? 0) - (getStayTime(trip, b).checkInMs ?? 0));
  const getLegTime = ({ rental, leg }: RentalToday) =>
    leg === 'pickup' ? rental.pickupTime : rental.returnTime;
  const rentalsToday = rentals
    .flatMap((rental): RentalToday[] => [
      ...(rental.pickupDayIndex === todayIndex ? [{ rental, leg: 'pickup' as const }] : []),
      ...(rental.returnDayIndex === todayIndex ? [{ rental, leg: 'return' as const }] : []),
    ])
    .sort((a, b) => getLegTime(a).localeCompare(getLegTime(b)));
  // Nothing left today — no event running right now, and whatever's next (if
  // anything) isn't until a later day.
  const isDoneForToday =
    !activeEvent &&
    (!upNextEvent || getEventTime(trip, upNextEvent).dayIndex !== todayIndex);

  // Below `sm`, the Checking-in and pickup cards are too tight for the full
  // details, so tapping opens the drawer — same split Timeline/EventCard use.
  // At `sm`+, the cards show everything inline instead and are never clickable.
  const openEventDrawer = (event: TimelineEvent) => {
    setDetail({ type: 'event', event });
    void dispatch(markEventSeen({ uid: currentUserId, trip, eventId: event.id }));
  };

  const canReplan =
    isEasierPlanning && isTripAdmin(trip, currentUserId) && getRemainingToday(trip, events, now).length > 0;

  const openStayDrawer = (stay: Stay) => {
    setDetail({ type: 'stay', stay });
  };

  const openRentalDrawer = (rental: Rental, leg: RentalLeg) => {
    setDetail({ type: 'rental', rental, leg });
  };

  // On a phone the cards only open their sheet, so with the gate open they become Rest of today's rows, in time order.
  const isLogisticsInAgenda = isEasierPlanning && isSmallScreen;
  const travelMarkers = getTravelMarkers(travelInfos);
  const todayTravel = travelMarkers.filter((marker) => marker.dayIndex === todayIndex);
  const tomorrowHome = travelMarkers.filter((marker) => marker.dayIndex === todayIndex + 1 && marker.direction === 'HOME');
  const goingHome = isEasierPlanning && isLive && tomorrowHome.length > 0 && (
    <GoingHomeRow
      trip={trip}
      dayIndex={todayIndex + 1}
      markers={tomorrowHome}
      missingIds={getMissingTravellers(travelInfos, Object.keys(trip.members), 'HOME')}
      onOpen={() => setArrivals({ dayIndex: todayIndex + 1, direction: 'HOME' })}
    />
  );
  const todayLogistics = getLogisticsEntries(trip, stays, rentals).filter((entry) => entry.dayIndex === todayIndex);
  const openLogistics = (entry: LogisticsEntry) => {
    const stay = entry.subject.kind === 'STAY' ? stays.find((candidate) => candidate.id === entry.subject.id) : undefined;
    const rental =
      entry.subject.kind === 'RENTAL' ? rentals.find((candidate) => candidate.id === entry.subject.id) : undefined;
    if (stay) {
      openStayDrawer(stay);
    }
    if (rental) {
      openRentalDrawer(rental, entry.key.endsWith('-return') ? 'return' : 'pickup');
    }
  };

  const weatherCard = todayWeather && (
    <section className='border-border space-y-2 border-t pt-5'>
      <div className={join('flex items-baseline justify-between gap-3', isEasierPlanning && isSmallScreen && 'px-1')}>
        <h3 className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
          Today&apos;s weather
        </h3>
        {showWeatherZone && (
          <span className='text-muted-foreground text-[11px]' title={formatTimezoneLabel(weatherZone)}>
            Times in {formatTimezoneAbbreviation(weatherZone, now)}
          </span>
        )}
      </div>
      <DayWeather
        forecast={todayWeather}
        also={weather.getAlso(todayIndex)}
        placeName={
          weather.getAlso(todayIndex).length > 0 || weather.getPlaceName(todayIndex) !== (trip.city?.name ?? null)
            ? weather.getPlaceName(todayIndex)
            : null
        }
        hours={weather.getRemainingHoursToday(todayIndex)}
        isMinimized={false}
        onOpen={() => setWeatherDay(todayIndex)}
      />
      <WeatherAttribution />
    </section>
  );

  return (
    <div className='space-y-5 sm:space-y-3'>
      <WeatherDetailSheet
        isOpen={weatherDay !== null}
        onClose={() => {
          setWeatherDay(null);
          setWeatherFocusAt(null);
        }}
        title={weatherDay === todayIndex + 1 ? "Tomorrow's weather" : "Today's weather"}
        details={weather.getDayDetails(weatherDay ?? todayIndex)}
        focusHour={toLocalHour(weatherFocusAt, weather.getTimezone(weatherDay ?? todayIndex))}
      />
      {isEasierPlanning &&
        scrubberSlot !== null &&
        createPortal(
          <TripScrubber
            trip={trip}
            currentUserId={currentUserId}
            events={events}
            stays={stays}
            now={now}
            getHigh={(dayIndex) => weather.getDay(dayIndex)?.tempMax ?? null}
            onOpenEvent={openEventDrawer}
            onViewDay={onViewDay}
          />,
          scrubberSlot,
        )}
      {isEasierPlanning && (
        <LiveOverview
          trip={trip}
          currentUserId={currentUserId}
          todayIndex={todayIndex}
          headsUp={headsUp}
          activeEvent={activeEvent}
          upNextEvent={upNextEvent}
          onOpenEvent={openEventDrawer}
          onOpenEventById={(eventId) => {
            const event = events.find((candidate) => candidate.id === eventId);
            if (event) {
              openEventDrawer(event);
            }
          }}
          onOpenToDo={onOpenToDo}
          onOpenWeather={(line) => {
            const dayIndex = headsUp.window?.dayIndex ?? todayIndex;
            const event = events.find((candidate) => candidate.id === line.eventId);
            if (!weather.getDayDetails(dayIndex) && event) {
              openEventDrawer(event);
              return;
            }
            setWeatherDay(dayIndex);
            setWeatherFocusAt(line.hourAt);
          }}
        />
      )}
      <div className='space-y-3'>
        {!isLogisticsInAgenda && checkInStays.map((stay) => (
          <CheckInStayCard
            key={stay.id}
            trip={trip}
            stay={stay}
            now={now}
            isSmallScreen={isSmallScreen}
            onOpenDetails={() => openStayDrawer(stay)}
            onEdit={canEdit ? () => stayEditor.openEditor(stay) : null}
          />
        ))}
        {!isLogisticsInAgenda && rentalsToday.map(({ rental, leg }) => (
          <RentalTodayCard
            key={`${rental.id}-${leg}`}
            trip={trip}
            rental={rental}
            leg={leg}
            now={now}
            isSmallScreen={isSmallScreen}
            onOpenDetails={() => openRentalDrawer(rental, leg)}
            onEdit={canEdit ? () => rentalEditor.openEditor(rental) : null}
          />
        ))}
        {!isSmallScreen && goingHome}
        {!isSmallScreen && todayTravel.length > 0 && (
          <ul className='divide-border border-border divide-y rounded-xl border'>
            {groupDayMarkers(todayTravel).map((group) => (
              <TravelAgendaRow key={group.key} trip={trip} group={group} now={now} onOpen={openTravelGroup} />
            ))}
          </ul>
        )}
        {!isEasierPlanning && weatherCard}
        {isDoneForToday && !isEasierPlanning && (
          <SharedAlbumSection trip={trip} currentUserId={currentUserId} variant='banner' />
        )}
      </div>
      {isSmallScreen && (
        <>
          <hr className='border-border' />
          <TodayAgenda
            trip={trip}
            currentUserId={currentUserId}
            title={isEasierPlanning ? 'Rest of today' : 'Today'}
            dayIndex={todayIndex}
            now={now}
            headerAction={
              canReplan ? (
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  className="relative -my-1 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                  onClick={() => setIsReplanOpen(true)}
                >
                  <Route className='h-3.5 w-3.5' aria-hidden='true' />
                  <span className='min-[360px]:hidden'>Replan today</span>
                  <span className='max-[359px]:hidden'>Replan the rest of today</span>
                </Button>
              ) : null
            }
            onOpenEvent={openEventDrawer}
            logistics={isLogisticsInAgenda ? todayLogistics : []}
            onOpenLogistics={openLogistics}
            travel={todayTravel}
            onOpenTravel={openTravelGroup}
          />
          {goingHome}
          {isEasierPlanning && weatherCard}
          {hasTomorrow && (
            <TodayAgenda
              trip={trip}
              currentUserId={currentUserId}
              title='Tomorrow'
              dayIndex={todayIndex + 1}
              now={now}
              limit={3}
              onViewAll={() => onViewDay(todayIndex + 1)}
              onOpenEvent={openEventDrawer}
            />
          )}
        </>
      )}
      {isEasierPlanning && !isSmallScreen && weatherCard}
      <div className='hidden flex-wrap gap-x-4 gap-y-1 pt-3 sm:flex'>
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          className='h-auto p-0 text-xs'
          onClick={() => onViewDay(todayIndex)}
        >
          View today&apos;s full schedule
        </Button>
        {hasTomorrow && (
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className='h-auto p-0 text-xs'
            onClick={() => onViewDay(todayIndex + 1)}
          >
            View tomorrow&apos;s schedule
          </Button>
        )}
      </div>
      {arrivals !== null && (
        <ArrivalsSheet
          key={`${arrivals.dayIndex}-${arrivals.direction}`}
          trip={trip}
          dayIndex={arrivals.dayIndex}
          initialDirection={arrivals.direction}
          isOpen
          onClose={() => setArrivals(null)}
          onOpenTravel={onOpenTravel}
          onAddTravelFor={onAddTravelFor}
          currentUserId={currentUserId}
        />
      )}
      {detail?.type === 'event' && (
        <PlaceDetailsDrawer
          key={detail.event.id}
          isOpen
          onClose={() => setDetail(null)}
          title={detail.event.title}
          imageUrl={getEventPhoto(detail.event)}
          location={getEventNavigationLocation(detail.event)}
          linkUrl={primaryEventLink?.url ?? null}
          linkLabel={primaryEventLink ? EVENT_LINK_KIND_LABELS[primaryEventLink.kind] : null}
          onEdit={
            canEdit && !detail.event.isArchived
              ? () => {
                  const { event } = detail;
                  setDetail(null);
                  eventEditor.openEditor(event);
                }
              : null
          }
        >
          <EventDetailLines
            trip={trip}
            event={detail.event}
            zoneStyle='long'
            weather={weather.getEvent(detail.event.id)}
            weatherPlace={weather.getEventPlace(detail.event.id)}
            showTitle={false}
            showNotes
            canEdit={false}
            onSaveNotes={async () => {}}
          />
        </PlaceDetailsDrawer>
      )}
      {detail?.type === 'stay' && (
        <PlaceDetailsDrawer
          key={detail.stay.id}
          isOpen
          onClose={() => setDetail(null)}
          title={detail.stay.name}
          imageUrl={getDisplayImage(detail.stay)}
          location={getStayNavigationLocation(detail.stay)}
          linkUrl={detail.stay.linkUrl}
          onEdit={
            canEdit
              ? () => {
                  const { stay } = detail;
                  setDetail(null);
                  stayEditor.openEditor(stay);
                }
              : null
          }
        >
          <StayDetailLines
            trip={trip}
            stay={detail.stay}
            zoneStyle='long'
            showTitle={false}
            showExtras
            canEdit={false}
            onSaveNotes={async () => {}}
          />
        </PlaceDetailsDrawer>
      )}
      {detail?.type === 'rental' && (
        <PlaceDetailsDrawer
          key={detail.rental.id}
          isOpen
          onClose={() => setDetail(null)}
          title={detail.rental.name}
          imageUrl={getDisplayImage({ place: detail.rental.pickupPlace, linkPreview: detail.rental.linkPreview })}
          location={getRentalLocation(detail.rental, detail.leg)}
          linkUrl={detail.rental.linkUrl}
          onEdit={
            canEdit
              ? () => {
                  const { rental } = detail;
                  setDetail(null);
                  rentalEditor.openEditor(rental);
                }
              : null
          }
        >
          <RentalDetailLines
            trip={trip}
            rental={detail.rental}
            zoneStyle='long'
            showTitle={false}
            showExtras
            canEdit={false}
            onSaveNotes={async () => {}}
          />
        </PlaceDetailsDrawer>
      )}
      {isReplanOpen && canReplan && (
        <ReplanToday
          trip={trip}
          events={events}
          currentUserId={currentUserId}
          now={now}
          onClose={() => setIsReplanOpen(false)}
          onChangeTime={eventEditor.openChangeTime}
          onMoveToDay={(event) => eventEditor.openMoveToDay([event])}
          onArchive={(event) => void eventEditor.archiveEvents([event])}
          onOpenEvent={openEventDrawer}
        />
      )}
      {canEdit && (
        <>
          <Fragment key='event-editor'>{eventEditor.editor}</Fragment>
          <Fragment key='stay-editor'>{stayEditor.editor}</Fragment>
          <Fragment key='rental-editor'>{rentalEditor.editor}</Fragment>
        </>
      )}
    </div>
  );
}

function CheckInStayCard({
  trip,
  stay,
  now,
  isSmallScreen,
  onOpenDetails,
  onEdit,
}: {
  trip: TripSpace;
  stay: Stay;
  now: number;
  isSmallScreen: boolean;
  onOpenDetails: () => void;
  onEdit: (() => void) | null;
}) {
  const imageUrl = getDisplayImage(stay);
  const clickProps = isSmallScreen ? getOpenDetailsProps(stay.name, onOpenDetails) : {};
  const { checkIn, checkInMs } = getStayTime(trip, stay);
  const hasCheckedIn = checkInMs !== null && checkInMs <= now;
  const timezoneLabel = getStayTimezoneLabel(trip, stay);

  return (
    <article
      {...clickProps}
      className={join(
        'border-border bg-card rounded-xl border p-3',
        isSmallScreen && 'cursor-pointer',
      )}
    >
      <div className='flex items-start gap-3'>
        {imageUrl && (
          <FallbackImage
            src={imageUrl}
            alt=''
            className='h-12 w-12 shrink-0 rounded-lg object-cover sm:h-16 sm:w-16'
          />
        )}
        <div className='min-w-0 flex-1 space-y-0.5'>
          <p className='text-muted-foreground flex items-center gap-1 text-xs font-medium tracking-wide uppercase'>
            <LogIn className='h-3 w-3' /> {hasCheckedIn ? 'Checked in' : 'Checking in today'}
          </p>
          <h3 className='truncate text-sm font-semibold sm:text-base'>{stay.name}</h3>
          <p className='text-muted-foreground truncate text-xs'>
            {checkIn.time ? formatClockTime(checkIn.time) : ''}
            {hasCheckedIn || checkInMs === null ? '' : ` · ${formatCountdown(checkInMs, now)}`}
            {timezoneLabel ? ` · ${timezoneLabel}` : ''}
          </p>
        </div>
        {!isSmallScreen && (
          <div className='flex shrink-0 gap-2'>
            {onEdit && (
              <Button type='button' size='sm' variant='secondary' onClick={onEdit}>
                Modify
              </Button>
            )}
            <MapNavigationButton {...getStayNavigationLocation(stay)} />
          </div>
        )}
      </div>
      {!isSmallScreen && (
        <div className='mt-2 space-y-1'>
          <LocationLink {...getStayNavigationLocation(stay)} label={stay.address} className='text-xs' />
          {stay.confirmationCode && (
            <p className='text-xs'>
              <span className='text-muted-foreground'>Confirmation · </span>
              <span className='font-medium'>{stay.confirmationCode}</span>
            </p>
          )}
          {(stay.linkUrl || stay.notes) && (
            <div className='flex min-w-0 items-center gap-x-3'>
              <NotesViewButton title={stay.name} notes={stay.notes} />
              {stay.linkUrl && <ExternalLinkText href={stay.linkUrl} />}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function RentalTodayCard({
  trip,
  rental,
  leg,
  now,
  isSmallScreen,
  onOpenDetails,
  onEdit,
}: {
  trip: TripSpace;
  rental: Rental;
  leg: RentalLeg;
  now: number;
  isSmallScreen: boolean;
  onOpenDetails: () => void;
  onEdit: (() => void) | null;
}) {
  const isPickup = leg === 'pickup';
  const imageUrl = getDisplayImage({ place: rental.pickupPlace, linkPreview: rental.linkPreview });
  const clickProps = isSmallScreen ? getOpenDetailsProps(rental.name, onOpenDetails) : {};
  const { pickupMs, returnMs } = getRentalTime(trip, rental);
  const legMs = isPickup ? pickupMs : returnMs;
  const isDone = legMs !== null && legMs <= now;
  const location = getRentalLocation(rental, leg);
  const timezoneLabel = getRentalTimezoneLabel(trip, rental, 'short', legMs);
  const label = isPickup
    ? isDone ? 'Picked up' : 'Picking up today'
    : isDone ? 'Returned' : 'Returning today';
  const Icon = isPickup ? Car : KeyRound;

  return (
    <article
      {...clickProps}
      className={join(
        'border-border bg-card rounded-xl border p-3',
        isSmallScreen && 'cursor-pointer',
      )}
    >
      <div className='flex items-start gap-3'>
        {imageUrl && (
          <FallbackImage
            src={imageUrl}
            alt=''
            className='h-12 w-12 shrink-0 rounded-lg object-cover sm:h-16 sm:w-16'
          />
        )}
        <div className='min-w-0 flex-1 space-y-0.5'>
          <p className='text-muted-foreground flex items-center gap-1 text-xs font-medium tracking-wide uppercase'>
            <Icon className='h-3 w-3' /> {label}
          </p>
          <h3 className='truncate text-sm font-semibold sm:text-base'>{rental.name}</h3>
          <p className='text-muted-foreground truncate text-xs'>
            {formatClockTime(isPickup ? rental.pickupTime : rental.returnTime)}
            {isDone || legMs === null ? '' : ` · ${formatCountdown(legMs, now)}`}
            {timezoneLabel ? ` · ${timezoneLabel}` : ''}
          </p>
        </div>
        {!isSmallScreen && (
          <div className='flex shrink-0 gap-2'>
            {onEdit && (
              <Button type='button' size='sm' variant='secondary' onClick={onEdit}>
                Modify
              </Button>
            )}
            <MapNavigationButton {...location} />
          </div>
        )}
      </div>
      {!isSmallScreen && (
        <div className='mt-2 space-y-1'>
          <LocationLink {...location} label={location.address} className='text-xs' />
          {rental.vehicle && <p className='text-xs'>{rental.vehicle}</p>}
          {rental.confirmationCode && (
            <p className='text-xs'>
              <span className='text-muted-foreground'>Confirmation · </span>
              <span className='font-medium'>{rental.confirmationCode}</span>
            </p>
          )}
          {(rental.linkUrl || rental.notes) && (
            <div className='flex min-w-0 items-center gap-x-3'>
              <NotesViewButton title={rental.name} notes={rental.notes} />
              {rental.linkUrl && <ExternalLinkText href={rental.linkUrl} />}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default OverviewSection;
