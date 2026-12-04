import { Check, CircleOff } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BankBadge from '@apps/runway/components/BankBadge';
import type { OpenAccount } from '@apps/runway/types';
import {
  toAccountChoice,
  type BankChoice,
} from '@apps/runway/utils/accountText';

interface BankChoiceListProps {
  label: string;
  choices: readonly BankChoice[];
  value: string;
  onChange: (value: string) => void;
}

/** One row per account or card to choose from, each led by its bank's logo, so equal rows replace pills of unequal, cut-off names. */
export function BankChoiceList({
  label,
  choices,
  value,
  onChange,
}: BankChoiceListProps) {
  return (
    <div role='group' aria-label={label} className='space-y-2'>
      {choices.map((choice) => {
        const isChosen = value === choice.id;
        return (
          <Button
            key={choice.id}
            type='button'
            variant='tertiary'
            aria-pressed={isChosen}
            className={join(
              'text-foreground! border-border h-auto min-h-14 w-full items-center justify-start gap-3 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal transition-none',
              isChosen &&
                'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
            )}
            onClick={() => onChange(choice.id)}
          >
            {choice.bank === null ? (
              <span
                className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
                aria-hidden='true'
              >
                {choice.icon ?? <CircleOff />}
              </span>
            ) : (
              <BankBadge name={choice.bank.name} linkId={choice.bank.linkId} />
            )}
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-[15px] leading-5 font-medium'>
                {choice.name}
              </span>
              {choice.line !== null && (
                <span className='text-muted-foreground block truncate text-[13px] leading-[1.125rem]'>
                  {choice.line}
                </span>
              )}
            </span>
            <span
              aria-hidden='true'
              className={join(
                'grid size-5 shrink-0 place-items-center rounded-full border',
                isChosen
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border',
              )}
            >
              {isChosen && <Check className='size-3.5' />}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

interface AccountPickerProps {
  label: string;
  accounts: readonly OpenAccount[];
  /** The first row, choosing no account. */
  none: { value: string; label: string };
  value: string;
  onChange: (value: string) => void;
}

/** One row per account to choose from, after a first row that chooses none. */
function AccountPicker({
  label,
  accounts,
  none,
  value,
  onChange,
}: AccountPickerProps) {
  return (
    <BankChoiceList
      label={label}
      choices={[
        { id: none.value, name: none.label, line: null, bank: null },
        ...accounts.map(toAccountChoice),
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

export default AccountPicker;
