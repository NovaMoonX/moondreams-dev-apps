import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, Receipt, Ticket, Waves } from 'lucide-react';

import AmountHero from '@/components/AmountHero';
import ClearOfFooter from '@/components/ClearOfFooter';
import Pill from '@/components/Pill';
import { PillGroup } from '@/components/PillGroup';
import WorkedNumbers from '@apps/waypoint/components/WorkedNumbers';
import {
  parseAmount,
  type PriceBasis,
  type PriceDraft,
} from '@apps/waypoint/utils/expensePrice';

interface SharedPrice {
  sharesPrice: boolean;
  headcount: number;
  /** The people picked, named in the sum when there are few; empty for everyone. */
  names: string[];
}

const toFirstNames = (names: string[]) => {
  const firsts = names.map((name) => name.trim().split(/\s+/)[0] ?? name);
  return firsts.length <= 1
    ? (firsts[0] ?? '')
    : `${firsts.slice(0, -1).join(', ')} and ${firsts[firsts.length - 1]}`;
};

interface BasisCardsProps extends Pick<SharedPrice, 'headcount' | 'names'> {
  value: PriceBasis | null;
  onPick: (basis: PriceBasis) => void;
  isFood: boolean;
  isStacked?: boolean;
}

/** "One price for all of us" or "A price for each person", as two cards that each show what they mean; nothing is chosen for the person. */
export function BasisCards({
  value,
  onPick,
  headcount,
  names,
  isFood,
  isStacked = true,
}: BasisCardsProps) {
  const cards = [
    {
      basis: 'total' as const,
      icon: <Receipt className='size-6' aria-hidden='true' />,
      title: 'One price for all of us',
      example: isFood
        ? 'Like the dinner bill'
        : 'Like one bill for the whole group',
    },
    {
      basis: 'each' as const,
      icon: <Ticket className='size-6' aria-hidden='true' />,
      title: 'A price for each person',
      example: `Like a ticket each, for ${names.length > 0 ? toFirstNames(names) : `all ${headcount} of us`}`,
    },
  ];

  return (
    <div
      role='group'
      aria-label='How is it priced'
      className={join('grid gap-3', !isStacked && 'sm:grid-cols-2')}
    >
      {cards.map((card) => (
        <Button
          key={card.basis}
          type='button'
          variant={value === card.basis ? 'secondary' : 'tertiary'}
          aria-pressed={value === card.basis}
          className={join(
            'border-border h-auto min-h-22 w-full justify-start gap-4 rounded-2xl border p-4 text-left whitespace-normal !transition-none',
            value === card.basis && 'border-primary',
          )}
          onClick={() => onPick(card.basis)}
        >
          {card.icon}
          <span className='min-w-0'>
            <span className='block font-semibold'>{card.title}</span>
            <span className='text-muted-foreground block text-sm font-normal'>
              {card.example}
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}

export function KindPills({
  value,
  onPick,
}: {
  value: PriceDraft['mode'];
  onPick: (mode: PriceDraft['mode']) => void;
}) {
  return (
    <PillGroup
      label='Do you know the amount yet'
      options={[
        {
          value: 'amount',
          label: 'Yes, exactly',
          icon: <Check className='size-4' aria-hidden='true' />,
        },
        {
          value: 'range',
          label: 'Roughly',
          icon: <Waves className='size-4' aria-hidden='true' />,
        },
      ]}
      value={value}
      onChange={onPick}
    />
  );
}

export function BasisPill({
  basis,
  onChange,
}: {
  basis: PriceBasis | null;
  onChange: () => void;
}) {
  if (basis === null) {
    return null;
  }
  return (
    <Pill isSelected={false} isThin onClick={onChange}>
      {`${basis === 'each' ? 'Each person pays' : 'One price for all'} · Change`}
    </Pill>
  );
}

export function KindPill({
  mode,
  onChange,
}: {
  mode: PriceDraft['mode'];
  onChange: () => void;
}) {
  return (
    <Pill isSelected={false} isThin onClick={onChange}>
      {`${mode === 'amount' ? 'Exact amount' : 'Roughly'} · Change`}
    </Pill>
  );
}

interface AmountEntryProps extends SharedPrice {
  price: PriceDraft;
  onChange: (patch: Partial<PriceDraft>) => void;
  customSplit: 'kept' | 'reset' | null;
  autoFocus?: boolean;
}

export function AmountEntry({
  price,
  onChange,
  sharesPrice,
  headcount,
  names,
  customSplit,
  autoFocus = false,
}: AmountEntryProps) {
  const label = !sharesPrice
    ? 'Amount'
    : price.basis === 'each'
      ? 'Each person pays'
      : 'Total for everyone';
  const isRange = price.mode === 'range';
  const isInvalidRange =
    isRange &&
    parseAmount(price.min) !== null &&
    parseAmount(price.max) !== null &&
    (parseAmount(price.max) ?? 0) < (parseAmount(price.min) ?? 0);

  return (
    <div className='space-y-4'>
      <ClearOfFooter>
        <AmountHero
          label={label}
          value={isRange ? price.min : price.amount}
          onChange={(value) =>
            onChange(isRange ? { min: value } : { amount: value })
          }
          isRange={isRange}
          highValue={price.max}
          onHighChange={(max) => onChange({ max })}
          rangeLabels={{ low: 'From', high: 'To' }}
          errorMessage={
            isInvalidRange ? 'This can’t be below the lowest.' : undefined
          }
          autoFocus={autoFocus}
        />
      </ClearOfFooter>
      {sharesPrice && (
        <WorkedNumbers
          price={price}
          headcount={headcount}
          names={names}
          customSplit={customSplit}
        />
      )}
    </div>
  );
}

interface PriceQuestionProps extends SharedPrice, AmountEntryProps {
  isFood: boolean;
  /** A paid expense has one amount, so "Roughly" isn't offered. */
  isExactOnly?: boolean;
}

/** Every part of the price on one screen, for editing: how it is priced, whether it is exact, and the amount. */
function PriceQuestion(props: PriceQuestionProps) {
  const {
    price,
    onChange,
    sharesPrice,
    isFood,
    headcount,
    names,
    isExactOnly = false,
  } = props;
  return (
    <div className='space-y-5'>
      {sharesPrice && (
        <div className='space-y-2'>
          <Label>How is it priced?</Label>
          <BasisCards
            value={price.basis}
            onPick={(basis) => onChange({ basis })}
            headcount={headcount}
            names={names}
            isFood={isFood}
            isStacked={false}
          />
        </div>
      )}
      {!isExactOnly && (
        <div className='space-y-2'>
          <Label>Do you know the amount yet?</Label>
          <KindPills value={price.mode} onPick={(mode) => onChange({ mode })} />
        </div>
      )}
      <AmountEntry {...props} />
    </div>
  );
}

export default PriceQuestion;
