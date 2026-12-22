import { Fragment } from 'react';

import { Check, CircleOff } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SectionDivider from '@/components/SectionDivider';
import BankBadge from '@apps/runway/components/BankBadge';
import { BANK_CHOICE_WORDS } from '@apps/runway/constants';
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
  const banked = choices.filter((choice) => choice.bank !== null);
  const hasBothKinds =
    banked.some((choice) => choice.isCard) &&
    banked.some((choice) => !choice.isCard);
  return (
    <div role='group' aria-label={label} className='space-y-2'>
      {choices.map((choice, index) => {
        const isChosen = value === choice.id;
        const before = choices
          .slice(0, index)
          .filter((other) => other.bank !== null)
          .at(-1);
        const heading =
          hasBothKinds &&
          choice.bank !== null &&
          (before === undefined ||
            Boolean(before.isCard) !== Boolean(choice.isCard))
            ? choice.isCard
              ? BANK_CHOICE_WORDS.cards
              : BANK_CHOICE_WORDS.accounts
            : null;
        return (
          <Fragment key={choice.id}>
            {heading !== null && <SectionDivider label={heading} />}
            <Button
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
                <BankBadge
                  name={choice.bank.name}
                  linkId={choice.bank.linkId}
                />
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
          </Fragment>
        );
      })}
    </div>
  );
}

interface AccountPickerProps {
  label: string;
  accounts: readonly OpenAccount[];
  /** The first row, choosing no account; null when an account must be chosen. */
  none: { value: string; label: string } | null;
  value: string;
  onChange: (value: string) => void;
}

/** One row per account to choose from, after a first row that chooses none when one is given. */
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
        ...(none === null
          ? []
          : [{ id: none.value, name: none.label, line: null, bank: null }]),
        ...accounts.map(toAccountChoice),
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

export default AccountPicker;
