import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronLeft, Plane, Ticket } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import { MultiPillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { airlinesQueryOptions } from '@/lib/airlines/airlinesQueries';
import {
  airportsQueryOptions,
  type AirportOption,
} from '@/lib/airports/airportsQueries';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { deferAction } from '@/lib/undo/deferredUndo';
import { useAppDispatch } from '@/store';
import { generateUuid } from '@/utils';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import { DayTimeFields } from '@apps/waypoint/components/TravelInfoFlow';
import {
  fromEnd,
  getWeekday,
  parseFlight,
  toEnd,
  toFlightText,
  toFoundLeg,
  toNoBreak,
  withAirportList,
  type FoundLeg,
} from '@apps/waypoint/components/travelFlowHelpers';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import {
  travelDeleteKey,
  useShownTravelInfos,
} from '@apps/waypoint/hooks/useShownTravelInfos';
import {
  lookUpFlight,
  type FlightLookupOutcome,
} from '@apps/waypoint/queries/flightLookup';
import { setEventLeg } from '@apps/waypoint/store/actions/eventActions';
import {
  deleteBetweenBooking,
  saveBetweenBooking,
  type TravelDraft,
} from '@apps/waypoint/store/actions/travelInfoActions';
import type {
  FlightAirport,
  TimelineEvent,
  TravelInfo,
  TravelLeg,
  TripSpace,
} from '@apps/waypoint/types';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { formatBookedName } from '@apps/waypoint/utils/bookedLegs';
import {
  getAirportPlace,
  pickFoundFlight,
  toTripDate,
} from '@apps/waypoint/utils/flightStatus';

type BookedMode = 'FLIGHT' | 'BOAT';
type FlightExtra = 'airports' | 'code';

interface Lookup {
  key: string;
  outcome: FlightLookupOutcome;
  isFound: boolean;
}

interface Draft {
  flightNumber: string;
  flightDayIndex: number;
  found: FoundLeg | null;
  fromText: string;
  toText: string;
  operator: string;
  confirmation: string;
  departDay: number;
  departTime: string;
  arriveDay: number;
  arriveTime: string;
  travellerIds: string[];
}

interface BetweenTravelFlowProps {
  trip: TripSpace;
  currentUserId: string;
  mode: BookedMode;
  stops: { fromEvent: TimelineEvent; toEvent: TimelineEvent } | null;
  existing: TravelInfo | null;
  attachedToEventId: string | null;
  /** Leaves with nothing to ask: after a save or a delete. */
  onClose: () => void;
  /** Cancel, which the host guards when the person has typed something. */
  onCancel: () => void;
  onDirty: () => void;
  /** Where an inline flow's footer is drawn, in its host sheet's pinned footer. */
  footerHost?: HTMLElement | null;
}

const toLookupKey = (draft: Draft) => {
  const flight = parseFlight(draft.flightNumber);
  return flight === null ? null : `${flight.flightKey}_${draft.flightDayIndex}`;
};

const getFoundLeg = (draft: Draft) =>
  draft.found !== null && draft.found.key === toLookupKey(draft)
    ? draft.found
    : null;

const toDraft = (
  existing: TravelInfo | null,
  stops: BetweenTravelFlowProps['stops'],
  memberIds: string[],
): Draft => {
  const leg = existing?.legs[0] ?? null;
  const day = stops?.fromEvent.dayIndex ?? 0;
  return {
    flightNumber: toFlightText(leg?.flight ?? null),
    flightDayIndex: leg?.departDayIndex ?? day,
    found: null,
    fromText: fromEnd(leg?.from ?? null),
    toText: fromEnd(leg?.to ?? null),
    operator: leg?.operator ?? '',
    confirmation: leg?.confirmationCode ?? '',
    departDay: leg?.departDayIndex ?? day,
    departTime: leg?.departTime ?? '',
    arriveDay: leg?.arriveDayIndex ?? leg?.departDayIndex ?? day,
    arriveTime: leg?.arriveTime ?? '',
    travellerIds:
      existing?.travellerIds ??
      (stops === null
        ? []
        : getEventAttendeeIds(stops.toEvent, memberIds).filter((uid) =>
            memberIds.includes(uid),
          )),
  };
};

const toZone = (
  day: number,
  time: string,
  source: {
    day: number | null;
    time: string | null;
    zone: string | null;
  } | null,
) =>
  source !== null && source.day === day && source.time === time
    ? source.zone
    : null;

function toLeg(
  mode: BookedMode,
  draft: Draft,
  existingLeg: TravelLeg | null,
): TravelLeg {
  const found = mode === 'FLIGHT' ? getFoundLeg(draft) : null;
  const from = draft.fromText.trim();
  const to = draft.toText.trim();
  const operator = draft.operator.trim();
  const departSource =
    found !== null
      ? {
          day: found.leg.departDayIndex,
          time: found.leg.departTime,
          zone: found.leg.departZone,
        }
      : existingLeg === null
        ? null
        : {
            day: existingLeg.departDayIndex,
            time: existingLeg.departTime,
            zone: existingLeg.departZone,
          };
  const arriveSource =
    found !== null
      ? {
          day: found.leg.arriveDayIndex,
          time: found.leg.arriveTime,
          zone: found.leg.arriveZone,
        }
      : existingLeg === null
        ? null
        : {
            day: existingLeg.arriveDayIndex,
            time: existingLeg.arriveTime,
            zone: existingLeg.arriveZone,
          };
  const keptFrom = found?.leg.from ?? existingLeg?.from ?? null;
  const keptTo = found?.leg.to ?? existingLeg?.to ?? null;
  const flight = mode === 'FLIGHT' ? parseFlight(draft.flightNumber) : null;
  return {
    id: existingLeg?.id ?? generateUuid(),
    kind: mode === 'FLIGHT' ? 'FLIGHT' : 'BOAT',
    from: from === fromEnd(keptFrom) ? keptFrom : toEnd(from),
    to: to === fromEnd(keptTo) ? keptTo : toEnd(to),
    departDayIndex: draft.departDay,
    departTime: draft.departTime,
    departZone: toZone(draft.departDay, draft.departTime, departSource),
    arriveDayIndex: draft.arriveDay,
    arriveTime: draft.arriveTime,
    arriveZone: toZone(draft.arriveDay, draft.arriveTime, arriveSource),
    flight,
    operator: mode === 'BOAT' && operator !== '' ? operator : null,
    confirmationCode:
      draft.confirmation.trim() === '' ? null : draft.confirmation.trim(),
  };
}

const getIsBackwards = (draft: Draft) =>
  draft.departTime !== '' &&
  draft.arriveTime !== '' &&
  draft.departDay * 1440 + toMinutes(draft.departTime) >=
    draft.arriveDay * 1440 + toMinutes(draft.arriveTime);

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

function BetweenTravelFlow({
  trip,
  currentUserId,
  mode: newMode,
  stops,
  existing,
  attachedToEventId,
  onClose,
  onCancel,
  onDirty,
  footerHost,
}: BetweenTravelFlowProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const queryClient = useQueryClient();
  const memberName = useMemberNames(trip);
  const { data: airlines } = useQuery(airlinesQueryOptions());
  const mode: BookedMode = existing?.way === 'BOAT' ? 'BOAT' : newMode;
  const isFlight = mode === 'FLIGHT';
  const noun = isFlight ? 'flight' : 'boat';
  const memberIds = Object.keys(trip.members);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const [draft, setDraft] = useState(() => toDraft(existing, stops, memberIds));
  const [isSaving, setIsSaving] = useState(false);
  const [isLooking, setIsLooking] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );
  const [extras, setExtras] = useState<ReadonlySet<FlightExtra>>(() => {
    const first = existing?.legs[0] ?? null;
    return new Set<FlightExtra>([
      ...(first?.from != null || first?.to != null
        ? (['airports'] as const)
        : []),
      ...(first?.confirmationCode != null ? (['code'] as const) : []),
    ]);
  });
  const savingRef = useRef(false);

  const update = (patch: Partial<Draft>) => {
    onDirty();
    setDraft((current) => ({ ...current, ...patch }));
  };

  const fetchAirports = () =>
    queryClient
      .fetchQuery(airportsQueryOptions())
      .then((airports) => {
        clearFallback('waypoint.flightLookupAirports');
        return airports;
      })
      .catch((failure: unknown): AirportOption[] => {
        reportFallback({
          key: 'waypoint.flightLookupAirports',
          feature: 'Flight lookup',
          wanted: 'The airport list, to fill a found flight’s city and zone',
          used: 'Only what the flight lookup itself returned',
          reason: 'The airport list could not be loaded',
          cause: {
            stage: 'airportsQuery',
            detail: getErrorMessage(failure, String(failure)),
          },
          facts: [],
        });
        return [];
      });

  const findFlight = async () => {
    const flight = parseFlight(draft.flightNumber);
    const key = toLookupKey(draft);
    if (
      isLooking ||
      flight === null ||
      key === null ||
      (lookup?.key === key && lookup.outcome.skipped === null)
    ) {
      return;
    }
    setIsLooking(true);
    try {
      const date = toTripDate(trip.startDate, draft.flightDayIndex);
      const [outcome, airports] = await Promise.all([
        lookUpFlight(trip.id, flight, date),
        fetchAirports(),
      ]);
      const fill = withAirportList(airports);
      const picked = pickFoundFlight(
        outcome.flights.map((each) => ({
          ...each,
          origin: fill(each.origin),
          destination: fill(each.destination),
        })),
        date,
        (airport) => airport?.zone ?? null,
      );
      const found = picked === null ? null : toFoundLeg(trip, key, picked);
      setLookup({ key, outcome, isFound: found !== null });
      if (found !== null) {
        setExtras((current) => new Set([...current, 'airports' as const]));
        setDraft((current) => ({
          ...current,
          found,
          fromText: fromEnd(found.leg.from),
          toText: fromEnd(found.leg.to),
          departDay: found.leg.departDayIndex ?? current.departDay,
          departTime: found.leg.departTime ?? '',
          arriveDay: found.leg.arriveDayIndex ?? current.arriveDay,
          arriveTime: found.leg.arriveTime ?? '',
        }));
      }
    } catch (failure) {
      const detail = getErrorMessage(failure, String(failure));
      reportFallback({
        key: 'waypoint.flightLookupRead',
        feature: 'Flight lookup',
        wanted: 'The found flight’s airports and times',
        used: 'The times the person types',
        reason: 'The lookup’s answer could not be read',
        cause: { stage: 'readFlightLookup', detail },
        facts: [flight.flightKey, draft.flightDayIndex.toString()],
      });
      setLookup({
        key,
        outcome: { flights: [], skipped: 'FAILED', failure: detail },
        isFound: false,
      });
    } finally {
      setIsLooking(false);
    }
  };

  const undoAdd = async (
    saved: TravelInfo,
    previous: Pick<TimelineEvent, 'travelFromPrevious' | 'viaStayMinutes'>,
    toEventId: string,
  ) => {
    try {
      await dispatch(
        deleteBetweenBooking({
          uid: currentUserId,
          trip,
          travelInfo: saved,
          clearsLegOf: toEventId,
        }),
      ).unwrap();
      if (
        previous.travelFromPrevious !== null ||
        previous.viaStayMinutes !== null
      ) {
        await dispatch(
          setEventLeg({ tripId: trip.id, eventId: toEventId, ...previous }),
        ).unwrap();
      }
    } catch (undoError) {
      addToast({
        title: `Couldn’t undo adding the ${noun}`,
        description: getErrorMessage(undoError, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const betweenStops =
        existing?.betweenStops ??
        (stops === null
          ? null
          : { fromEventId: stops.fromEvent.id, toEventId: stops.toEvent.id });
      const travelDraft: TravelDraft = {
        id: existing?.id ?? null,
        direction: 'BETWEEN',
        way: isFlight ? 'FLYING' : 'BOAT',
        betweenStops,
        travellerIds: draft.travellerIds,
        legs: [toLeg(mode, draft, existing?.legs[0] ?? null)],
      };
      const previous =
        stops === null
          ? null
          : {
              travelFromPrevious: stops.toEvent.travelFromPrevious,
              viaStayMinutes: stops.toEvent.viaStayMinutes,
            };
      const saved = await dispatch(
        saveBetweenBooking({
          uid: currentUserId,
          trip,
          draft: travelDraft,
          existing,
          linksLegOf: existing === null ? (stops?.toEvent.id ?? null) : null,
        }),
      ).unwrap();
      if (existing === null && stops !== null && previous !== null) {
        addToast({
          title: `Added the ${noun}`,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () => void undoAdd(saved, previous, stops.toEvent.id),
          },
        });
      } else {
        addToast({
          title: existing === null ? `Added the ${noun}` : `Saved the ${noun}`,
          type: 'success',
        });
      }
      onClose();
    } catch (saveError) {
      setError({
        message: getErrorMessage(saveError, `We couldn’t save the ${noun}.`),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const remove = async () => {
    if (existing === null) return;
    const confirmed = await confirm({
      title: `Delete the ${noun}?`,
      message: `It stops showing on the trip for everyone on it.`,
      confirmText: `Delete the ${noun}`,
      destructive: true,
    });
    if (!confirmed) return;
    deferAction(
      travelDeleteKey(existing.id),
      `Deleted the ${noun}`,
      async () => {
        try {
          await dispatch(
            deleteBetweenBooking({
              uid: currentUserId,
              trip,
              travelInfo: existing,
              clearsLegOf: attachedToEventId,
            }),
          ).unwrap();
          return null;
        } catch (removeError) {
          return getErrorMessage(
            removeError,
            `We couldn’t delete the ${noun}.`,
          );
        }
      },
    );
    onClose();
  };

  const airlineName = (iata: string) =>
    airlines?.find((airline) => airline.iataCode === iata)?.name ?? iata;

  const renderLookup = () => {
    const found = getFoundLeg(draft);
    if (found !== null) {
      const { flight, leg } = found;
      const when = (airport: FlightAirport | null, time: string | null) =>
        [
          airport?.iata ?? null,
          time === null ? null : toNoBreak(formatClockTime(time)),
        ]
          .filter(Boolean)
          .join(', ');
      return (
        <div className='border-border space-y-1 rounded-xl border p-3'>
          <p className='font-medium'>
            {airlineName(flight.airlineIata)} {flight.flightNumber}
          </p>
          <p className='text-muted-foreground text-sm'>
            {getAirportPlace(flight.origin) ?? 'Somewhere'} to{' '}
            {getAirportPlace(flight.destination) ?? 'somewhere'}
          </p>
          <p className='text-sm'>
            Leaves {when(flight.origin, leg.departTime)} · Lands{' '}
            {when(flight.destination, leg.arriveTime)}
          </p>
          <p className='text-muted-foreground text-xs'>
            We filled in the times below. Change anything that’s off.
          </p>
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='mt-2'
            onClick={() => update({ found: null })}
          >
            Not this flight
          </Button>
        </div>
      );
    }
    if (lookup === null || lookup.key !== toLookupKey(draft)) return null;
    const { skipped, failure } = lookup.outcome;
    const message =
      skipped === 'MONTH_CAP'
        ? 'Flight lookups are paused until next month. Type the times below.'
        : skipped === 'PERSON_CAP'
          ? 'You’ve looked up lots of flights today. Type the times below.'
          : skipped === 'TOO_FAR'
            ? 'That flight is too far off to look up yet. Type the times below.'
            : skipped === 'FAILED' || skipped === 'NO_KEY'
              ? 'We couldn’t look up flights just now. Type the times below.'
              : lookup.isFound
                ? 'You set this flight aside. Check the times below.'
                : `We couldn’t find ${draft.flightNumber.trim().toUpperCase()} on ${getWeekday(trip, draft.flightDayIndex).replace(' ', ' ')}. Type the times instead.`;
    return (
      <div className='space-y-1'>
        <InlineNotice tone='info'>
          <p>{message}</p>
        </InlineNotice>
        {failure !== null && <DebugDetails message={failure} />}
      </div>
    );
  };

  const isFlightInvalid =
    draft.flightNumber.trim() !== '' &&
    parseFlight(draft.flightNumber) === null;
  const isBackwards = !isFlight && getIsBackwards(draft);
  const hasTimes = draft.departTime !== '' && draft.arriveTime !== '';

  const dayLabelOf = (day: number) => getDayDateLabel(trip.startDate, day);
  const clockOf = (time: string) => toNoBreak(formatClockTime(time));

  const timesSummary = [
    draft.departTime === '' ? null : `Leaves ${clockOf(draft.departTime)}`,
    draft.arriveTime === ''
      ? null
      : `${isFlight ? 'lands' : 'gets in'} ${clockOf(draft.arriveTime)}`,
  ]
    .filter(Boolean)
    .join(' · ');

  const extraChips = [
    { key: 'airports', label: 'Airports', icon: <Plane className='size-4' /> },
    {
      key: 'code',
      label: 'Confirmation code',
      icon: <Ticket className='size-4' />,
    },
  ];
  const hideExtra = (key: FlightExtra) =>
    setExtras(
      (current) => new Set([...current].filter((each) => each !== key)),
    );

  const flightStep: QuestionStep = {
    id: 'flight',
    title: 'Which flight?',
    summaryLabel: 'Flight',
    summaryValue:
      parseFlight(draft.flightNumber) === null
        ? 'Flight'
        : `${toFlightText(parseFlight(draft.flightNumber))} · ${getWeekday(trip, draft.flightDayIndex)}`,
    isAnswered: !isFlightInvalid,
    blocker: 'Use the airline letters and number, like AS 2140.',
    render: () => (
      <div className='space-y-4'>
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Flight number (optional)
          </p>
          <Input
            variant='outline'
            aria-label='Flight number'
            placeholder='AS 2140'
            autoCapitalize='characters'
            value={draft.flightNumber}
            onChange={(event) => update({ flightNumber: event.target.value })}
          />
          <p className='text-muted-foreground text-xs'>
            We’ll look up its airports and times.
          </p>
        </div>
        {parseFlight(draft.flightNumber) !== null && (
          <DayTimeFields
            isTimeRequired
            trip={trip}
            dayCount={dayCount}
            dayLabel='Flying on'
            firstDay={-1}
            dayIndex={draft.flightDayIndex}
            onDay={(flightDayIndex) =>
              update({
                flightDayIndex,
                departDay: flightDayIndex,
                arriveDay: flightDayIndex,
              })
            }
          />
        )}
      </div>
    ),
  };

  const flightTimesStep: QuestionStep = {
    id: 'times',
    title: 'When does it leave and land?',
    summaryLabel: 'Times',
    summaryValue: [dayLabelOf(draft.departDay), timesSummary]
      .filter(Boolean)
      .join(' · '),
    isAnswered: hasTimes,
    blocker: 'Add when it leaves and when it lands.',
    render: () => (
      <div className='space-y-4'>
        {renderLookup()}
        <DayTimeFields
          isTimeRequired
          trip={trip}
          dayCount={dayCount}
          dayLabel='Leaves on'
          firstDay={-1}
          dayIndex={draft.departDay}
          time={draft.departTime}
          onDay={(departDay) => update({ departDay })}
          onTime={(departTime) => update({ departTime })}
        />
        <DayTimeFields
          isTimeRequired
          trip={trip}
          dayCount={dayCount}
          dayLabel='Lands on'
          firstDay={-1}
          dayIndex={draft.arriveDay}
          time={draft.arriveTime}
          onDay={(arriveDay) => update({ arriveDay })}
          onTime={(arriveTime) => update({ arriveTime })}
        />
        {extras.has('airports') && (
          <RemovableField
            label='Airports'
            removeLabel='Remove airports'
            onRemove={() => {
              hideExtra('airports');
              update({ fromText: '', toText: '' });
            }}
          >
            <div className='grid grid-cols-2 gap-3'>
              <Input
                variant='outline'
                aria-label='Leaving from'
                placeholder='e.g. SEA'
                value={draft.fromText}
                onChange={(event) => update({ fromText: event.target.value })}
              />
              <Input
                variant='outline'
                aria-label='Landing at'
                placeholder='e.g. LAX'
                value={draft.toText}
                onChange={(event) => update({ toText: event.target.value })}
              />
            </div>
          </RemovableField>
        )}
        {extras.has('code') && (
          <RemovableField
            label='Confirmation code'
            removeLabel='Remove confirmation code'
            onRemove={() => {
              hideExtra('code');
              update({ confirmation: '' });
            }}
          >
            <Input
              variant='outline'
              aria-label='Confirmation code'
              value={draft.confirmation}
              onChange={(event) => update({ confirmation: event.target.value })}
            />
          </RemovableField>
        )}
        <AddFieldChips
          chips={extraChips.filter(
            (chip) => !extras.has(chip.key as FlightExtra),
          )}
          onAdd={(key) =>
            setExtras((current) => new Set([...current, key as FlightExtra]))
          }
        />
      </div>
    ),
  };

  const leavesStep: QuestionStep = {
    id: 'leaves',
    title: 'When does it leave?',
    summaryLabel: 'Leaves',
    summaryValue:
      draft.departTime === ''
        ? ''
        : `${dayLabelOf(draft.departDay)} · ${clockOf(draft.departTime)}`,
    isAnswered: draft.departTime !== '',
    blocker: 'Add when it leaves.',
    render: () => (
      <DayTimeFields
        isTimeRequired
        trip={trip}
        dayCount={dayCount}
        dayLabel='Leaves on'
        firstDay={-1}
        dayIndex={draft.departDay}
        time={draft.departTime}
        onDay={(departDay) =>
          update({
            departDay,
            arriveDay:
              draft.arriveDay === draft.departDay ? departDay : draft.arriveDay,
          })
        }
        onTime={(departTime) => update({ departTime })}
      />
    ),
  };

  const arrivesStep: QuestionStep = {
    id: 'arrives',
    title: 'When does it get in?',
    summaryLabel: 'Gets in',
    summaryValue:
      draft.arriveTime === ''
        ? ''
        : `${dayLabelOf(draft.arriveDay)} · ${clockOf(draft.arriveTime)}`,
    isAnswered: draft.arriveTime !== '' && !isBackwards,
    blocker:
      draft.arriveTime !== '' && isBackwards
        ? 'It has to get in after it leaves.'
        : 'Add when it gets in.',
    render: () => (
      <DayTimeFields
        isTimeRequired
        trip={trip}
        dayCount={dayCount}
        dayLabel='Gets in on'
        firstDay={-1}
        dayIndex={draft.arriveDay}
        time={draft.arriveTime}
        onDay={(arriveDay) => update({ arriveDay })}
        onTime={(arriveTime) => update({ arriveTime })}
      />
    ),
  };

  const whereStep: QuestionStep = {
    id: 'where',
    title: 'Which boat, and from where?',
    summaryLabel: 'Boat',
    summaryValue:
      [
        draft.operator.trim(),
        [draft.fromText.trim(), draft.toText.trim()]
          .filter(Boolean)
          .join(' to '),
      ]
        .filter(Boolean)
        .join(' · ') || 'Boat',
    isAnswered: true,
    render: () => (
      <div className='space-y-4'>
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Which boat (optional)
          </p>
          <Input
            variant='outline'
            aria-label='Which boat'
            placeholder='Washington State Ferries'
            value={draft.operator}
            onChange={(event) => update({ operator: event.target.value })}
          />
        </div>
        <div className='grid grid-cols-2 gap-3'>
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs font-medium'>
              From where (optional)
            </p>
            <Input
              variant='outline'
              aria-label='From where'
              placeholder='Seattle terminal'
              value={draft.fromText}
              onChange={(event) => update({ fromText: event.target.value })}
            />
          </div>
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs font-medium'>
              To where (optional)
            </p>
            <Input
              variant='outline'
              aria-label='To where'
              placeholder='Bainbridge terminal'
              value={draft.toText}
              onChange={(event) => update({ toText: event.target.value })}
            />
          </div>
        </div>
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Confirmation code (optional)
          </p>
          <Input
            variant='outline'
            aria-label='Confirmation code'
            value={draft.confirmation}
            onChange={(event) => update({ confirmation: event.target.value })}
          />
        </div>
      </div>
    ),
  };

  const whoStep: QuestionStep = {
    id: 'who',
    title: 'Who’s on it?',
    summaryLabel: 'Going',
    summaryValue:
      draft.travellerIds.length === 0
        ? ''
        : draft.travellerIds
            .map((uid) =>
              uid === currentUserId ? 'You' : (memberName(uid) ?? 'Someone'),
            )
            .join(', '),
    isAnswered: draft.travellerIds.length > 0,
    blocker: 'Pick who’s going.',
    render: () => (
      <div className='space-y-2'>
        <MultiPillGroup
          label='Who is going'
          showAll
          options={memberIds.map((uid) => ({
            value: uid,
            label:
              uid === currentUserId ? 'You' : (memberName(uid) ?? 'Someone'),
          }))}
          values={draft.travellerIds}
          onChange={(travellerIds) => update({ travellerIds })}
        />
        <p className='text-muted-foreground text-xs'>
          Anyone not on it keeps their own way between the stops.
        </p>
      </div>
    ),
  };

  const steps = isFlight
    ? [flightStep, flightTimesStep, whoStep]
    : [leavesStep, arrivesStep, whereStep, whoStep];
  const questions = useQuestionFlow({ steps, startFolded: existing !== null });
  const closeQuestion = () => {
    const isFlightQuestion = questions.reopenedId === 'flight';
    questions.close();
    if (isFlightQuestion) {
      void findFlight().then(() => questions.reopen('times'));
    }
  };

  const lastId = steps[steps.length - 1].id;
  const isLast =
    questions.open === null ||
    (questions.open.id === lastId && questions.open.isAnswered);
  const canSave = steps.every((step) => step.isAnswered);
  const goBack =
    existing !== null && questions.isReview ? null : questions.back;
  const isBusy = isSaving || isLooking;

  const primary = isLast ? (
    <Button
      type='button'
      loading={isBusy}
      disabled={isBusy || !canSave}
      onClick={() => void save()}
    >
      {existing === null ? `Add the ${noun}` : 'Save'}
    </Button>
  ) : (
    <Button
      type='button'
      loading={isLooking}
      disabled={!questions.open?.isAnswered || isLooking}
      onClick={() => {
        if (questions.open?.id !== 'flight') {
          questions.advance();
          return;
        }
        void findFlight().then(() => questions.advance());
      }}
    >
      {isLooking ? 'Looking it up…' : 'Next'}
    </Button>
  );

  const footer = (
    <ModalFooterActions
      top={
        error !== null && (
          <div className='mb-2 space-y-1'>
            <p className='text-destructive text-sm' role='alert'>
              {error.message}
            </p>
            <DebugDetails message={error.raw} />
          </div>
        )
      }
      note={questions.blocker}
      leftActions={
        existing !== null && (
          <div className='-ml-3'>
            <DeleteIconButton
              label={`Delete the ${noun}`}
              disabled={isSaving}
              onClick={() => void remove()}
            />
          </div>
        )
      }
      rightActions={
        <>
          {goBack !== null ? (
            <Button
              type='button'
              variant='secondary'
              className='gap-1'
              disabled={isBusy}
              onClick={goBack}
            >
              <ChevronLeft className='size-4' aria-hidden='true' />
              Back
            </Button>
          ) : (
            <Button
              type='button'
              variant='secondary'
              disabled={isBusy}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          {primary}
        </>
      }
    />
  );

  return (
    <div className='flex flex-col gap-5'>
      <div className='[&_h3[id^=question-]]:text-lg'>
        <QuestionFlow flow={{ ...questions, close: closeQuestion }} />
      </div>
      {footerHost === undefined
        ? footer
        : footerHost === null
          ? null
          : createPortal(footer, footerHost)}
    </div>
  );
}

function BetweenTravelSheet(
  props: Omit<BetweenTravelFlowProps, 'onCancel' | 'onDirty' | 'footerHost'>,
) {
  const [isDirty, setIsDirty] = useState(false);
  const requestClose = useDiscardGuard({ isDirty, onClose: props.onClose });
  const title =
    props.existing === null
      ? props.mode === 'FLIGHT'
        ? 'Add a flight'
        : 'Add a boat'
      : formatBookedName(props.existing);
  return (
    <FormSheet isOpen onClose={requestClose} title={title}>
      <BetweenTravelFlow
        {...props}
        onCancel={requestClose}
        onDirty={() => setIsDirty(true)}
      />
    </FormSheet>
  );
}

interface BetweenBookingSheetProps {
  trip: TripSpace;
  currentUserId: string;
  travelInfoId: string;
  onClose: () => void;
}

export function BetweenBookingSheet({
  trip,
  currentUserId,
  travelInfoId,
  onClose,
}: BetweenBookingSheetProps) {
  const infos = useShownTravelInfos();
  const existing = infos.find((info) => info.id === travelInfoId) ?? null;
  if (existing === null) return null;
  return (
    <BetweenTravelSheet
      trip={trip}
      currentUserId={currentUserId}
      mode={existing.way === 'BOAT' ? 'BOAT' : 'FLIGHT'}
      stops={null}
      existing={existing}
      attachedToEventId={null}
      onClose={onClose}
    />
  );
}

export default BetweenTravelFlow;
