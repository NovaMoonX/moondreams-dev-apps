import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ArrowDown, Clock } from 'lucide-react';
import { useMemo } from 'react';

import { useEventLeg } from '@apps/waypoint/hooks/useEventLeg';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { formatLegPhrase } from '@apps/waypoint/utils/legs';
import { toFitBooking } from '@apps/waypoint/utils/bookedLegs';
import {
  checkTimeFit,
  getDayFitStops,
  getPastCheckNow,
  type FitLine,
  type FitStop,
} from '@apps/waypoint/utils/timeFit';

const DAY_MS = 86_400_000;
const MAX_BETWEEN = 2;
const MAX_FIT_LINES = 3;
const WARNING_INK = 'dark:text-warning text-amber-800';
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: 'UTC',
});

type RowTone = 'stop' | 'new' | 'ghost';

interface FitRow {
  key: string;
  label: string;
  title: string;
  tone: RowTone;
  at: number;
}

interface FitSlice {
  key: string;
  heading: string | null;
  rows: FitRow[];
  note: string | null;
}

export interface WhereItWas {
  startMs: number;
  startLabel: string;
  dayIndex: number;
  zone: string | null;
}

/** The amber lines under a time: what it runs into, too little time there, already past. Never blocks. */
export function FitWarnings({
  lines,
  isCompact = false,
}: {
  lines: FitLine[];
  isCompact?: boolean;
}) {
  if (lines.length === 0) return null;
  return (
    <ul className='space-y-1' aria-live='polite'>
      {lines.map((line, index) => (
        <li
          key={`${line.kind}-${index}`}
          className={join(
            'flex items-start gap-1.5',
            isCompact ? 'text-xs' : 'text-sm',
            WARNING_INK,
          )}
        >
          <Clock
            className={join(
              'shrink-0',
              isCompact ? 'mt-px h-3.5 w-3.5' : 'mt-0.5 h-4 w-4',
            )}
            aria-hidden='true'
          />
          <span className='min-w-0 text-pretty'>{splitAtSpan(line.text)}</span>
        </li>
      ))}
    </ul>
  );
}

const splitAtSpan = (text: string) => {
  const at = text.lastIndexOf(' (');
  if (at < 0) return text;
  return [
    text.slice(0, at),
    ' ',
    <span key='span' className='whitespace-nowrap'>
      {text.slice(at + 1)}
    </span>,
  ];
};

const toRow = (stop: FitStop): FitRow => ({
  key: stop.id,
  label: stop.startLabel,
  title: stop.title,
  tone: 'stop',
  at: stop.startMs,
});

const TONE_ORDER: Record<RowTone, number> = { stop: 0, ghost: 1, new: 2 };

function buildRows(stops: FitStop[], marks: FitRow[]): FitRow[] {
  const times = marks.map((mark) => mark.at);
  const low = Math.min(...times);
  const high = Math.max(...times);
  const before = stops.filter((stop) => stop.startMs < low).at(-1);
  const between = stops
    .filter((stop) => stop.startMs >= low && stop.startMs <= high)
    .slice(0, MAX_BETWEEN);
  const after = stops.find((stop) => stop.startMs > high);
  return [...(before ? [before] : []), ...between, ...(after ? [after] : [])]
    .map(toRow)
    .concat(marks)
    .sort(
      (first, second) =>
        first.at - second.at ||
        TONE_ORDER[first.tone] - TONE_ORDER[second.tone],
    );
}

function buildSlices({
  stop,
  stops,
  was,
  wasStops,
  dayIndex,
  weekdayOf,
}: {
  stop: FitStop;
  stops: FitStop[];
  was: WhereItWas | null;
  wasStops: FitStop[];
  dayIndex: number;
  weekdayOf: (day: number) => string;
}): FitSlice[] {
  const newRow: FitRow = {
    key: 'new',
    label: stop.startLabel,
    title: stop.title,
    tone: 'new',
    at: stop.startMs,
  };
  const ghostRow = (at: WhereItWas): FitRow => ({
    key: 'ghost',
    label: `Was ${at.startLabel}`,
    title: stop.title,
    tone: 'ghost',
    at: at.startMs,
  });
  const emptyNote =
    stops.length === 0 ? `Nothing else on ${weekdayOf(dayIndex)} yet` : null;
  if (was !== null && was.dayIndex !== dayIndex) {
    return [
      {
        key: 'leaving',
        heading: `Leaving ${weekdayOf(was.dayIndex)}`,
        rows: buildRows(wasStops, [ghostRow(was)]),
        note:
          wasStops.length === 0
            ? `${weekdayOf(was.dayIndex)} is free after this`
            : null,
      },
      {
        key: 'moving',
        heading: `Moving to ${weekdayOf(dayIndex)}`,
        rows: buildRows(stops, [newRow]),
        note: emptyNote,
      },
    ];
  }
  const isMoved = was !== null && was.startMs !== stop.startMs;
  return [
    {
      key: 'day',
      heading: null,
      rows: buildRows(
        stops,
        isMoved && was ? [ghostRow(was), newRow] : [newRow],
      ),
      note: isMoved ? null : emptyNote,
    },
  ];
}

function FitRowLine({
  row,
  isWarning,
  hasArrow,
}: {
  row: FitRow;
  isWarning: boolean;
  hasArrow: boolean;
}) {
  return (
    <li
      className={join(
        'flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-sm',
        row.tone === 'new' && 'bg-secondary border-[1.5px] border-dashed',
        row.tone === 'new' &&
          (isWarning
            ? 'dark:border-warning border-amber-600'
            : 'border-primary'),
        row.tone === 'ghost' &&
          'border-muted-foreground/60 border border-dashed opacity-50',
      )}
    >
      <span
        className={join(
          'shrink-0 tabular-nums',
          row.tone === 'stop' ? 'text-muted-foreground' : 'font-medium',
          row.tone === 'ghost' && 'text-xs',
        )}
      >
        {row.label}
      </span>
      <span
        className={join(
          'min-w-0 flex-1 truncate',
          row.tone === 'stop' && 'text-muted-foreground',
        )}
      >
        {row.title}
      </span>
      {hasArrow && (
        <ArrowDown
          className='text-muted-foreground h-3.5 w-3.5 shrink-0'
          aria-label='moves to'
        />
      )}
    </li>
  );
}

/**
 * Where a chosen time lands on its day: the stop before and after, the new place outlined, the old one faint when
 * editing ("Was 7:30 PM"), and two slices when it moves day. The amber lines sit above it.
 */
export function WhereItFits({
  trip,
  events,
  ownId,
  stop,
  zone,
  dayIndex,
  was,
  now,
  extraLines = [],
}: {
  trip: TripSpace;
  events: TimelineEvent[];
  ownId: string | null;
  stop: FitStop;
  zone: string | null;
  dayIndex: number;
  was: WhereItWas | null;
  now: number;
  /** Lines the caller worked out itself (a closed venue), shown first. */
  extraLines?: FitLine[];
}) {
  const wasStartMs = was?.startMs ?? null;
  const wasZone = was?.zone ?? null;
  const stops = useMemo(
    () =>
      getDayFitStops(
        trip,
        events,
        stop.startMs,
        zone,
        ownId === null ? [] : [ownId],
      ),
    [trip, events, stop.startMs, zone, ownId],
  );
  const wasStops = useMemo(
    () =>
      wasStartMs === null
        ? []
        : getDayFitStops(
            trip,
            events,
            wasStartMs,
            wasZone,
            ownId === null ? [] : [ownId],
          ),
    [trip, events, wasStartMs, wasZone, ownId],
  );
  const { leg, outLeg, minutes } = useEventLeg(trip, ownId, dayIndex);
  const bookings = [leg, outLeg].flatMap((each) =>
    each?.booking == null
      ? []
      : [toFitBooking(trip, each.booking, each.fromEventId, each.toEvent.id)],
  );
  const travel =
    leg !== null && leg.fromEvent !== null && minutes !== null
      ? {
          fromId: leg.fromEvent.id,
          minutes,
          phrase: formatLegPhrase(leg.mode, minutes),
        }
      : null;
  const isChanged = was === null || was.startMs !== stop.startMs;
  const lines = [
    ...extraLines,
    ...checkTimeFit({
      stop,
      others: stops,
      now: isChanged ? getPastCheckNow(trip, stop.startMs, zone, now) : null,
      travel,
      bookings,
    }),
  ].slice(0, MAX_FIT_LINES);
  const weekdayOf = (day: number) =>
    WEEKDAY_FORMAT.format(new Date(trip.startDate + day * DAY_MS));
  const slices = buildSlices({
    stop,
    stops,
    was,
    wasStops,
    dayIndex,
    weekdayOf,
  });
  return (
    <div className='space-y-2'>
      <FitWarnings lines={lines} />
      <div className='bg-muted/60 space-y-3 rounded-2xl p-3'>
        {slices.map((slice) => (
          <div key={slice.key} className='space-y-1'>
            {slice.heading && (
              <p className='text-muted-foreground text-xs font-medium'>
                {slice.heading}
              </p>
            )}
            <ul className='space-y-1'>
              {slice.rows.map((row, index) => (
                <FitRowLine
                  key={row.key}
                  row={row}
                  isWarning={lines.length > 0}
                  hasArrow={
                    row.tone === 'ghost' &&
                    slice.rows[index + 1]?.tone === 'new'
                  }
                />
              ))}
            </ul>
            {slice.note && (
              <p className='text-muted-foreground px-2 text-xs'>{slice.note}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
