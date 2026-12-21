import { useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, ChevronUp } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import AppToggle from '@/components/AppToggle';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useNow } from '@/hooks/useNow';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { useShiftWithUndo } from '@apps/waypoint/hooks/useShiftWithUndo';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { FitWarnings } from '@apps/waypoint/components/WhereItFits';
import { selectTravelInfos } from '@apps/waypoint/store/selectors';
import { getEventFitBookings } from '@apps/waypoint/utils/bookedLegs';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { canChangeEvent } from '@apps/waypoint/utils/roleGuards';
import {
  canShiftWithinDay,
  formatShift,
  getStartMinutes,
  selectShiftFollowers,
  shiftEventFields,
  startingNow,
  toClock,
  toMinutes,
} from '@apps/waypoint/utils/shift';
import {
  checkTimeFit,
  getDayFitStops,
  getPastCheckNow,
  toFitStop,
  type FitStop,
} from '@apps/waypoint/utils/timeFit';
import { getEventTime } from '@apps/waypoint/utils/tripTime';

const DAY_MS = 86_400_000;
const PAST_MIDNIGHT = 'Runs past midnight: move it to another day instead';
const QUICK_SHIFTS = [
  { value: 'earlier-15', label: '15 min earlier', minutes: -15 },
  { value: 'later-15', label: '15 min later', minutes: 15 },
  { value: 'later-30', label: '30 min later', minutes: 30 },
  { value: 'later-60', label: '1 hour later', minutes: 60 },
] as const;

type Choice =
  | { kind: 'quick'; value: (typeof QUICK_SHIFTS)[number]['value'] }
  | { kind: 'time'; time: string }
  | { kind: 'now' };

const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

interface ChangeTimeSheetProps {
  trip: TripSpace;
  currentUserId: string;
  /** The event being changed, or `null` while the sheet is closed. */
  event: TimelineEvent | null;
  events: TimelineEvent[];
  /** Several chosen events that move together, `event` being the earliest; `null` for one event and what follows it. */
  selection?: TimelineEvent[] | null;
  onClose: () => void;
}

/** Moves an event, and optionally the later ones that share a person with it, by the same amount in one step. */
function ChangeTimeSheet({
  trip,
  currentUserId,
  event,
  events,
  selection = null,
  onClose,
}: ChangeTimeSheetProps) {
  const shiftWithUndo = useShiftWithUndo();
  const now = useNow(60_000);
  const travelInfos = useAppSelector(selectTravelInfos);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [isAlso, setIsAlso] = useState(false);
  const [isListOpen, setIsListOpen] = useState(false);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (event === null) {
    return null;
  }

  const isSelection = selection !== null && selection.length > 1;
  const memberIds = Object.keys(trip.members);
  const uidsOf = (candidate: TimelineEvent) =>
    getEventAttendeeIds(candidate, memberIds);
  const { startTime, endTime, dayIndex, timezone } = getEventTime(trip, event);
  const start = getStartMinutes(event);
  const keepTogether = (time: string) =>
    formatClockTime(time).replace(' ', '\u00a0');
  const meta = isSelection
    ? `${formatEventTitle(event)} and ${selection.length - 1} more · from ${
        startTime === null ? '' : keepTogether(startTime)
      }`
    : `${formatEventTitle(event)} · ${
        startTime === null ? '' : keepTogether(startTime)
      }${endTime === null ? '' : ` to ${keepTogether(endTime)}`}`;
  const weekday =
    dayIndex === null
      ? 'that day'
      : WEEKDAY_FORMAT.format(new Date(trip.startDate + dayIndex * DAY_MS));
  const startNow = startingNow(trip, event, now, events);

  const getMinutes = (picked: Choice | null) => {
    if (picked === null) return null;
    if (picked.kind === 'quick')
      return (
        QUICK_SHIFTS.find((shift) => shift.value === picked.value)?.minutes ??
        null
      );
    if (picked.kind === 'now') return startNow?.minutes ?? null;
    return picked.time === '' || start === null
      ? null
      : toMinutes(picked.time) - start;
  };
  const minutes = getMinutes(choice);
  const fits = minutes === null || canShiftWithinDay(event, minutes);

  const followers = (
    isSelection
      ? selection.filter((candidate) => candidate.id !== event.id)
      : selectShiftFollowers(events, event.id, uidsOf)
  ).filter((candidate) => canChangeEvent(trip, currentUserId, candidate));
  const movable = followers.filter(
    (candidate) => minutes === null || canShiftWithinDay(candidate, minutes),
  );
  const stays = followers.filter((candidate) => !movable.includes(candidate));
  const moving = isSelection
    ? movable
    : isAlso
      ? movable.filter((candidate) => !leftOut.includes(candidate.id))
      : [];
  const amount =
    minutes === null || minutes === 0 ? null : formatShift(minutes);

  const getFitLines = () => {
    if (minutes === null || minutes === 0 || !fits) return [];
    const shifted = (candidate: TimelineEvent) =>
      toFitStop(
        trip,
        { ...candidate, ...shiftEventFields(candidate, minutes) },
        memberIds,
      );
    const stop = shifted(event);
    if (stop === null) return [];
    const movingIds = [event.id, ...moving.map((candidate) => candidate.id)];
    const others = [
      ...getDayFitStops(trip, events, stop.startMs, timezone, movingIds),
      ...moving
        .map(shifted)
        .filter((candidate): candidate is FitStop => candidate !== null),
    ];
    const bookings = [event, ...moving]
      .flatMap((candidate) =>
        getEventFitBookings(trip, travelInfos, candidate.id),
      )
      .filter(
        (booking, index, all) =>
          all.findIndex(
            (other) =>
              other.fromId === booking.fromId &&
              other.toId === booking.toId &&
              other.departMs === booking.departMs &&
              other.arriveMs === booking.arriveMs,
          ) === index,
      );
    return checkTimeFit({
      stop,
      others,
      bookings,
      now:
        choice?.kind === 'now'
          ? null
          : getPastCheckNow(trip, stop.startMs, timezone, now),
    });
  };
  const fitLines = getFitLines();

  const footerLabel = () => {
    if (amount === null || minutes === null) return 'Choose a new time';
    if (moving.length > 0) return `Move ${moving.length + 1} events ${amount}`;
    return choice?.kind === 'time' || choice?.kind === 'now'
      ? `Move to ${formatClockTime(toClock((start ?? 0) + minutes))}`
      : `Move ${amount}`;
  };

  const handleSave = async () => {
    if (minutes === null || minutes === 0) return;
    setIsSaving(true);
    setFailure(null);
    try {
      await shiftWithUndo({
        trip,
        uid: currentUserId,
        events: [event, ...moving],
        minutes,
        isSelection,
        getTitle: ({ next }) => {
          const movedStart = getEventTime(trip, next[0]).startTime;
          return isSelection
            ? `Moved ${next.length} things ${amount ?? ''}`.trim()
            : `${event.title} now ${movedStart === null ? 'moved' : formatClockTime(movedStart)}${
                moving.length > 0 ? `, and ${moving.length} after it` : ''
              }`;
        },
      });
      onClose();
    } catch (error) {
      setFailure(
        getErrorMessage(error, "That didn't save. Try again in a moment."),
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      title={
        isSelection ? `Change time for ${selection.length}` : 'Change time'
      }
    >
      <div className='space-y-5'>
        <p className='text-muted-foreground text-sm text-pretty'>{meta}</p>
        <PillGroup
          label='Quick shifts'
          wrapsNarrow
          options={[
            ...(startNow
              ? [
                  {
                    value: 'now',
                    label: `Starting now · ${formatClockTime(startNow.startTime)}`,
                  },
                ]
              : []),
            ...QUICK_SHIFTS.filter((shift) =>
              canShiftWithinDay(event, shift.minutes),
            ).map((shift) => ({ value: shift.value, label: shift.label })),
          ]}
          value={
            choice?.kind === 'quick'
              ? choice.value
              : choice?.kind === 'now'
                ? 'now'
                : null
          }
          onChange={(value) => {
            if (value === 'now') {
              setChoice({ kind: 'now' });
              return;
            }
            const shift = QUICK_SHIFTS.find(
              (candidate) => candidate.value === value,
            );
            if (shift && canShiftWithinDay(event, shift.minutes)) {
              setChoice({ kind: 'quick', value: shift.value });
            }
          }}
        />
        {choice?.kind === 'now' && amount !== null && (
          <p className='text-muted-foreground -mt-3 text-xs'>{amount}</p>
        )}
        {QUICK_SHIFTS.some(
          (shift) => !canShiftWithinDay(event, shift.minutes),
        ) && (
          <p className='text-muted-foreground -mt-3 text-xs'>
            Shifts that cross midnight aren’t offered: move it to another day
            instead.
          </p>
        )}
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs font-medium'>
            Pick a new time
          </p>
          <Input
            type='time'
            variant='outline'
            aria-label='Pick a new time'
            value={choice?.kind === 'time' ? choice.time : ''}
            onChange={(input) =>
              setChoice(
                input.target.value === ''
                  ? null
                  : { kind: 'time', time: input.target.value },
              )
            }
          />
          {choice?.kind === 'time' && amount !== null && fits && (
            <p className='text-muted-foreground text-xs'>{amount}</p>
          )}
          {choice?.kind === 'time' && !fits && (
            <p className='text-muted-foreground text-xs'>{PAST_MIDNIGHT}</p>
          )}
        </div>
        {!isSelection && followers.length > 0 && (
          <div className='space-y-2'>
            <label className='flex items-center justify-between gap-3 text-sm font-medium'>
              Also shift what’s after it on {weekday}
              <AppToggle
                checked={isAlso}
                onCheckedChange={setIsAlso}
                aria-label={`Also shift what’s after it on ${weekday}`}
              />
            </label>
            {isAlso && (
              <>
                <Button
                  type='button'
                  variant='tertiary'
                  className='text-muted-foreground h-auto min-h-10 w-full justify-between gap-2 px-0! text-left text-xs font-normal'
                  aria-expanded={isListOpen}
                  onClick={() => setIsListOpen(!isListOpen)}
                >
                  <span className='min-w-0 flex-1 text-left'>
                    {moving.length === 0
                      ? 'Nothing else moves'
                      : isListOpen
                        ? `${moving.length} ${moving.length === 1 ? 'event' : 'events'} after it`
                        : moving
                            .map((item) => formatEventTitle(item))
                            .join(', ')}
                    {amount === null ? '' : ` · ${amount}`}
                  </span>
                  {isListOpen ? (
                    <ChevronUp className='size-4 shrink-0' />
                  ) : (
                    <ChevronDown className='size-4 shrink-0' />
                  )}
                </Button>
                {isListOpen && (
                  <ul className='border-border divide-border divide-y rounded-xl border'>
                    {movable.map((item) => (
                      <li
                        key={item.id}
                        className='flex items-center gap-3 px-3 py-2 text-sm'
                      >
                        <AppCheckbox
                          checked={!leftOut.includes(item.id)}
                          onCheckedChange={(checked) =>
                            setLeftOut(
                              checked
                                ? leftOut.filter((id) => id !== item.id)
                                : [...leftOut, item.id],
                            )
                          }
                          aria-label={formatEventTitle(item)}
                        />
                        <span className='min-w-0 flex-1 truncate'>
                          {formatEventTitle(item)}
                        </span>
                        <span className='text-muted-foreground text-xs'>
                          {formatClockTime(
                            getEventTime(trip, item).startTime ?? '00:00',
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {stays.length > 0 && (
                  <p className='text-muted-foreground text-xs'>
                    {stays.map((item) => formatEventTitle(item)).join(', ')}{' '}
                    stays where it is: it would run past midnight.
                  </p>
                )}
              </>
            )}
          </div>
        )}
        {isSelection && (
          <div className='space-y-1'>
            <p className='text-muted-foreground text-xs'>
              {moving.length === 0
                ? 'Nothing else moves'
                : `Also moving: ${moving.map((item) => formatEventTitle(item)).join(', ')}`}
              {amount === null ? '' : ` · ${amount}`}
            </p>
            {stays.length > 0 && (
              <p className='text-muted-foreground text-xs'>
                {stays.map((item) => formatEventTitle(item)).join(', ')} stays
                where it is: it would run past midnight.
              </p>
            )}
          </div>
        )}
        <FitWarnings lines={fitLines} />
        {failure !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{failure}</p>
            <DebugDetails message={failure} />
          </div>
        )}
        <ModalFooterActions
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving || minutes === null || minutes === 0 || !fits}
              onClick={() => void handleSave()}
            >
              {footerLabel()}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default ChangeTimeSheet;
