import { useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronLeft } from 'lucide-react';

import AppSelect from '@/components/AppSelect';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { deferAction } from '@/lib/undo/deferredUndo';
import { useAppDispatch, useAppSelector } from '@/store';
import { generateUuid } from '@/utils';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { setNeverAskTravel } from '@apps/waypoint/hooks/useTravelAsk';
import {
  travelDeleteKey,
  travelLeaveKey,
  useShownTravelInfos,
} from '@apps/waypoint/hooks/useShownTravelInfos';
import {
  deleteTravelInfo,
  leaveTravelInfo,
  saveTravelInfo,
  type TravelDraft,
} from '@apps/waypoint/store/actions/travelInfoActions';
import type {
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
  getJourneyFor,
  getTripLeg,
  isTimedWay,
} from '@apps/waypoint/utils/travelInfo';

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
}

interface Side {
  way: Way | null;
  ground: Ground;
  flightNumber: string;
  place: string;
  dayIndex: number;
  time: string;
  isJustMe: boolean;
}

const WAYS = Object.keys(TRAVEL_WAY_LABELS) as Way[];
const MAX_DAY_PILLS = 6;
const OTHER_DAY = 'OTHER';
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

function toSide(dir: Dir, info: TravelInfo | null, lastDay: number): Side {
  const fresh: Side = {
    way: null,
    ground: 'TRAIN',
    flightNumber: '',
    place: '',
    dayIndex: dir === 'THERE' ? 0 : lastDay,
    time: '',
    isJustMe: false,
  };
  if (info === null) return fresh;
  const leg = getTripLeg(info);
  if (leg === null) return { ...fresh, way: info.way as Way };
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
  };
}

const LEG_KINDS: Record<
  Exclude<Way, 'LIVES_THERE' | 'NOT_SURE'>,
  TravelLegKind
> = { FLYING: 'FLIGHT', DRIVING: 'DRIVE', TRAIN_OR_BUS: 'TRAIN' };

function toLegs(dir: Dir, side: Side): TravelLeg[] {
  if (side.way === null || !isTimedWay(side.way)) return [];
  const isHome = dir === 'HOME';
  const isFlight = side.way === 'FLYING';
  const kind =
    side.way === 'TRAIN_OR_BUS'
      ? side.ground
      : LEG_KINDS[side.way as keyof typeof LEG_KINDS];
  const end = toEnd(side.place);
  const time = side.time === '' ? null : side.time;
  return [
    {
      id: generateUuid(),
      kind,
      from: isHome || !isFlight ? end : null,
      to: !isHome && isFlight ? end : null,
      departDayIndex: isHome ? side.dayIndex : null,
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
    return toLegs(dir, side);
  }
  const fresh = toLegs(dir, side)[0];
  if (fresh === undefined) return [];
  const isHome = dir === 'HOME';
  const isFlight = side.way === 'FLYING';
  const endKey = isHome || !isFlight ? 'from' : 'to';
  const dayKey = isHome ? 'departDayIndex' : 'arriveDayIndex';
  const timeKey = isHome ? 'departTime' : 'arriveTime';
  const oldDay = leg[dayKey];
  const shownOldDay = Math.min(
    Math.max(oldDay ?? (isHome ? lastDay : 0), 0),
    lastDay,
  );
  const patched: TravelLeg = {
    ...leg,
    kind: fresh.kind,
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
  const index = isHome ? 0 : existing.legs.length - 1;
  return existing.legs.map((each, at) => (at === index ? patched : each));
}

interface DayTimeFieldsProps {
  trip: TripSpace;
  dayCount: number;
  dayLabel: string;
  dayIndex: number;
  time: string;
  onDay: (dayIndex: number) => void;
  onTime: (time: string) => void;
}

function DayTimeFields({
  trip,
  dayCount,
  dayLabel,
  dayIndex,
  time,
  onDay,
  onTime,
}: DayTimeFieldsProps) {
  const [isOtherDay, setIsOtherDay] = useState(false);
  const days = Array.from({ length: dayCount }, (_, index) => index);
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
}: TravelInfoFlowProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const infos = useShownTravelInfos();
  const memberName = useMemberNames(trip);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const lastDay = Math.max(dayCount - 1, 0);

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
  const existingOf = (dir: Dir) =>
    target ?? getJourneyFor(infos, currentUserId, dir);
  const who: Who =
    target === null || target.travellerIds.includes(currentUserId)
      ? null
      : {
          name: formatTravellerNames(
            target.travellerIds,
            (uid) => memberName(uid) ?? 'Someone',
          ),
          isOne: target.travellerIds.length === 1,
        };

  const othersOn = (info: TravelInfo | null) =>
    info === null || !info.travellerIds.includes(currentUserId)
      ? []
      : info.travellerIds.filter((uid) => uid !== currentUserId);
  const othersLine = (info: TravelInfo | null) =>
    formatTravellerNames(othersOn(info), (uid) => memberName(uid) ?? 'Someone');

  const [sides, setSides] = useState<Record<Dir, Side>>(() => ({
    THERE: toSide('THERE', existingOf('THERE'), lastDay),
    HOME: toSide('HOME', existingOf('HOME'), lastDay),
  }));
  const [isTouched, setIsTouched] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );

  const hasExisting = dirs.some((dir) => existingOf(dir) !== null);
  const requestClose = useDiscardGuard({
    isDirty: isTouched,
    isBusy: isSaving,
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
          const isLeaving =
            existing !== null && side.isJustMe && othersOn(existing).length > 0;
          const draft: TravelDraft = {
            id: isLeaving ? null : (existing?.id ?? null),
            direction: dir,
            way: side.way as Way,
            travellerIds: isLeaving
              ? [currentUserId]
              : (existing?.travellerIds ?? [currentUserId]),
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
      title: `Who are you travelling ${dir === 'THERE' ? 'there' : 'home'} with?`,
      summaryLabel: dir === 'THERE' ? 'Going with' : 'Heading home with',
      summaryValue: side.isJustMe ? 'Just me' : others,
      isAnswered: true,
      render: ({ moveOn }) => (
        <PillGroup
          label='Who you travel with'
          wrapsNarrow
          options={[
            { value: 'ALL', label: `Me and ${others}` },
            { value: 'ME', label: 'Just me' },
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

  const detailsStep = (dir: Dir, way: Way): QuestionStep => {
    const side = sides[dir];
    const placeCopy = getPlaceCopy(dir, way);
    const isFlightInvalid =
      way === 'FLYING' &&
      side.flightNumber.trim() !== '' &&
      parseFlight(side.flightNumber) === null;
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
      isAnswered: !isFlightInvalid,
      blocker: 'Use the airline letters and number, like WN 1477.',
      render: () => (
        <div className='space-y-4'>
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
          {way === 'FLYING' && (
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
    return [
      ...(othersOn(existingOf(dir)).length > 0 ? [withStep(dir)] : []),
      wayStep(dir),
      ...(way !== null && isTimedWay(way) ? [detailsStep(dir, way)] : []),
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
  useBackStep(isOpen && goBack !== null && !isSaving, () => goBack?.());

  const lastId = steps[steps.length - 1]?.id ?? null;
  const isLast =
    questions.open === null ||
    (questions.open.id === lastId && questions.open.isAnswered);
  const canSave = steps.every((step) => step.isAnswered);

  const primary = isLast ? (
    <Button
      type='button'
      loading={isSaving}
      disabled={isSaving || !canSave}
      onClick={() => void save()}
    >
      {hasExisting ? 'Save' : 'Add'}
    </Button>
  ) : (
    <Button
      type='button'
      disabled={!questions.open?.isAnswered}
      onClick={questions.advance}
    >
      Next
    </Button>
  );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={who === null ? 'Your travel' : `Travel for ${who.name}`}
    >
      <div className='flex flex-col gap-5'>
        <QuestionFlow flow={questions} />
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
