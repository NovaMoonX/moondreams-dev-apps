import {
  Button,
  DropdownMenuFactories,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, MoreHorizontal, Signpost } from 'lucide-react';

import EllipsisDropdown from '@/components/EllipsisDropdown';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import {
  selectPlanningSoFar,
  type TripSoFarDay,
} from '@apps/waypoint/store/tripSoFarSelectors';
import type { TripSpace } from '@apps/waypoint/types';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';

const { option } = DropdownMenuFactories;

const LIST_DAYS_MAX = 5;
const STRIP_ROW_DAYS_MAX = 14;
const STRIP_WEEK_DAYS = 7;
const NEEDS_ROWS_MAX = 3;
const STARTED_META_MS = 3 * 86_400_000;

const startedDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const initialFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'narrow',
  timeZone: 'UTC',
});

interface TripSoFarProps {
  trip: TripSpace;
  onOpenDay: (dayIndex: number) => void;
  onSeeAll: () => void;
  /** Offered to an Admin while the plan holds fewer than three things; leaves planning for collecting ideas. */
  onStopPlanning?: () => void;
  /** True while the start's Undo runs: its ideas aren't on the days yet, so no day is called empty. */
  isStarting?: boolean;
}

function getMeta(day: TripSoFarDay) {
  const [first, second, ...rest] = day.names;
  const things =
    day.names.length === 0
      ? 'Nothing yet'
      : day.names.length === 1
        ? `${first}, nothing else yet`
        : `${first}, ${second}${rest.length > 0 ? ` +${rest.length}` : ''}`;
  return day.toDecide > 0 ? `${things} · ${day.toDecide} to decide` : things;
}

function getSummary(
  dayCount: number,
  withThings: number,
  toDecide: number,
  open: number,
) {
  const parts = [
    `${withThings} with things`,
    ...(toDecide > 0 ? [`${toDecide} to decide`] : []),
    ...(open > 0 ? [`${open} open`] : []),
  ];
  return `${dayCount} days · ${parts.join(', ')}`;
}

function DayRow({
  trip,
  day,
  onOpenDay,
}: {
  trip: TripSpace;
  day: TripSoFarDay;
  onOpenDay: (dayIndex: number) => void;
}) {
  const isOpenDay = day.isEmpty;
  const stamp = trip.startDate + day.dayIndex * 86_400_000;
  return (
    <li className='flex min-h-16 items-center'>
      <Button
        type='button'
        variant='tertiary'
        onClick={() => onOpenDay(day.dayIndex)}
        className='min-h-16 min-w-0 flex-1 justify-start gap-3 px-0! py-2 text-left'
      >
        <span
          className={join(
            'flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl',
            isOpenDay
              ? 'border-border text-muted-foreground border border-dashed'
              : 'bg-muted text-foreground',
          )}
        >
          <span className='text-[11px] leading-3.5 font-semibold uppercase'>
            {weekdayFormatter.format(stamp)}
          </span>
          <span className='text-base leading-5 font-semibold tabular-nums'>
            {new Date(stamp).getUTCDate()}
          </span>
        </span>
        <span className='min-w-0 flex-1'>
          <span className='block truncate text-sm font-medium'>
            {getDayDateLabel(trip.startDate, day.dayIndex)}
          </span>
          <span className='text-muted-foreground block truncate text-xs'>
            {getMeta(day)}
          </span>
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    </li>
  );
}

function getTileTone(day: TripSoFarDay) {
  if (day.isEmpty) {
    return 'border-border text-muted-foreground bg-transparent';
  }
  if (day.toDecide > 0) {
    return 'bg-muted text-foreground border-border border-dashed';
  }
  return 'bg-muted text-foreground border-transparent';
}

function DayTile({
  trip,
  day,
  onOpenDay,
}: {
  trip: TripSpace;
  day: TripSoFarDay;
  onOpenDay: (dayIndex: number) => void;
}) {
  const stamp = trip.startDate + day.dayIndex * 86_400_000;
  const status = day.isEmpty
    ? 'nothing yet'
    : day.toDecide > 0
      ? `${day.toDecide} to decide`
      : null;
  return (
    <Button
      type='button'
      variant='base'
      onClick={() => onOpenDay(day.dayIndex)}
      aria-label={`${getDayDateLabel(trip.startDate, day.dayIndex)}${status ? `, ${status}` : ''}`}
      className={join(
        "relative flex h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-[9px] border p-0! before:absolute before:-inset-x-0.5 before:inset-y-0 before:content-['']",
        getTileTone(day),
      )}
    >
      <span className='text-[11px] leading-3.5 font-semibold uppercase'>
        {initialFormatter.format(stamp)}
      </span>
      <span className='text-xs leading-4 font-semibold tabular-nums'>
        {new Date(stamp).getUTCDate()}
      </span>
    </Button>
  );
}

function TripSoFar({
  trip,
  onOpenDay,
  onSeeAll,
  onStopPlanning,
  isStarting = false,
}: TripSoFarProps) {
  const data = useAppSelector((state) => selectPlanningSoFar(state, trip.id));
  const now = useNow();
  const starter = useUserInfo(trip.planningStartedBy);

  if (!data) {
    return null;
  }

  const startedAt = trip.planningStartedAt;
  const startedMeta =
    startedAt !== null && now < startedAt + STARTED_META_MS
      ? `${getMemberFirstName(starter?.displayName, 'Someone')} started planning · ${startedDateFormatter.format(startedAt)}`
      : null;
  const firstEmpty = isStarting
    ? null
    : (data.days.find((day) => day.isEmpty) ?? null);

  const needing = data.days
    .filter((day) => day.isEmpty || day.toDecide > 0)
    .slice(0, NEEDS_ROWS_MAX);

  return (
    <section className='flex flex-col gap-1'>
      <SectionHeader
        title='The trip so far'
        action={
          onStopPlanning && (
            <EllipsisDropdown
              ariaLabel='More for the trip so far'
              variant='tertiary'
              className='size-10!'
              icon={<MoreHorizontal className='h-5 w-5' />}
              items={[
                option({
                  label: 'Back to collecting ideas',
                  value: 'stop',
                }),
              ]}
              onItemSelect={onStopPlanning}
            />
          )
        }
      />
      {startedMeta !== null && (
        <p className='text-muted-foreground -mt-1 text-sm'>{startedMeta}</p>
      )}
      {firstEmpty !== null && (
        <Button
          type='button'
          variant='tertiary'
          onClick={() => onOpenDay(firstEmpty.dayIndex)}
          className='min-h-14 min-w-0 justify-start gap-3 px-0! py-2 text-left'
        >
          <span className='bg-secondary text-secondary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl'>
            <Signpost className='h-5 w-5' aria-hidden='true' />
          </span>
          <span className='min-w-0 flex-1'>
            {`${
              data.dayCount <= LIST_DAYS_MAX
                ? weekdayFormatter.format(
                    trip.startDate + firstEmpty.dayIndex * 86_400_000,
                  )
                : getDayDateLabel(trip.startDate, firstEmpty.dayIndex)
            } is empty: start there`}
          </span>
          <ChevronRight
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      )}
      {data.dayCount <= LIST_DAYS_MAX ? (
        <ul>
          {data.days.map((day) => (
            <DayRow
              key={day.dayIndex}
              trip={trip}
              day={day}
              onOpenDay={onOpenDay}
            />
          ))}
        </ul>
      ) : (
        <div className='flex flex-col gap-3'>
          <p className='text-muted-foreground text-sm'>
            {getSummary(
              data.dayCount,
              data.withThings,
              data.toDecide,
              data.open,
            )}
          </p>
          <div
            className='grid gap-1'
            style={{
              gridTemplateColumns: `repeat(${
                data.dayCount <= STRIP_ROW_DAYS_MAX
                  ? data.dayCount
                  : STRIP_WEEK_DAYS
              }, minmax(0, 1fr))`,
            }}
          >
            {data.days.map((day) => (
              <DayTile
                key={day.dayIndex}
                trip={trip}
                day={day}
                onOpenDay={onOpenDay}
              />
            ))}
          </div>
          {needing.length > 0 && (
            <ul>
              {needing.map((day) => (
                <DayRow
                  key={day.dayIndex}
                  trip={trip}
                  day={day}
                  onOpenDay={onOpenDay}
                />
              ))}
            </ul>
          )}
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            onClick={onSeeAll}
            className='gap-1 self-start px-0!'
          >
            {`See all ${data.dayCount} days`}
            <ChevronRight className='h-4 w-4' aria-hidden='true' />
          </Button>
        </div>
      )}
    </section>
  );
}

export default TripSoFar;
