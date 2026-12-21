import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarDays, House, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';

import TripProgressBar from '@apps/waypoint/components/TripProgressBar';
import type { TripSpace } from '@apps/waypoint/types';

interface TripBottomNavProps {
  trip: TripSpace;
  now: number;
  /** '' is the Overview screen; anything else is a section tab value. */
  value: string;
  showProgress: boolean;
  /** Takes the progress bar's place: the live Overview docks its trip strip here. */
  strip?: ReactNode;
  /** The viewer's open to-dos past their due time before an event; 0 draws no badge. */
  overdueCount: number;
  onChange: (value: string) => void;
}

// Stays, Rentals, Members, Checklist and Ideas live behind Overview, so it stays highlighted while on them.
const NAV_ITEMS: {
  value: string;
  label: string;
  icon: ReactNode;
  matches: string[];
}[] = [
  {
    value: '',
    label: 'Overview',
    icon: <House className='h-5 w-5' />,
    matches: ['', 'stays', 'rentals', 'members', 'checklist', 'ideas'],
  },
  {
    value: 'overview',
    label: 'Timeline',
    icon: <CalendarDays className='h-5 w-5' />,
    matches: ['overview'],
  },
  {
    value: 'expenses',
    label: 'Expenses',
    icon: <Wallet className='h-5 w-5' />,
    matches: ['expenses'],
  },
];

function TripBottomNav({
  trip,
  now,
  value,
  showProgress,
  strip,
  overdueCount,
  onChange,
}: TripBottomNavProps) {
  return (
    <nav
      aria-label='Trip sections'
      className='border-border bg-background/95 fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur'
    >
      {showProgress && (strip ?? <TripProgressBar trip={trip} now={now} />)}
      <ul className='mx-auto grid max-w-4xl grid-cols-3'>
        {NAV_ITEMS.map((item) => {
          const isSelected = item.matches.includes(value);
          const hasBadge = item.value === '' && overdueCount > 0;

          return (
            <li key={item.label}>
              <Button
                type='button'
                variant='tertiary'
                aria-label={
                  hasBadge
                    ? `${item.label}, ${overdueCount} overdue`
                    : item.label
                }
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => onChange(item.value)}
                className={join(
                  'h-auto w-full flex-col gap-0.5 rounded-none px-0 pt-2.5 pb-2 text-[11px] font-medium focus:outline-transparent!',
                  isSelected ? 'text-primary!' : 'text-muted-foreground!',
                )}
              >
                {hasBadge ? (
                  <span className='relative'>
                    {item.icon}
                    <span
                      aria-hidden='true'
                      className='dark:bg-warning ring-background absolute -top-0.5 -right-0.5 size-2 rounded-full bg-amber-800 ring-2'
                    />
                  </span>
                ) : (
                  item.icon
                )}
                {item.label}
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default TripBottomNav;
