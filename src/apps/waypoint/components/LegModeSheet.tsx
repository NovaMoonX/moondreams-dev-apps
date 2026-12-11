import { useMemo, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { Clock } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import AppToggle from '@/components/AppToggle';
import BackHeading from '@/components/BackHeading';
import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import HelpTip from '@/components/HelpTip';
import InlineNotice from '@/components/InlineNotice';
import {
  NOTICE_ACTION_CLASSES,
  NOTICE_QUIET_CLASSES,
} from '@/components/noticeActionClasses';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { deferAction } from '@/lib/undo/deferredUndo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import type { MapTravelMode } from '@/utils/mapUrlUtils';
import BetweenTravelFlow from '@apps/waypoint/components/BetweenTravelFlow';
import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import { LEG_MODE_ICONS } from '@apps/waypoint/components/legModeIcons';
import { useOpenInMaps } from '@apps/waypoint/hooks/useOpenInMaps';
import { travelDeleteKey } from '@apps/waypoint/hooks/useShownTravelInfos';
import { useLegRoutes } from '@apps/waypoint/queries/legRouteQueries';
import { setEventLeg } from '@apps/waypoint/store/actions/eventActions';
import { deleteBetweenBooking } from '@apps/waypoint/store/actions/travelInfoActions';
import type { LegMode, Stay, TripSpace } from '@apps/waypoint/types';
import {
  formatLegDistance,
  formatLegLabel,
  formatLegMinutes,
  getLegLookups,
  getLegMinutes,
  getViaStayOption,
  isTightLeg,
  LEG_MODES,
  type DayLeg,
} from '@apps/waypoint/utils/legs';
import {
  formatBookedLine,
  formatBookedName,
  formatBookedTimes,
  readBookedLegFit,
  type BookedLeg,
} from '@apps/waypoint/utils/bookedLegs';
import { canChangeEvent } from '@apps/waypoint/utils/roleGuards';

const MIN_TYPED_MINUTES = 1;
const MAX_TYPED_MINUTES = 1440;
const QUICK_MINUTES = [10, 20, 30, 45];
const CUSTOM = 'custom';
const BETA_MODES: LegMode[] = ['WALK', 'BIKE', 'SCOOTER'];
const REACH_KM: Partial<Record<LegMode, number>> = {
  WALK: 10,
  BIKE: 40,
  SCOOTER: 40,
};

type BookedMode = 'FLIGHT' | 'BOAT';

const isBookedMode = (mode: LegMode): mode is BookedMode =>
  mode === 'FLIGHT' || mode === 'BOAT';

const NOTICE_DESTRUCTIVE_CLASSES =
  "text-destructive! relative after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";
const BOOKED_NOUNS: Record<BookedMode, string> = {
  FLIGHT: 'flight',
  BOAT: 'boat',
};

const MODE_NAMES: Record<LegMode, string> = {
  DRIVE: 'Drive',
  WALK: 'Walk',
  BIKE: 'Bike',
  SCOOTER: 'Scooter',
  TRANSIT: 'Transit',
  BOAT: 'Boat',
  FLIGHT: 'Flight',
};

const DIRECTIONS_MODES: Record<LegMode, MapTravelMode | null> = {
  DRIVE: 'driving',
  WALK: 'walking',
  BIKE: 'bicycling',
  SCOOTER: 'bicycling',
  TRANSIT: 'transit',
  BOAT: null,
  FLIGHT: null,
};

interface LegModeSheetProps {
  onClose: () => void;
  trip: TripSpace;
  currentUserId: string;
  /** Read from the live timeline by key, so the sheet never shows a stale leg. */
  leg: DayLeg;
  dayIndex: number;
  stays: Stay[];
  onChangeTime: () => void;
}

/** How the group gets from one stop to the next: the way, its time, and what to do about it. */
function LegModeSheet({
  onClose,
  trip,
  currentUserId,
  leg,
  dayIndex,
  stays,
  onChangeTime,
}: LegModeSheetProps) {
  const dispatch = useAppDispatch();
  const { navigate, directions } = useOpenInMaps();
  const { addToast } = useToast();
  const canChange = canChangeEvent(trip, currentUserId, leg.toEvent);
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<BookedMode | null>(null);
  const [pending, setPending] = useState<LegMode | 'USUAL' | null>(null);
  const [isFlowDirty, setIsFlowDirty] = useState(false);
  const [footerHost, setFooterHost] = useState<HTMLDivElement | null>(null);
  const [failure, setFailure] = useState<{
    message: string;
    raw: string;
  } | null>(null);
  const [draft, setDraft] = useState(
    leg.typedMinutes === null ? '' : String(leg.typedMinutes),
  );

  const viaOption =
    leg.mode === 'DRIVE'
      ? getViaStayOption({ trip, stays, dayIndex, leg })
      : null;
  const isViaOn = leg.toEvent.viaStayMinutes != null;
  const withStop = useMemo(
    () =>
      viaOption === null
        ? null
        : {
            ...leg,
            viaStay: viaOption,
            viaStayMinutes: leg.toEvent.viaStayMinutes ?? 0,
          },
    [leg, viaOption],
  );
  const direct = useMemo(
    () => ({ ...leg, viaStay: null, viaStayMinutes: null }),
    [leg],
  );
  const lookups = useMemo(() => {
    const untyped = { ...leg, typedMinutes: null };
    return [
      ...LEG_MODES.filter(
        (mode) => mode === leg.mode || leg.km <= (REACH_KM[mode] ?? Infinity),
      ).flatMap((mode) =>
        getLegLookups(
          mode === 'DRIVE' && withStop !== null
            ? { ...withStop, typedMinutes: null }
            : untyped,
          mode,
        ),
      ),
      ...getLegLookups({ ...direct, typedMinutes: null }, 'DRIVE'),
    ];
  }, [leg, withStop, direct]);
  const { answers, isLoading } = useLegRoutes({
    tripId: trip.id,
    lookups,
    isEnabled: true,
  });

  const showFailure = (error: unknown) => {
    console.error(error);
    setFailure({
      message: getErrorMessage(error, 'Please try again.'),
      raw: error instanceof Error ? error.message : String(error),
    });
    addToast({
      title: 'Couldn’t save how you get there',
      description: getErrorMessage(error, 'Please try again.'),
      type: 'error',
    });
  };

  const write = (change: {
    mode: LegMode;
    typedMinutes: number | null;
    viaStayMinutes: number | null;
  }) =>
    dispatch(
      setEventLeg({
        tripId: trip.id,
        eventId: leg.toEvent.id,
        travelFromPrevious: {
          mode: change.mode,
          fromEventId: leg.fromEventId,
          typedMinutes: change.typedMinutes,
          travelInfoId: null,
        },
        viaStayMinutes: change.viaStayMinutes,
      }),
    )
      .unwrap()
      .then(() => true)
      .catch((error: unknown) => {
        showFailure(error);
        return false;
      });

  const writeTyped = (typedMinutes: number | null) =>
    void write({
      mode: leg.mode,
      typedMinutes,
      viaStayMinutes:
        leg.mode === 'DRIVE' ? (leg.toEvent.viaStayMinutes ?? null) : null,
    });

  const canBook = leg.fromEvent !== null;
  const bookedNoun = BOOKED_NOUNS[leg.booking?.mode ?? 'FLIGHT'];

  const chooseMode = (mode: LegMode) => {
    if (canBook && isBookedMode(mode)) {
      if (leg.booking !== null && leg.booking.mode !== mode) {
        setPending(mode);
        return;
      }
      setBookingMode(mode);
      return;
    }
    if (mode === leg.mode && leg.isChosen) return;
    if (leg.booking !== null) {
      setPending(mode);
      return;
    }
    setIsCustomOpen(false);
    setDraft('');
    void write({
      mode,
      typedMinutes: null,
      viaStayMinutes:
        mode === 'DRIVE' ? (leg.toEvent.viaStayMinutes ?? null) : null,
    });
  };

  const saveDraft = () => {
    const minutes = Math.round(Number(draft));
    if (draft.trim() === '' || !Number.isFinite(minutes)) return;
    const clamped = Math.min(
      MAX_TYPED_MINUTES,
      Math.max(MIN_TYPED_MINUTES, minutes),
    );
    setDraft(String(clamped));
    if (clamped !== leg.typedMinutes) writeTyped(clamped);
  };

  const current = getLegMinutes(leg, answers);
  const line =
    leg.booking === null
      ? (formatLegLabel(leg.mode, current.minutes, canBook) ??
        formatLegDistance(leg.km))
      : formatBookedLine(trip, leg.booking);
  const googleAnswer = getLegMinutes({ ...leg, typedMinutes: null }, answers);
  const isEstimate = googleAnswer.source === 'ESTIMATE';
  const ownLookups = getLegLookups({ ...leg, typedMinutes: null });
  const isAnswered =
    ownLookups.length > 0 &&
    ownLookups.every((lookup) => answers[lookup.key] !== undefined);

  const modeOptions: PillOption<LegMode>[] = LEG_MODES.map((mode) => {
    const { minutes } = getLegMinutes(
      { ...leg, typedMinutes: null },
      answers,
      mode,
    );
    return {
      value: mode,
      label:
        minutes === null
          ? MODE_NAMES[mode]
          : `${MODE_NAMES[mode]} · ${formatLegMinutes(minutes)}`,
      icon: LEG_MODE_ICONS[mode],
    };
  });

  const isPresetTyped =
    leg.typedMinutes !== null && QUICK_MINUTES.includes(leg.typedMinutes);
  const ownOptions: PillOption<string>[] = [
    ...QUICK_MINUTES.map((minutes) => ({
      value: String(minutes),
      label: `${minutes} min`,
    })),
    {
      value: CUSTOM,
      label:
        leg.typedMinutes !== null && !isPresetTyped
          ? formatLegMinutes(leg.typedMinutes)
          : 'Other…',
    },
  ];
  const ownValue =
    isCustomOpen || (leg.typedMinutes !== null && !isPresetTyped)
      ? CUSTOM
      : isPresetTyped
        ? String(leg.typedMinutes)
        : null;

  const chooseOwn = (value: string) => {
    if (value === CUSTOM) {
      setIsCustomOpen(true);
      setDraft(leg.typedMinutes === null ? '' : String(leg.typedMinutes));
      return;
    }
    setIsCustomOpen(false);
    writeTyped(Number(value));
  };

  const notes = [
    !leg.isChosen &&
      (leg.mode === 'WALK' ? 'Close enough to walk' : 'The trip’s usual way'),
    leg.typedMinutes !== null && 'Set by hand',
    leg.typedMinutes === null &&
      googleAnswer.source === 'ROUTES' &&
      BETA_MODES.includes(leg.mode) &&
      'beta',
    leg.typedMinutes === null && isEstimate && 'Estimated from the distance',
    leg.typedMinutes === null &&
      isAnswered &&
      current.minutes === null &&
      leg.km > (REACH_KM[leg.mode] ?? Infinity) &&
      'Too far to time this way',
    leg.mode === 'TRANSIT' &&
      isAnswered &&
      googleAnswer.minutes === null &&
      'No transit times here',
    leg.typedMinutes === null &&
      ownLookups.length > 0 &&
      !isAnswered &&
      !isLoading &&
      'No time from Google right now',
    isBookedMode(leg.mode) &&
      leg.booking === null &&
      leg.typedMinutes === null &&
      (canBook
        ? `Add the ${BOOKED_NOUNS[leg.mode]} to see when it leaves`
        : 'Add your own time below'),
  ].filter((note): note is string => note !== false);

  const getViaAdds = () => {
    if (withStop === null || leg.typedMinutes !== null) return null;
    const through = getLegMinutes(
      { ...withStop, viaStayMinutes: 0, typedMinutes: null },
      answers,
    ).minutes;
    const straight = getLegMinutes(
      { ...direct, typedMinutes: null },
      answers,
    ).minutes;
    return through === null || straight === null
      ? null
      : Math.max(0, through - straight);
  };
  const viaAdds = getViaAdds();

  const directionsMode = DIRECTIONS_MODES[leg.mode];
  const handleNavigate = () =>
    directionsMode === null
      ? navigate({
          locationName: leg.to.name,
          address: null,
          latitude: leg.to.point.latitude,
          longitude: leg.to.point.longitude,
        })
      : directions(leg.from.point, leg.to.point, directionsMode);

  const isTight =
    leg.booking === null && isTightLeg(current.minutes, leg.gapMinutes);
  const isBookedLeg = canBook && isBookedMode(leg.mode);
  const gap = Math.max(0, leg.gapMinutes ?? 0);

  const writeUsualWay = () =>
    dispatch(
      setEventLeg({
        tripId: trip.id,
        eventId: leg.toEvent.id,
        travelFromPrevious: null,
        viaStayMinutes: null,
      }),
    )
      .unwrap()
      .then(() => true)
      .catch((error: unknown) => {
        showFailure(error);
        return false;
      });

  const useUsualWay = () => {
    if (leg.booking !== null) {
      setPending('USUAL');
      return;
    }
    setIsCustomOpen(false);
    setDraft('');
    void writeUsualWay();
  };

  const scheduleBookingDelete = (
    booking: BookedLeg,
    onUndo: (() => void) | null,
  ) =>
    deferAction(
      travelDeleteKey(booking.info.id),
      `Deleted the ${BOOKED_NOUNS[booking.mode]}`,
      async () => {
        try {
          await dispatch(
            deleteBetweenBooking({
              uid: currentUserId,
              trip,
              travelInfo: booking.info,
              clearsLegOf: null,
            }),
          ).unwrap();
          return null;
        } catch (removeError) {
          console.error(removeError);
          const message = getErrorMessage(
            removeError,
            `We couldn’t delete the ${BOOKED_NOUNS[booking.mode]}.`,
          );
          setFailure({
            message,
            raw:
              removeError instanceof Error
                ? removeError.message
                : String(removeError),
          });
          return message;
        }
      },
      onUndo,
    );

  const settleBooking = async (isDeleted: boolean) => {
    const target = pending;
    const booking = leg.booking;
    setPending(null);
    if (target === null || booking === null) return;
    if (target !== 'USUAL' && isBookedMode(target)) {
      if (isDeleted) scheduleBookingDelete(booking, null);
      setBookingMode(target);
      return;
    }
    const previous = {
      travelFromPrevious: leg.toEvent.travelFromPrevious,
      viaStayMinutes: leg.toEvent.viaStayMinutes,
    };
    setIsCustomOpen(false);
    setDraft('');
    const isWritten = await (target === 'USUAL'
      ? writeUsualWay()
      : write({
          mode: target,
          typedMinutes: null,
          viaStayMinutes:
            target === 'DRIVE' ? (leg.toEvent.viaStayMinutes ?? null) : null,
        }));
    if (!isWritten || !isDeleted) return;
    scheduleBookingDelete(
      booking,
      () =>
        void dispatch(
          setEventLeg({
            tripId: trip.id,
            eventId: leg.toEvent.id,
            ...previous,
          }),
        )
          .unwrap()
          .catch(showFailure),
    );
  };

  const handleChangeTime = () => {
    onClose();
    onChangeTime();
  };

  const leaveFlow = () => {
    setBookingMode(null);
    setIsFlowDirty(false);
  };
  const requestBack = useDiscardGuard({
    isDirty: isFlowDirty,
    onClose: leaveFlow,
  });
  const requestClose = useDiscardGuard({ isDirty: isFlowDirty, onClose });

  const held = leg.booking;
  const bookingSubtitle =
    held === null
      ? ''
      : [
          formatBookedTimes(trip, held)?.replace(/ → /g, '\u00a0→\u00a0') ??
            null,
          `${held.info.travellerIds.length}\u00a0going`,
        ]
          .filter((part): part is string => part !== null)
          .join(' · ');
  const fitLine =
    held === null
      ? null
      : (readBookedLegFit(trip, held, leg.fromEvent, leg.toEvent)?.text ??
        null);

  const noticeTitle =
    pending === null
      ? ''
      : `${pending === 'USUAL' ? 'Going back to the usual way.' : `Switching to ${MODE_NAMES[pending]}.`} What about the ${bookedNoun}?`;

  return (
    <DetailSheet
      isOpen
      onClose={requestClose}
      title={`${leg.from.name} to ${leg.to.name}`}
      viewKey={bookingMode === null ? 'leg' : 'booking'}
      footer={
        bookingMode === null ? (
          <Button
            type='button'
            variant='primary'
            className='w-full'
            disabled={pending !== null}
            onClick={handleNavigate}
          >
            {directionsMode === null ? 'Open in Maps' : 'Navigate'}
          </Button>
        ) : (
          <div ref={setFooterHost} />
        )
      }
    >
      {bookingMode !== null && leg.fromEvent !== null ? (
        <div className='space-y-4'>
          <BackHeading
            onBack={() => void requestBack()}
            title={
              leg.booking?.mode === bookingMode
                ? `The ${BOOKED_NOUNS[bookingMode]}`
                : `Add the ${BOOKED_NOUNS[bookingMode]}`
            }
          />
          <BetweenTravelFlow
            trip={trip}
            currentUserId={currentUserId}
            mode={bookingMode}
            stops={{ fromEvent: leg.fromEvent, toEvent: leg.toEvent }}
            existing={
              leg.booking?.mode === bookingMode ? leg.booking.info : null
            }
            attachedToEventId={
              leg.booking?.mode === bookingMode ? leg.toEvent.id : null
            }
            footerHost={footerHost}
            onDirty={() => setIsFlowDirty(true)}
            onCancel={() => void requestBack()}
            onClose={leaveFlow}
          />
        </div>
      ) : (
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            {formatLegDistance(leg.km)}
          </p>
          {isTight && current.minutes !== null && (
            <InlineNotice tone='warning' title='Tight on time'>
              <p>
                {gap === 0
                  ? `No gap before ${leg.to.name}, and getting there takes `
                  : `Only ${formatLegMinutes(gap)} before ${leg.to.name}, and getting there takes `}
                <span className='whitespace-nowrap'>
                  {formatLegMinutes(current.minutes)}
                </span>
                .
              </p>
              {canChange && (
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  className='mt-2'
                  onClick={handleChangeTime}
                >
                  Change when it starts
                </Button>
              )}
            </InlineNotice>
          )}
          {pending !== null && leg.booking !== null && (
            <InlineNotice tone='info' title={noticeTitle}>
              <div className='mt-3 flex flex-col items-start gap-3'>
                <Button
                  type='button'
                  variant='primary'
                  size='sm'
                  className={NOTICE_ACTION_CLASSES.info}
                  onClick={() => void settleBooking(false)}
                >
                  Keep the {bookedNoun} as its own row
                </Button>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  className={NOTICE_DESTRUCTIVE_CLASSES}
                  onClick={() => void settleBooking(true)}
                >
                  Delete the {bookedNoun}
                </Button>
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  className={NOTICE_QUIET_CLASSES.info}
                  onClick={() => setPending(null)}
                >
                  Never mind
                </Button>
              </div>
            </InlineNotice>
          )}
          {canChange && (
            <div className='space-y-2'>
              <p className='text-sm font-medium'>How are you getting there?</p>
              <PillGroup<LegMode>
                label='How are you getting there?'
                options={modeOptions}
                value={
                  pending === null || pending === 'USUAL' ? leg.mode : pending
                }
                onChange={chooseMode}
                wrapsNarrow
              />
              {leg.isChosen && (
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  onClick={useUsualWay}
                >
                  Use the usual way
                </Button>
              )}
            </div>
          )}
          {failure !== null && (
            <div className='space-y-1'>
              <p className='text-destructive text-sm' role='alert'>
                {failure.message}
              </p>
              <DebugDetails message={failure.raw} />
            </div>
          )}
          {held !== null && canChange && isBookedMode(held.mode) && (
            <div className='space-y-1'>
              <ActionRow
                isRoomy
                hasChevron
                icon={LEG_MODE_ICONS[held.mode]}
                label={formatBookedName(held.info)}
                subtitle={bookingSubtitle}
                onClick={() => setBookingMode(held.mode)}
              />
              <FlightStatusText
                trip={trip}
                booking={held.info}
                hasCheckedAt
                className='block px-3'
              />
              {fitLine !== null && (
                <p className='dark:text-warning px-3 text-sm text-amber-800'>
                  {fitLine}
                </p>
              )}
            </div>
          )}
          {(held === null || !canChange) && (
            <div className='bg-muted/60 border-border/60 space-y-1 rounded-lg border px-3 py-3'>
              <p className='font-medium'>{line}</p>
              {leg.booking !== null && (
                <FlightStatusText
                  trip={trip}
                  booking={leg.booking.info}
                  hasCheckedAt
                  className='block'
                />
              )}
              {notes.map((note) =>
                note === 'beta' ? (
                  <p
                    key={note}
                    className='text-muted-foreground flex items-center gap-1 text-sm'
                  >
                    Beta from Google
                    <HelpTip title='Walking and cycling times are in beta'>
                      Google is still testing walking and cycling times, so they
                      can miss paths or shortcuts. Change the time below if it
                      looks off.
                    </HelpTip>
                  </p>
                ) : (
                  <p key={note} className='text-muted-foreground text-sm'>
                    {note}
                  </p>
                ),
              )}
            </div>
          )}
          {canChange &&
            isBookedLeg &&
            isBookedMode(leg.mode) &&
            leg.booking === null && (
              <ActionRow
                isRoomy
                hasChevron
                icon={LEG_MODE_ICONS[leg.mode]}
                label={`Add the ${BOOKED_NOUNS[leg.mode]}`}
                onClick={() => setBookingMode(leg.mode as BookedMode)}
              />
            )}
          {canChange && !isBookedLeg && (
            <div className='space-y-2'>
              <p className='text-sm font-medium'>Your own travel time</p>
              <PillGroup<string>
                label='Your own travel time'
                options={ownOptions}
                value={ownValue}
                onChange={chooseOwn}
              />
              {isCustomOpen && (
                <Input
                  type='number'
                  inputMode='numeric'
                  min={MIN_TYPED_MINUTES}
                  max={MAX_TYPED_MINUTES}
                  value={draft}
                  placeholder='Minutes'
                  aria-label='Your own time in minutes'
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={saveDraft}
                  onKeyDown={(event) => event.key === 'Enter' && saveDraft()}
                />
              )}
              {isCustomOpen && (
                <p className='text-muted-foreground text-xs'>
                  Anything from 1 min to 24 h
                </p>
              )}
              {leg.typedMinutes !== null && (
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  onClick={() => {
                    setIsCustomOpen(false);
                    setDraft('');
                    writeTyped(null);
                  }}
                >
                  {isEstimate ? 'Use the estimate' : 'Use Google’s time'}
                </Button>
              )}
            </div>
          )}
          {canChange && viaOption !== null && (
            <label className='flex min-h-16 items-center gap-3'>
              <span className='min-w-0 flex-1'>
                <span className='block text-sm font-medium'>
                  Stop at the stay first
                </span>
                <span className='text-muted-foreground block text-sm'>
                  {leg.typedMinutes !== null
                    ? 'Your own travel time already covers any stop'
                    : viaAdds === null
                      ? `Swing by ${viaOption.name} on the way`
                      : `Adds ${formatLegMinutes(viaAdds)}`}
                </span>
              </span>
              <AppToggle
                checked={isViaOn}
                onCheckedChange={(checked) =>
                  write({
                    mode: leg.mode,
                    typedMinutes: leg.typedMinutes,
                    viaStayMinutes: checked ? 0 : null,
                  })
                }
                aria-label='Stop at the stay first'
              />
            </label>
          )}
          {canChange && !(isTight && current.minutes !== null) && (
            <div className='border-border border-t pt-2'>
              <ActionRow
                isRoomy
                hasChevron
                icon={<Clock aria-hidden='true' />}
                label={`Change when ${leg.to.name} starts`}
                onClick={handleChangeTime}
              />
            </div>
          )}
        </div>
      )}
    </DetailSheet>
  );
}

export default LegModeSheet;
