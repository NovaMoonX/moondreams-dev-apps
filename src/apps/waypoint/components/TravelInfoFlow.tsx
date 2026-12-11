import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronLeft } from 'lucide-react';

import AppSelect from '@/components/AppSelect';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import { NOTICE_QUIET_CLASSES } from '@/components/noticeActionClasses';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { airlinesQueryOptions } from '@/lib/airlines/airlinesQueries';
import {
  airportsQueryOptions,
  type AirportOption,
} from '@/lib/airports/airportsQueries';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { deferAction } from '@/lib/undo/deferredUndo';
import { useAppDispatch, useAppSelector } from '@/store';
import { generateUuid } from '@/utils';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { setNeverAskTravel } from '@apps/waypoint/hooks/useTravelAsk';
import {
  travelDeleteKey,
  travelLeaveKey,
  useShownTravelInfos,
} from '@apps/waypoint/hooks/useShownTravelInfos';
import {
  deleteTravelInfo,
  joinTravelInfo,
  leaveTravelInfo,
  saveTravelInfo,
  type TravelDraft,
} from '@apps/waypoint/store/actions/travelInfoActions';
import {
  lookUpFlight,
  type FlightLookupOutcome,
} from '@apps/waypoint/queries/flightLookup';
import type {
  FlightAirport,
  FoundFlight,
  TravelDirection,
  TravelEnd,
  TravelFlight,
  TravelInfo,
  TravelLeg,
  TravelLegKind,
  TravelWay,
  TripSpace,
} from '@apps/waypoint/types';
import {
  TRAVEL_WAY_LABELS,
  formatTravellerNames,
  formatMarkerTime,
  getJoinableJourneys,
  getJourneyFor,
  getTravelMarkers,
  getTripLeg,
  isTimedWay,
} from '@apps/waypoint/utils/travelInfo';
import {
  getAirportPlace,
  pickFoundFlight,
  toFlightEnd,
  toLocalDateTime,
  toTripDate,
  toTripDayIndex,
} from '@apps/waypoint/utils/flightStatus';

type Dir = Exclude<TravelDirection, 'BETWEEN'>;
type Way = Exclude<TravelWay, 'BOAT'>;
type Ground = 'TRAIN' | 'BUS';

interface TravelInfoFlowProps {
  trip: TripSpace;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
  /** Edits just this journey's direction, keeping its travellers. */
  travelInfoId?: string | null;
  direction?: Dir;
  /** Opened from the ask, so it offers a way to stop asking. */
  isAsked?: boolean;
  /** An Admin adding travel for this member, who hasn't added theirs. */
  forUid?: string | null;
}

interface Side {
  way: Way | null;
  ground: Ground;
  flightNumber: string;
  place: string;
  dayIndex: number;
  time: string;
  isJustMe: boolean;
  /** The day the flight leaves, asked before the lookup. */
  flightDayIndex: number;
  found: FoundLeg | null;
  /** The journey joined instead of one's own: `null` for one's own, `undefined` until asked. */
  joinId: string | null | undefined;
}

interface FoundLeg {
  key: string;
  flight: FoundFlight;
  leg: Pick<
    TravelLeg,
    | 'from'
    | 'to'
    | 'departDayIndex'
    | 'departTime'
    | 'departZone'
    | 'arriveDayIndex'
    | 'arriveTime'
    | 'arriveZone'
  >;
}

interface Lookup {
  key: string;
  outcome: FlightLookupOutcome;
  isFound: boolean;
}

const WAYS = Object.keys(TRAVEL_WAY_LABELS) as Way[];
const MAX_DAY_PILLS = 6;
const MAX_JOIN_PILLS = 6;
const OTHER_DAY = 'OTHER';
const OWN_JOURNEY = 'OWN';

const JOIN_DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const FLIGHT_RE = /^([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s*(\d{1,4})$/;
const AIRPORT_RE = /^[A-Z]{3}$/;
const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const getWeekday = (trip: TripSpace, dayIndex: number) => {
  const date = new Date(trip.startDate + dayIndex * 86_400_000);
  return `${WEEKDAY_FORMAT.format(date)} ${date.getUTCDate()}`;
};

const parseFlight = (text: string): TravelFlight | null => {
  const match = FLIGHT_RE.exec(text.trim().toUpperCase());
  return match === null
    ? null
    : {
        airlineIata: match[1],
        flightNumber: match[2],
        flightKey: match[1] + match[2],
      };
};

const toEnd = (text: string): TravelEnd | null => {
  const label = text.trim();
  return label === ''
    ? null
    : {
        label,
        code: AIRPORT_RE.test(label) ? label : null,
        placeId: null,
        latitude: null,
        longitude: null,
      };
};

const fromEnd = (end: TravelEnd | null) => end?.code ?? end?.label ?? '';

const toFlightText = (flight: TravelFlight | null) =>
  flight === null ? '' : `${flight.airlineIata} ${flight.flightNumber}`;

const toLookupKey = (side: Side) => {
  const flight = parseFlight(side.flightNumber);
  return flight === null ? null : `${flight.flightKey}_${side.flightDayIndex}`;
};

const getFoundLeg = (side: Side) =>
  side.way === 'FLYING' &&
  side.found !== null &&
  side.found.key === toLookupKey(side)
    ? side.found
    : null;

/** A found flight as trip-relative legs: each end's day and clock in its airport's zone, `null` where that is the trip's own. */
function toFoundLeg(
  trip: TripSpace,
  key: string,
  flight: FoundFlight,
): FoundLeg | null {
  const departZone = flight.origin?.zone ?? null;
  const arriveZone = flight.destination?.zone ?? null;
  if (
    flight.scheduledDepartAt === null ||
    flight.scheduledArriveAt === null ||
    departZone === null ||
    arriveZone === null
  ) {
    return null;
  }
  const depart = toLocalDateTime(flight.scheduledDepartAt, departZone);
  const arrive = toLocalDateTime(flight.scheduledArriveAt, arriveZone);
  const ownZone = (zone: string) => (zone === trip.timezone ? null : zone);
  return {
    key,
    flight,
    leg: {
      from: toFlightEnd(flight.origin),
      to: toFlightEnd(flight.destination),
      departDayIndex: toTripDayIndex(trip.startDate, depart.date),
      departTime: depart.time,
      departZone: ownZone(departZone),
      arriveDayIndex: toTripDayIndex(trip.startDate, arrive.date),
      arriveTime: arrive.time,
      arriveZone: ownZone(arriveZone),
    },
  };
}

const withAirportList =
  (airports: readonly AirportOption[]) =>
  (airport: FlightAirport | null): FlightAirport | null => {
    if (airport === null) return null;
    const known = airports.find((each) => each.iataCode === airport.iata);
    return {
      ...airport,
      city: airport.city ?? known?.city ?? null,
      name: airport.name ?? known?.name ?? null,
      zone: airport.zone ?? known?.timezone ?? null,
    };
  };

function toSide(dir: Dir, info: TravelInfo | null, lastDay: number): Side {
  const fresh: Side = {
    way: null,
    ground: 'TRAIN',
    flightNumber: '',
    place: '',
    dayIndex: dir === 'THERE' ? 0 : lastDay,
    time: '',
    isJustMe: false,
    flightDayIndex: dir === 'THERE' ? 0 : lastDay,
    found: null,
    joinId: undefined,
  };
  if (info === null) return fresh;
  const leg = getTripLeg(info);
  if (leg === null) return { ...fresh, way: info.way as Way, joinId: null };
  const isHome = dir === 'HOME';
  const day = isHome ? leg.departDayIndex : leg.arriveDayIndex;
  const end = isHome || info.way !== 'FLYING' ? leg.from : leg.to;
  return {
    way: info.way as Way,
    ground: leg.kind === 'BUS' ? 'BUS' : 'TRAIN',
    flightNumber: toFlightText(leg.flight),
    place: fromEnd(end),
    dayIndex: Math.min(Math.max(day ?? fresh.dayIndex, 0), lastDay),
    time: (isHome ? leg.departTime : leg.arriveTime) ?? '',
    isJustMe: false,
    flightDayIndex: leg.departDayIndex ?? day ?? fresh.flightDayIndex,
    found: null,
    joinId: null,
  };
}

const toShownDay = (day: number | null, fallback: number, lastDay: number) =>
  Math.min(Math.max(day ?? fallback, 0), lastDay);

const LEG_KINDS: Record<
  Exclude<Way, 'LIVES_THERE' | 'NOT_SURE'>,
  TravelLegKind
> = { FLYING: 'FLIGHT', DRIVING: 'DRIVE', TRAIN_OR_BUS: 'TRAIN' };

function toLegs(dir: Dir, side: Side, lastDay: number): TravelLeg[] {
  if (side.way === null || !isTimedWay(side.way)) return [];
  const isHome = dir === 'HOME';
  const isFlight = side.way === 'FLYING';
  const kind =
    side.way === 'TRAIN_OR_BUS'
      ? side.ground
      : LEG_KINDS[side.way as keyof typeof LEG_KINDS];
  const end = toEnd(side.place);
  const time = side.time === '' ? null : side.time;
  const found = getFoundLeg(side);
  if (found !== null) {
    const endKey = isHome ? 'from' : 'to';
    const dayKey = isHome ? 'departDayIndex' : 'arriveDayIndex';
    const foundEnd = found.leg[endKey];
    const foundDay = found.leg[dayKey];
    return [
      {
        id: generateUuid(),
        kind,
        ...found.leg,
        [endKey]: side.place.trim() === fromEnd(foundEnd) ? foundEnd : end,
        [dayKey]:
          foundDay !== null &&
          side.dayIndex === toShownDay(foundDay, 0, lastDay)
            ? foundDay
            : side.dayIndex,
        [isHome ? 'departTime' : 'arriveTime']: time,
        flight: parseFlight(side.flightNumber),
        operator: null,
        confirmationCode: null,
      },
    ];
  }
  return [
    {
      id: generateUuid(),
      kind,
      from: isHome || !isFlight ? end : null,
      to: !isHome && isFlight ? end : null,
      departDayIndex: isHome
        ? side.dayIndex
        : isFlight && parseFlight(side.flightNumber) !== null
          ? side.flightDayIndex
          : null,
      departTime: isHome ? time : null,
      departZone: null,
      arriveDayIndex: isHome ? null : side.dayIndex,
      arriveTime: isHome ? null : time,
      arriveZone: null,
      flight: isFlight ? parseFlight(side.flightNumber) : null,
      operator: null,
      confirmationCode: null,
    },
  ];
}

/** Changes only what the flow asks about, keeping the journey's other legs and details. */
function patchLegs(
  dir: Dir,
  side: Side,
  existing: TravelInfo | null,
  lastDay: number,
): TravelLeg[] {
  const leg = existing === null ? null : getTripLeg(existing);
  if (existing === null || leg === null || existing.way !== side.way) {
    return toLegs(dir, side, lastDay);
  }
  const fresh = toLegs(dir, side, lastDay)[0];
  if (fresh === undefined) return [];
  const index = dir === 'HOME' ? 0 : existing.legs.length - 1;
  if (getFoundLeg(side) !== null) {
    const replaced: TravelLeg = {
      ...fresh,
      id: leg.id,
      operator: leg.operator,
      confirmationCode: leg.confirmationCode,
    };
    return existing.legs.map((each, at) => (at === index ? replaced : each));
  }
  const isHome = dir === 'HOME';
  const isFlight = side.way === 'FLYING';
  const endKey = isHome || !isFlight ? 'from' : 'to';
  const dayKey = isHome ? 'departDayIndex' : 'arriveDayIndex';
  const timeKey = isHome ? 'departTime' : 'arriveTime';
  const oldDay = leg[dayKey];
  const shownOldDay = toShownDay(oldDay, isHome ? lastDay : 0, lastDay);
  const shownFlightDay = leg.departDayIndex ?? oldDay ?? 0;
  const patched: TravelLeg = {
    ...leg,
    kind: fresh.kind,
    ...(isFlight &&
    !isHome &&
    parseFlight(side.flightNumber) !== null &&
    side.flightDayIndex !== shownFlightDay
      ? { departDayIndex: side.flightDayIndex }
      : {}),
    [endKey]:
      side.place.trim() === fromEnd(leg[endKey]) ? leg[endKey] : fresh[endKey],
    [dayKey]: side.dayIndex === shownOldDay ? oldDay : side.dayIndex,
    [timeKey]: fresh[timeKey],
    flight: !isFlight
      ? leg.flight
      : side.flightNumber.trim().toUpperCase() === toFlightText(leg.flight)
        ? leg.flight
        : fresh.flight,
  };
  return existing.legs.map((each, at) => (at === index ? patched : each));
}

interface DayTimeFieldsProps {
  trip: TripSpace;
  dayCount: number;
  dayLabel: string;
  dayIndex: number;
  /** The first day offered: −1 offers the day before the trip. */
  firstDay?: number;
  time?: string;
  onDay: (dayIndex: number) => void;
  /** Without it the time field is left out. */
  onTime?: (time: string) => void;
}

function DayTimeFields({
  trip,
  dayCount,
  dayLabel,
  dayIndex,
  firstDay = 0,
  time = '',
  onDay,
  onTime,
}: DayTimeFieldsProps) {
  const [isOtherDay, setIsOtherDay] = useState(false);
  const days = Array.from(
    { length: dayCount - firstDay },
    (_, index) => index + firstDay,
  );
  const hasOtherDay = days.length > MAX_DAY_PILLS + 1;
  const pillDays = hasOtherDay ? days.slice(0, MAX_DAY_PILLS) : days;
  const isOnPill = !isOtherDay && pillDays.includes(dayIndex);
  const dayValue = isOnPill ? String(dayIndex) : hasOtherDay ? OTHER_DAY : null;
  return (
    <div className='space-y-4'>
      <div className='space-y-2 [&_[aria-pressed]]:min-w-11'>
        <p className='text-muted-foreground text-xs font-medium'>{dayLabel}</p>
        <PillGroup
          label={dayLabel}
          wrapsNarrow
          options={[
            ...pillDays.map((day) => ({
              value: String(day),
              label: getWeekday(trip, day),
              ariaLabel: getDayDateLabel(trip.startDate, day),
            })),
            ...(hasOtherDay
              ? [{ value: OTHER_DAY, label: 'Another day…' }]
              : []),
          ]}
          value={dayValue}
          onChange={(value) => {
            if (value === OTHER_DAY) {
              setIsOtherDay(true);
              return;
            }
            setIsOtherDay(false);
            onDay(Number(value));
          }}
        />
        {!isOnPill && hasOtherDay && (
          <AppSelect
            aria-label={dayLabel}
            options={days.map((day) => ({
              value: String(day),
              text: getDayDateLabel(trip.startDate, day),
            }))}
            value={String(dayIndex)}
            onChange={(value) => onDay(Number(value))}
          />
        )}
      </div>
      {onTime !== undefined && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Time (optional)
          </p>
          <Input
            type='time'
            variant='outline'
            aria-label='Time'
            value={time}
            onChange={(event) => onTime(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

const getPlaceCopy = (dir: Dir, way: Way) => {
  if (dir === 'HOME') {
    return way === 'FLYING'
      ? { label: 'Flying out of', placeholder: 'PHX' }
      : { label: 'Leaving from', placeholder: 'City or place' };
  }
  return way === 'FLYING'
    ? { label: 'Landing at', placeholder: 'PHX' }
    : {
        label: way === 'TRAIN_OR_BUS' ? 'From' : 'Leaving from',
        placeholder: 'City or place',
      };
};

type Who = { name: string; isOne: boolean } | null;

const getDetailsTitle = (dir: Dir, way: Way, who: Who) => {
  const subject = who === null ? 'you' : who.name;
  const does = who?.isOne ? 'does' : 'do';
  if (dir === 'HOME') return `When ${does} ${subject} head home?`;
  return way === 'FLYING'
    ? `When ${does} ${subject} land?`
    : `About when ${does} ${subject} get there?`;
};

function TravelInfoFlowBody({
  trip,
  currentUserId,
  isOpen,
  onClose,
  travelInfoId = null,
  direction,
  isAsked = false,
  forUid = null,
}: TravelInfoFlowProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const infos = useShownTravelInfos();
  const memberName = useMemberNames(trip);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const lastDay = Math.max(dayCount - 1, 0);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const queryClient = useQueryClient();
  const { data: airlines } = useQuery({
    ...airlinesQueryOptions(),
    enabled: isEasierPlanning,
  });

  const target =
    travelInfoId === null
      ? null
      : (infos.find((info) => info.id === travelInfoId) ?? null);
  const dirs: Dir[] =
    target !== null && target.direction !== 'BETWEEN'
      ? [target.direction]
      : direction !== undefined
        ? [direction]
        : ['THERE', 'HOME'];
  const selfId = forUid ?? currentUserId;
  const existingOf = (dir: Dir) => target ?? getJourneyFor(infos, selfId, dir);
  const nameOf = (uid: string) => memberName(uid) ?? 'Someone';
  const who: Who =
    forUid !== null
      ? { name: nameOf(forUid), isOne: true }
      : target === null || target.travellerIds.includes(currentUserId)
        ? null
        : {
            name: formatTravellerNames(target.travellerIds, nameOf),
            isOne: target.travellerIds.length === 1,
          };

  const othersOn = (info: TravelInfo | null) =>
    forUid !== null ||
    info === null ||
    !info.travellerIds.includes(currentUserId)
      ? []
      : info.travellerIds.filter((uid) => uid !== currentUserId);
  const canJoin = (dir: Dir) => {
    const existing = existingOf(dir);
    return (
      existing === null ||
      (existing.travellerIds.length === 1 &&
        existing.travellerIds[0] === selfId)
    );
  };
  const joinableOf = (dir: Dir) => {
    const way = sides[dir].way;
    return way === null || !canJoin(dir)
      ? []
      : getJoinableJourneys(infos, selfId, dir, way).slice(0, MAX_JOIN_PILLS);
  };
  const joinedOf = (dir: Dir) =>
    joinableOf(dir).find((info) => info.id === sides[dir].joinId) ?? null;
  const othersLine = (info: TravelInfo | null) =>
    formatTravellerNames(othersOn(info), (uid) => memberName(uid) ?? 'Someone');

  const [sides, setSides] = useState<Record<Dir, Side>>(() => ({
    THERE: toSide('THERE', existingOf('THERE'), lastDay),
    HOME: toSide('HOME', existingOf('HOME'), lastDay),
  }));
  const [savedKeys] = useState<Record<Dir, string | null>>(() => ({
    THERE: toLookupKey(sides.THERE),
    HOME: toLookupKey(sides.HOME),
  }));
  const [isTouched, setIsTouched] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLooking, setIsLooking] = useState(false);
  const [lookups, setLookups] = useState<Record<Dir, Lookup | null>>({
    THERE: null,
    HOME: null,
  });
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );

  const hasExisting = dirs.some((dir) => existingOf(dir) !== null);
  const requestClose = useDiscardGuard({
    isDirty: isTouched,
    isBusy: isSaving || isLooking,
    onClose,
  });

  const update = (dir: Dir, patch: Partial<Side>) => {
    setIsTouched(true);
    setSides((current) => ({
      ...current,
      [dir]: { ...current[dir], ...patch },
    }));
  };

  const save = async () => {
    setError(null);
    setIsSaving(true);
    try {
      await dirs
        .filter((dir) => sides[dir].way !== null)
        .reduce(async (previous, dir) => {
          await previous;
          const side = sides[dir];
          const existing = existingOf(dir);
          const joined = joinedOf(dir);
          if (joined !== null) {
            await dispatch(
              joinTravelInfo({
                uid: currentUserId,
                trip,
                travelInfo: joined,
                travellerId: selfId,
                own: existing,
              }),
            ).unwrap();
            return;
          }
          const isLeaving =
            existing !== null && side.isJustMe && othersOn(existing).length > 0;
          const draft: TravelDraft = {
            id: isLeaving ? null : (existing?.id ?? null),
            direction: dir,
            way: side.way as Way,
            travellerIds: isLeaving
              ? [currentUserId]
              : (existing?.travellerIds ?? [selfId]),
            legs: patchLegs(dir, side, existing, lastDay),
          };
          await (isLeaving
            ? dispatch(
                leaveTravelInfo({
                  uid: currentUserId,
                  trip,
                  travelInfo: existing,
                  replacement: draft,
                }),
              ).unwrap()
            : dispatch(
                saveTravelInfo({
                  uid: currentUserId,
                  trip,
                  draft,
                  existing,
                }),
              ).unwrap());
        }, Promise.resolve());
      addToast({ title: 'Travel saved', type: 'success' });
      onClose();
    } catch (saveError) {
      setError({
        message: getErrorMessage(saveError, "We couldn't save your travel."),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const leave = async (info: TravelInfo) => {
    const others = othersLine(info);
    const confirmed = await confirm({
      title: 'Take yourself off this travel?',
      message: `${others} ${othersOn(info).length === 1 ? 'stays' : 'stay'} on it.`,
      confirmText: 'Take me off',
      destructive: true,
    });
    if (!confirmed) return;
    deferAction(
      travelLeaveKey(info.id, currentUserId),
      'Took you off this travel',
      async () => {
        try {
          await dispatch(
            leaveTravelInfo({
              uid: currentUserId,
              trip,
              travelInfo: info,
              replacement: null,
            }),
          ).unwrap();
          return null;
        } catch (leaveError) {
          return getErrorMessage(leaveError, "We couldn't update this travel.");
        }
      },
    );
    onClose();
  };

  const remove = async () => {
    if (target === null) return;
    if (othersOn(target).length > 0) {
      await leave(target);
      return;
    }
    const confirmed = await confirm({
      title: 'Remove this travel',
      message: 'It will stop showing on the trip.',
      destructive: true,
    });
    if (!confirmed) return;
    deferAction(travelDeleteKey(target.id), 'Travel removed', async () => {
      try {
        await dispatch(
          deleteTravelInfo({ uid: currentUserId, trip, travelInfo: target }),
        ).unwrap();
        return null;
      } catch (removeError) {
        return getErrorMessage(removeError, "We couldn't remove this travel.");
      }
    });
    onClose();
  };

  const withStep = (dir: Dir): QuestionStep => {
    const side = sides[dir];
    const others = othersLine(existingOf(dir));
    return {
      id: `${dir}-with`,
      title: `Change it for ${others} too?`,
      summaryLabel:
        dir === 'THERE'
          ? 'Changes to the way there'
          : 'Changes to the way home',
      summaryValue: side.isJustMe ? 'Just mine' : `For you and ${others}`,
      isAnswered: true,
      render: ({ moveOn }) => (
        <PillGroup
          label='Who the change is for'
          wrapsNarrow
          options={[
            { value: 'ALL', label: 'Change for everyone on it' },
            { value: 'ME', label: 'Change just mine' },
          ]}
          value={side.isJustMe ? 'ME' : 'ALL'}
          onChange={(value) => {
            update(dir, { isJustMe: value === 'ME' });
            moveOn();
          }}
        />
      ),
    };
  };

  const wayStep = (dir: Dir): QuestionStep => {
    const side = sides[dir];
    return {
      id: `${dir}-way`,
      title: `How ${who?.isOne ? 'is' : 'are'} ${who === null ? 'you' : who.name} getting ${dir === 'THERE' ? 'there' : 'home'}?`,
      summaryLabel: dir === 'THERE' ? 'Getting there' : 'Getting home',
      summaryValue: side.way === null ? '' : TRAVEL_WAY_LABELS[side.way],
      isAnswered: side.way !== null,
      blocker: 'Pick one.',
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <PillGroup
            label='Ways to travel'
            wrapsNarrow
            options={WAYS.map((way) => ({
              value: way,
              label: TRAVEL_WAY_LABELS[way],
            }))}
            value={side.way}
            onChange={(way) => {
              update(dir, { way });
              moveOn();
            }}
          />
          {isAsked && (
            <SkipQuestionButton
              label='Don’t ask me again'
              note='You can still add it from the trip menu, under Your travel.'
              onSkip={() => {
                setNeverAskTravel(trip.id, currentUserId, true);
                addToast({ title: 'We won’t ask again', type: 'success' });
                onClose();
              }}
            />
          )}
        </div>
      ),
    };
  };

  const joinStep = (dir: Dir, way: Way): QuestionStep => {
    const side = sides[dir];
    const joined = joinedOf(dir);
    const noun =
      way === 'FLYING' ? 'flight' : way === 'DRIVING' ? 'car' : 'train or bus';
    const detailOf = (info: TravelInfo) => {
      const [marker] = getTravelMarkers([info]);
      if (marker === undefined) return null;
      const when = [
        JOIN_DAY_FORMAT.format(
          new Date(trip.startDate + marker.dayIndex * 86_400_000),
        ),
        formatMarkerTime(marker),
      ]
        .filter(Boolean)
        .join(' ');
      return [marker.flightLabel, when].filter(Boolean).join(' · ') || null;
    };
    const pillOf = (info: TravelInfo) =>
      [formatTravellerNames(info.travellerIds, nameOf), detailOf(info)]
        .filter(Boolean)
        .join(' · ');
    const joinedValue = (info: TravelInfo) =>
      [
        `With ${formatTravellerNames(info.travellerIds, nameOf)}`,
        detailOf(info),
      ]
        .filter(Boolean)
        .join(' · ');
    return {
      id: `${dir}-join`,
      title: `Same ${noun} as someone?`,
      summaryLabel: `Same ${noun}`,
      summaryValue:
        joined !== null
          ? joinedValue(joined)
          : side.joinId === null
            ? 'No'
            : 'Not answered yet',
      isAnswered: side.joinId === null || joined !== null,
      blocker: 'Pick one.',
      render: ({ moveOn }) => (
        <PillGroup
          label={`Same ${noun} as someone`}
          wrapsNarrow
          options={[
            ...joinableOf(dir).map((info) => ({
              value: info.id,
              label: pillOf(info),
            })),
            {
              value: OWN_JOURNEY,
              label: who === null ? 'No, my own' : 'No, their own',
            },
          ]}
          value={side.joinId === null ? OWN_JOURNEY : (joined?.id ?? null)}
          onChange={(value) => {
            update(dir, { joinId: value === OWN_JOURNEY ? null : value });
            moveOn();
          }}
        />
      ),
    };
  };

  const isFlightInvalid = (side: Side) =>
    side.flightNumber.trim() !== '' && parseFlight(side.flightNumber) === null;

  const savedStatusDetail = (dir: Dir) => {
    const existing = existingOf(dir);
    const key = toLookupKey(sides[dir]);
    if (existing === null || key === null || key !== savedKeys[dir])
      return undefined;
    return (
      <FlightStatusText
        trip={trip}
        hasCheckedAt
        marker={{
          key: existing.id,
          travelInfoId: existing.id,
          direction: dir,
          way: existing.way,
          travellerIds: existing.travellerIds,
          dayIndex: 0,
          time: null,
          place: null,
          flightLabel: null,
        }}
      />
    );
  };

  const flightStep = (dir: Dir): QuestionStep => {
    const side = sides[dir];
    const flight = parseFlight(side.flightNumber);
    return {
      id: `${dir}-flight`,
      title: `What’s ${who === null ? 'your' : `${who.name}’s`} flight ${dir === 'THERE' ? 'there' : 'home'}?`,
      summaryLabel: 'Flight',
      summaryValue:
        flight === null
          ? 'No flight number'
          : `${toFlightText(flight)} · ${getWeekday(trip, side.flightDayIndex)}`,
      summaryDetail: savedStatusDetail(dir),
      isAnswered: !isFlightInvalid(side),
      blocker: 'Use the airline letters and number, like WN 1477.',
      render: () => (
        <div className='space-y-4'>
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs font-medium'>
              Flight number (optional)
            </p>
            <Input
              variant='outline'
              aria-label='Flight number'
              placeholder='WN 1477'
              autoCapitalize='characters'
              value={side.flightNumber}
              onChange={(event) =>
                update(dir, { flightNumber: event.target.value })
              }
            />
            <p className='text-muted-foreground text-xs'>
              We’ll look up its airports and times.
            </p>
          </div>
          {flight !== null && (
            <DayTimeFields
              trip={trip}
              dayCount={dayCount}
              dayLabel='Flying on'
              firstDay={dir === 'THERE' ? -1 : 0}
              dayIndex={side.flightDayIndex}
              onDay={(flightDayIndex) =>
                update(dir, {
                  flightDayIndex,
                  ...(dir === 'HOME' ? { dayIndex: flightDayIndex } : {}),
                })
              }
            />
          )}
        </div>
      ),
    };
  };

  const fetchAirports = () =>
    queryClient
      .fetchQuery(airportsQueryOptions())
      .then((airports) => {
        clearFallback('waypoint.flightLookupAirports');
        return airports;
      })
      .catch((error: unknown): AirportOption[] => {
        reportFallback({
          key: 'waypoint.flightLookupAirports',
          feature: 'Flight lookup',
          wanted: 'The airport list, to fill a found flight’s city and zone',
          used: 'Only what the flight lookup itself returned',
          reason: 'The airport list could not be loaded',
          cause: {
            stage: 'airportsQuery',
            detail: getErrorMessage(error, String(error)),
          },
          facts: [],
        });
        return [];
      });

  const readLookup = async (
    key: string,
    flight: TravelFlight,
    date: string,
  ): Promise<{ outcome: FlightLookupOutcome; found: FoundLeg | null }> => {
    const [outcome, airports] = await Promise.all([
      lookUpFlight(trip.id, flight, date),
      fetchAirports(),
    ]);
    try {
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
      clearFallback('waypoint.flightLookupRead');
      return {
        outcome,
        found: picked === null ? null : toFoundLeg(trip, key, picked),
      };
    } catch (error) {
      const failure = getErrorMessage(error, String(error));
      reportFallback({
        key: 'waypoint.flightLookupRead',
        feature: 'Flight lookup',
        wanted: 'The found flight’s airports and times',
        used: 'The times the person types',
        reason: 'The lookup’s answer could not be read',
        cause: { stage: 'readFlightLookup', detail: failure },
        facts: [`${flight.airlineIata} ${flight.flightNumber}`, date],
      });
      return {
        outcome: { flights: [], skipped: 'FAILED', failure },
        found: null,
      };
    }
  };

  const findFlight = async (dir: Dir) => {
    const side = sides[dir];
    const flight = parseFlight(side.flightNumber);
    const key = toLookupKey(side);
    const kept = lookups[dir];
    if (
      isLooking ||
      flight === null ||
      key === null ||
      key === savedKeys[dir] ||
      (kept?.key === key && kept.outcome.skipped === null)
    ) {
      return false;
    }
    setIsLooking(true);
    try {
      const { outcome, found } = await readLookup(
        key,
        flight,
        toTripDate(trip.startDate, side.flightDayIndex),
      );
      setLookups((current) => ({
        ...current,
        [dir]: { key, outcome, isFound: found !== null },
      }));
      if (found !== null) {
        const isHome = dir === 'HOME';
        const end = isHome ? found.leg.from : found.leg.to;
        const day = isHome
          ? found.leg.departDayIndex
          : found.leg.arriveDayIndex;
        update(dir, {
          found,
          place: fromEnd(end),
          dayIndex: toShownDay(day, side.dayIndex, lastDay),
          time: (isHome ? found.leg.departTime : found.leg.arriveTime) ?? '',
        });
      }
      return true;
    } finally {
      setIsLooking(false);
    }
  };

  const findFlightThenAdvance = async (dir: Dir) => {
    await findFlight(dir);
    questions.advance();
  };

  const closeQuestion = () => {
    const dir = dirs.find((each) => questions.reopenedId === `${each}-flight`);
    questions.close();
    if (dir === undefined) return;
    void findFlight(dir).then((hasLooked) => {
      if (hasLooked) questions.reopen(`${dir}-details`);
    });
  };

  const airlineName = (iata: string) =>
    airlines?.find((airline) => airline.iataCode === iata)?.name ?? iata;

  const renderLookup = (dir: Dir) => {
    const side = sides[dir];
    const lookup = lookups[dir];
    if (lookup === null || lookup.key !== toLookupKey(side)) return null;
    const found = getFoundLeg(side);
    if (found !== null) {
      const { flight, leg } = found;
      const when = (
        airport: FlightAirport | null,
        dayIndex: number | null,
        time: string | null,
      ) =>
        [
          airport?.iata ?? null,
          dayIndex !== null && dayIndex !== leg.arriveDayIndex
            ? getWeekday(trip, dayIndex)
            : null,
          time === null ? null : formatClockTime(time),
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
            Leaves {when(flight.origin, leg.departDayIndex, leg.departTime)} ·
            Lands {when(flight.destination, null, leg.arriveTime)}
          </p>
          <p className='text-muted-foreground text-xs'>
            We filled in the times below. Change anything that’s off.
          </p>
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='mt-2'
            onClick={() => update(dir, { found: null })}
          >
            Not this flight
          </Button>
        </div>
      );
    }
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
                : `We couldn’t find ${side.flightNumber.trim().toUpperCase()} on ${getWeekday(trip, side.flightDayIndex).replace(' ', '\u00a0')}. Check the number and day, or type the times below.`;
    const isMiss = skipped === null && !lookup.isFound;
    return (
      <div className='space-y-1'>
        <InlineNotice tone='info'>
          <p>{message}</p>
          {isMiss && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className={join('mt-2', NOTICE_QUIET_CLASSES.info)}
              onClick={() => questions.reopen(`${dir}-flight`)}
            >
              Change flight or day
            </Button>
          )}
        </InlineNotice>
        {failure !== null && <DebugDetails message={failure} />}
      </div>
    );
  };

  const detailsStep = (dir: Dir, way: Way): QuestionStep => {
    const side = sides[dir];
    const placeCopy = getPlaceCopy(dir, way);
    const asksFlight = way === 'FLYING' && !isEasierPlanning;
    return {
      id: `${dir}-details`,
      title: getDetailsTitle(dir, way, who),
      summaryLabel: dir === 'THERE' ? 'Arriving' : 'Leaving',
      summaryValue: [
        `${getDayDateLabel(trip.startDate, side.dayIndex)}${
          side.dayIndex === 0
            ? ' (first day)'
            : side.dayIndex === lastDay
              ? ' (last day)'
              : ''
        }`,
        side.time === '' ? null : formatClockTime(side.time),
      ]
        .filter(Boolean)
        .join(' · '),
      isAnswered: !asksFlight || !isFlightInvalid(side),
      blocker: 'Use the airline letters and number, like WN 1477.',
      render: () => (
        <div className='space-y-4'>
          {way === 'FLYING' && isEasierPlanning && renderLookup(dir)}
          {way === 'TRAIN_OR_BUS' && (
            <PillGroup
              label='Train or bus'
              options={[
                { value: 'TRAIN', label: 'Train' },
                { value: 'BUS', label: 'Bus' },
              ]}
              value={side.ground}
              onChange={(ground) => update(dir, { ground })}
            />
          )}
          {asksFlight && (
            <div className='space-y-2'>
              <p className='text-muted-foreground text-xs font-medium'>
                Flight number (optional)
              </p>
              <Input
                variant='outline'
                aria-label='Flight number'
                placeholder='WN 1477'
                autoCapitalize='characters'
                value={side.flightNumber}
                onChange={(event) =>
                  update(dir, { flightNumber: event.target.value })
                }
              />
            </div>
          )}
          <div className='space-y-2'>
            <p className='text-muted-foreground text-xs font-medium'>
              {placeCopy.label} (optional)
            </p>
            <Input
              variant='outline'
              aria-label={placeCopy.label}
              placeholder={placeCopy.placeholder}
              value={side.place}
              onChange={(event) => update(dir, { place: event.target.value })}
            />
          </div>
          <DayTimeFields
            trip={trip}
            dayCount={dayCount}
            dayLabel={dir === 'THERE' ? 'Arrival day' : 'Leaving day'}
            dayIndex={side.dayIndex}
            time={side.time}
            onDay={(dayIndex) => update(dir, { dayIndex })}
            onTime={(time) => update(dir, { time })}
          />
        </div>
      ),
    };
  };

  const steps: QuestionStep[] = dirs.flatMap((dir) => {
    const way = sides[dir].way;
    const isJoining = joinedOf(dir) !== null;
    return [
      ...(othersOn(existingOf(dir)).length > 0 ? [withStep(dir)] : []),
      wayStep(dir),
      ...(way !== null && joinableOf(dir).length > 0
        ? [joinStep(dir, way)]
        : []),
      ...(way === 'FLYING' && isEasierPlanning && !isJoining
        ? [flightStep(dir)]
        : []),
      ...(way !== null && isTimedWay(way) && !isJoining
        ? [detailsStep(dir, way)]
        : []),
    ];
  });

  const questions = useQuestionFlow({
    steps,
    startFolded: hasExisting,
    initialOpenId:
      direction !== undefined && existingOf(direction)?.way === 'NOT_SURE'
        ? `${direction}-way`
        : null,
  });
  const goBack = hasExisting && questions.isReview ? null : questions.back;
  useBackStep(isOpen && goBack !== null && !isSaving && !isLooking, () =>
    goBack?.(),
  );

  const lastId = steps[steps.length - 1]?.id ?? null;
  const isLast =
    questions.open === null ||
    (questions.open.id === lastId && questions.open.isAnswered);
  const canSave = steps.every((step) => step.isAnswered);

  const primary = isLast ? (
    <Button
      type='button'
      loading={isSaving || isLooking}
      disabled={isSaving || isLooking || !canSave}
      onClick={() => void save()}
    >
      {isLooking ? 'Looking it up…' : hasExisting ? 'Save' : 'Add'}
    </Button>
  ) : (
    <Button
      type='button'
      loading={isLooking}
      disabled={!questions.open?.isAnswered || isLooking}
      onClick={() => {
        const openId = questions.open?.id ?? '';
        const dir = dirs.find((each) => openId === `${each}-flight`);
        if (dir === undefined) {
          questions.advance();
          return;
        }
        void findFlightThenAdvance(dir);
      }}
    >
      {isLooking ? 'Looking it up…' : 'Next'}
    </Button>
  );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={who === null ? 'Your travel' : `Travel for ${who.name}`}
    >
      <div className='flex flex-col gap-5'>
        <QuestionFlow flow={{ ...questions, close: closeQuestion }} />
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
            target !== null && (
              <DeleteIconButton
                label='Remove this travel'
                disabled={isSaving}
                onClick={() => void remove()}
              />
            )
          }
          cancelAction={
            goBack !== null ? (
              <Button
                type='button'
                variant='secondary'
                className='gap-1'
                disabled={isSaving}
                onClick={goBack}
              >
                <ChevronLeft className='size-4' aria-hidden='true' />
                Back
              </Button>
            ) : (
              <Button
                type='button'
                variant='secondary'
                disabled={isSaving}
                onClick={requestClose}
              >
                Cancel
              </Button>
            )
          }
          rightActions={primary}
        />
      </div>
    </FormSheet>
  );
}

/** Asks how the person gets to the trip and home again, one question at a time; the last tap saves. */
function TravelInfoFlow(props: TravelInfoFlowProps) {
  const isLoaded = useAppSelector(
    (state) =>
      state.waypoint.travelInfo.loaded &&
      state.waypoint.travelInfo.tripId === props.trip.id,
  );
  return isLoaded ? <TravelInfoFlowBody {...props} /> : null;
}

export default TravelInfoFlow;
