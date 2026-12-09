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
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { useAppDispatch, useAppSelector } from '@/store';
import { generateUuid } from '@/utils';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import {
  deleteTravelInfo,
  saveTravelInfo,
  type TravelDraft,
} from '@apps/waypoint/store/actions/travelInfoActions';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';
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
}

interface Side {
  way: Way | null;
  ground: Ground;
  flightNumber: string;
  place: string;
  dayIndex: number;
  time: string;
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

const getWeekday = (trip: TripSpace, dayIndex: number) =>
  WEEKDAY_FORMAT.format(new Date(trip.startDate + dayIndex * 86_400_000));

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

function toSide(dir: Dir, info: TravelInfo | null, lastDay: number): Side {
  const fresh: Side = {
    way: null,
    ground: 'TRAIN',
    flightNumber: '',
    place: '',
    dayIndex: dir === 'THERE' ? 0 : lastDay,
    time: '',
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
    flightNumber:
      leg.flight === null
        ? ''
        : `${leg.flight.airlineIata} ${leg.flight.flightNumber}`,
    place: fromEnd(end),
    dayIndex: Math.min(Math.max(day ?? fresh.dayIndex, 0), lastDay),
    time: (isHome ? leg.departTime : leg.arriveTime) ?? '',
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

const getDetailsTitle = (dir: Dir, way: Way) => {
  if (dir === 'HOME') return 'When do you head home?';
  return way === 'FLYING'
    ? 'When do you land?'
    : 'About when do you get there?';
};

/** Asks how the person gets to the trip and home again, one question at a time; the last tap saves. */
function TravelInfoFlow({
  trip,
  currentUserId,
  isOpen,
  onClose,
  travelInfoId = null,
  direction,
}: TravelInfoFlowProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const infos = useAppSelector(selectTravelInfos);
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
          const draft: TravelDraft = {
            id: existing?.id ?? null,
            direction: dir,
            way: side.way as Way,
            travellerIds: existing?.travellerIds ?? [currentUserId],
            legs: toLegs(dir, side),
          };
          await dispatch(
            saveTravelInfo({
              uid: currentUserId,
              trip,
              draft,
              existing,
            }),
          ).unwrap();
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

  const remove = async () => {
    if (target === null) return;
    const confirmed = await confirm({
      title: 'Remove this travel',
      message: 'It will stop showing on the trip.',
      destructive: true,
    });
    if (!confirmed) return;
    setError(null);
    setIsSaving(true);
    try {
      await dispatch(
        deleteTravelInfo({ uid: currentUserId, trip, travelInfo: target }),
      ).unwrap();
      addToast({ title: 'Travel removed', type: 'success' });
      onClose();
    } catch (removeError) {
      setError({
        message: getErrorMessage(
          removeError,
          "We couldn't remove this travel.",
        ),
        raw:
          removeError instanceof Error
            ? removeError.message
            : String(removeError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const wayStep = (dir: Dir): QuestionStep => {
    const side = sides[dir];
    return {
      id: `${dir}-way`,
      title:
        dir === 'THERE'
          ? 'How are you getting there?'
          : 'How are you getting home?',
      summaryLabel: dir === 'THERE' ? 'Getting there' : 'Getting home',
      summaryValue: side.way === null ? '' : TRAVEL_WAY_LABELS[side.way],
      isAnswered: side.way !== null,
      blocker: 'Pick one.',
      render: ({ moveOn }) => (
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
      title: getDetailsTitle(dir, way),
      summaryLabel: dir === 'THERE' ? 'Arriving' : 'Leaving',
      summaryValue: [
        getDayDateLabel(trip.startDate, side.dayIndex),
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
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Your travel'>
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

export default TravelInfoFlow;
