import type { KeyboardEvent, ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import type {
  PrintBooking,
  PrintLine,
  PrintPlan,
  PrintRef,
  PrintRow,
} from '@apps/waypoint/utils/printPlan';

interface PrintPlanPagesProps {
  plan: PrintPlan;
  onOpen?: (ref: PrintRef) => void;
}

const NOTHING_PLANNED = 'Nothing planned yet';

function OpenArea({
  refTarget,
  onOpen,
  className,
  children,
}: {
  refTarget: PrintRef | null;
  onOpen?: (ref: PrintRef) => void;
  className?: string;
  children: ReactNode;
}) {
  if (!refTarget || !onOpen) {
    return <div className={className}>{children}</div>;
  }
  const open = () => onOpen(refTarget);
  return (
    <div
      role='button'
      tabIndex={0}
      onClick={open}
      onKeyDown={(keyEvent: KeyboardEvent<HTMLElement>) => {
        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
          keyEvent.preventDefault();
          open();
        }
      }}
      className={join(
        'print-open cursor-pointer rounded-md hover:bg-black/5 focus-visible:outline-2',
        className,
      )}
    >
      {children}
    </div>
  );
}

function LineGroup({
  title,
  lines,
  onOpen,
}: {
  title: string;
  lines: PrintLine[];
  onOpen?: (ref: PrintRef) => void;
}) {
  if (lines.length === 0) {
    return null;
  }
  return (
    <div className='space-y-1'>
      <h3 className='print-label text-xs font-semibold tracking-wide text-neutral-600 uppercase'>
        {title}
      </h3>
      {lines.map((line) => (
        <OpenArea
          key={line.key}
          refTarget={line.ref}
          onOpen={onOpen}
          className='-mx-1 px-1 py-0.5'
        >
          {line.text}
        </OpenArea>
      ))}
    </div>
  );
}

// A time breaks only between its start, its end and its zone, never inside a clock time.
function TimeText({ time }: { time: string }) {
  return time.split(' - ').map((range, rangeIndex) => (
    <span key={range} className='block'>
      {rangeIndex > 0 && '– '}
      {range.split(' · ').map((part, partIndex) => (
        <span key={part} className='whitespace-nowrap'>
          {partIndex > 0 && ' · '}
          {part}
        </span>
      ))}
    </span>
  ));
}

function DayRow({
  row,
  onOpen,
}: {
  row: PrintRow;
  onOpen?: (ref: PrintRef) => void;
}) {
  return (
    <OpenArea
      refTarget={row.ref}
      onOpen={onOpen}
      className={join(
        'print-row -mx-1 grid grid-cols-[7rem_1fr] gap-3 px-1 py-1.5',
        row.isStop && 'pl-6',
      )}
    >
      <div className='print-time text-sm text-neutral-600'>
        <TimeText time={row.time} />
      </div>
      <div className='min-w-0'>
        <p className='font-semibold'>{row.title}</p>
        {row.place && <p>{row.place}</p>}
        {row.address && <p className='text-neutral-600'>{row.address}</p>}
        {row.arriveBy && <p className='text-sm'>{row.arriveBy}</p>}
        {row.who && <p className='text-sm'>{row.who}</p>}
        {row.notes && (
          <p className='print-notes text-xs whitespace-pre-line text-neutral-600'>
            {row.notes}
          </p>
        )}
      </div>
    </OpenArea>
  );
}

function BookingBlock({
  booking,
  onOpen,
}: {
  booking: PrintBooking;
  onOpen?: (ref: PrintRef) => void;
}) {
  return (
    <OpenArea
      refTarget={booking.ref}
      onOpen={onOpen}
      className='print-booking -mx-1 px-1 py-1.5'
    >
      <p className='font-semibold'>{booking.name}</p>
      {booking.lines.map((line) => (
        <p key={line} className='break-words text-neutral-700'>
          {line}
        </p>
      ))}
    </OpenArea>
  );
}

const PAPER_CLASS =
  'print-paper space-y-4 rounded-lg border border-neutral-300 bg-white p-6 text-black shadow-sm';

function PrintPlanPages({ plan, onOpen }: PrintPlanPagesProps) {
  const hasLogistics =
    plan.sleeps.length +
      plan.arrivals.length +
      plan.departures.length +
      plan.rentals.length >
    0;
  return (
    <div className='print-plan space-y-4'>
      <section className={PAPER_CLASS}>
        <div className='space-y-1'>
          <h1 className='print-title text-2xl font-semibold'>{plan.title}</h1>
          <p>{plan.subtitle}</p>
          {plan.going && <p>{plan.going}</p>}
          {plan.scopeNote && <p className='font-medium'>{plan.scopeNote}</p>}
        </div>
        {hasLogistics && (
          <div className='space-y-4'>
            <LineGroup
              title='Where everyone sleeps'
              lines={plan.sleeps}
              onOpen={onOpen}
            />
            <LineGroup title='Arrivals' lines={plan.arrivals} onOpen={onOpen} />
            <LineGroup
              title='Departures'
              lines={plan.departures}
              onOpen={onOpen}
            />
            <LineGroup
              title='Getting around'
              lines={plan.rentals}
              onOpen={onOpen}
            />
          </div>
        )}
        <p className='print-footer pt-2 text-xs break-words text-neutral-600'>
          {plan.footer}
          <br />
          {plan.link}
        </p>
      </section>
      {plan.days.map((day) => (
        <section key={day.key} className={join(PAPER_CLASS, 'print-day')}>
          <h2 className='print-day-heading text-lg font-semibold'>
            {day.heading}
          </h2>
          {day.staying && <p className='text-neutral-700'>{day.staying}</p>}
          {day.rows.length === 0 ? (
            <p className='text-neutral-600'>{NOTHING_PLANNED}</p>
          ) : (
            <div className='divide-y divide-neutral-200'>
              {day.rows.map((row) => (
                <DayRow key={row.key} row={row} onOpen={onOpen} />
              ))}
            </div>
          )}
        </section>
      ))}
      {plan.bookings.length > 0 && (
        <section className={join(PAPER_CLASS, 'print-bookings')}>
          <h2 className='print-day-heading text-lg font-semibold'>Bookings</h2>
          <div className='divide-y divide-neutral-200'>
            {plan.bookings.map((booking) => (
              <BookingBlock
                key={booking.key}
                booking={booking}
                onOpen={onOpen}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default PrintPlanPages;
