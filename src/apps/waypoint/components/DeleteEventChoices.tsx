import { useState } from 'react';

import AppCheckbox from '@/components/AppCheckbox';

export interface LinkedItem {
  id: string;
  title: string;
}

interface DeleteEventChoicesProps {
  eventTitle: string;
  todos: LinkedItem[];
  expenses: LinkedItem[];
  bookings?: (LinkedItem & { noun: string; dayLabel: string })[];
  /** Linked expenses that can't go with the event (early payments recorded against them). */
  blockedExpenseCount: number;
  onChange: (choice: {
    todos: boolean;
    expenses: boolean;
    booking: boolean;
  }) => void;
}

const MAX_TITLES = 3;

function describe(items: LinkedItem[]) {
  const shown = items.slice(0, MAX_TITLES).map((item) => item.title);
  const rest = items.length - shown.length;
  return rest > 0 ? [...shown, `and ${rest} more`] : shown;
}

function Choice({
  checked,
  onCheckedChange,
  label,
  detail,
}: {
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  label: string;
  detail: string[];
}) {
  return (
    <label className='flex cursor-pointer items-start gap-3'>
      <span className='mt-0.5 inline-flex w-5 shrink-0 justify-center'>
        <AppCheckbox
          checked={checked}
          onCheckedChange={onCheckedChange}
          aria-label={label}
        />
      </span>
      <span className='min-w-0'>
        <span className='block font-medium'>{label}</span>
        <span className='text-muted-foreground block space-y-1'>
          {detail.map((line, index) => (
            <span key={`${line}-${index}`} className='block break-words'>
              {line}
            </span>
          ))}
        </span>
      </span>
    </label>
  );
}

/** The body of the delete confirm: what hangs off the event, and whether to take it along. Nothing is checked by default. */
function DeleteEventChoices({
  eventTitle,
  todos,
  expenses,
  bookings = [],
  blockedExpenseCount,
  onChange,
}: DeleteEventChoicesProps) {
  const [choice, setChoice] = useState({
    todos: false,
    expenses: false,
    booking: false,
  });
  const update = (next: Partial<typeof choice>) => {
    const merged = { ...choice, ...next };
    setChoice(merged);
    onChange(merged);
  };

  return (
    <div className='space-y-3 text-sm'>
      <p>Delete &quot;{eventTitle}&quot;?</p>
      {todos.length > 0 && (
        <Choice
          checked={choice.todos}
          onCheckedChange={(todosChecked) => update({ todos: todosChecked })}
          label={`Also delete its ${todos.length === 1 ? 'to-do' : `${todos.length} to-dos`}`}
          detail={describe(todos)}
        />
      )}
      {expenses.length > 0 && (
        <Choice
          checked={choice.expenses}
          onCheckedChange={(expensesChecked) =>
            update({ expenses: expensesChecked })
          }
          label={`Also delete its ${expenses.length === 1 ? 'expense' : `${expenses.length} expenses`}`}
          detail={describe(expenses)}
        />
      )}
      {bookings.length > 0 && (
        <div className='space-y-1'>
          <Choice
            checked={choice.booking}
            onCheckedChange={(bookingChecked) =>
              update({ booking: bookingChecked })
            }
            label={
              bookings.length === 1
                ? `Also delete the ${bookings[0].noun}`
                : `Also delete its ${bookings.length} bookings`
            }
            detail={bookings.map((booking) => booking.title)}
          />
          <p className='text-muted-foreground'>
            {choice.booking
              ? `The ${bookings.length === 1 ? bookings[0].noun : 'bookings'} go${bookings.length === 1 ? 'es' : ''} too.`
              : `Otherwise ${bookings.length === 1 ? 'it stays' : 'they stay'} on ${[...new Set(bookings.map((booking) => booking.dayLabel))].join(' and ')} as ${bookings.length === 1 ? 'its own row' : 'their own rows'}.`}
          </p>
        </div>
      )}
      {blockedExpenseCount > 0 && (
        <p className='text-muted-foreground'>
          {blockedExpenseCount === 1
            ? 'An expense stays'
            : `${blockedExpenseCount} expenses stay`}{' '}
          on the Expenses list, since{' '}
          {blockedExpenseCount === 1 ? 'it has' : 'they have'} early payments or
          someone else paid {blockedExpenseCount === 1 ? 'it' : 'them'}.
          {todos.length + expenses.length > 0 &&
            ' Whatever you leave unchecked stays too.'}
        </p>
      )}
      {todos.length + expenses.length > 0 && blockedExpenseCount === 0 && (
        <p className='text-muted-foreground'>
          Whatever you leave unchecked stays on your checklist or Expenses, no
          longer linked to the event.
        </p>
      )}
    </div>
  );
}

export default DeleteEventChoices;
