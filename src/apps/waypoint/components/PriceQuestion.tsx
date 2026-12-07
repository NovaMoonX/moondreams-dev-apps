import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, Receipt, Ticket, Waves } from 'lucide-react';

import ClearOfFooter from '@/components/ClearOfFooter';
import MoneyInput from '@/components/MoneyInput';
import Pill from '@/components/Pill';
import { PillGroup } from '@/components/PillGroup';
import WorkedNumbers from '@apps/waypoint/components/WorkedNumbers';
import {
  parseAmount,
  type PriceBasis,
  type PriceDraft,
} from '@apps/waypoint/utils/expensePrice';

interface SharedPrice {
  /** Two or more people share it, so the price has a basis. */
  sharesPrice: boolean;
  headcount: number;
  /** Those picked, named in the examples and the sum; empty for everyone. */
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

/** "Yes, exactly" or "Roughly". */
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

/** What the person answered about the basis, shown under every later question, and a tap to change it. */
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
    <div>
      <Pill isSelected={false} isThin onClick={onChange}>
        {`${basis === 'each' ? 'Each person pays' : 'One price for all'} · Change`}
      </Pill>
    </div>
  );
}

interface AmountEntryProps extends SharedPrice {
  price: PriceDraft;
  onChange: (patch: Partial<PriceDraft>) => void;
  customSplit: 'kept' | 'reset' | null;
}

/** The amount (or the two ends of a range) in `MoneyInput`, labelled by its basis, with the worked sum under it. */
export function AmountEntry({
  price,
  onChange,
  sharesPrice,
  headcount,
  names,
  customSplit,
}: AmountEntryProps) {
  const label = !sharesPrice
    ? 'Amount'
    : price.basis === 'each'
      ? 'Each person pays'
      : 'Total for everyone';
  const isInvalidRange =
    price.mode === 'range' &&
    parseAmount(price.min) !== null &&
    parseAmount(price.max) !== null &&
    (parseAmount(price.max) ?? 0) < (parseAmount(price.min) ?? 0);

  return (
    <div className='space-y-4'>
      <ClearOfFooter>
        {price.mode === 'amount' ? (
          <div className='space-y-1.5'>
            <Label>{label}</Label>
            <MoneyInput
              variant='outline'
              ariaLabel={label}
              placeholder='0.00'
              value={price.amount}
              onChange={(amount) => onChange({ amount })}
            />
          </div>
        ) : (
          <div className='space-y-1.5'>
            <Label>{label}</Label>
            <div className='grid grid-cols-2 gap-3'>
              <div className='space-y-1'>
                <p className='text-muted-foreground text-sm'>From</p>
                <MoneyInput
                  variant='outline'
                  ariaLabel={`${label}, from`}
                  placeholder='0.00'
                  value={price.min}
                  onChange={(min) => onChange({ min })}
                />
              </div>
              <div className='space-y-1'>
                <p className='text-muted-foreground text-sm'>To</p>
                <MoneyInput
                  variant='outline'
                  ariaLabel={`${label}, to`}
                  placeholder='0.00'
                  value={price.max}
                  errorMessage={
                    isInvalidRange
                      ? 'This can’t be below the lowest.'
                      : undefined
                  }
                  onChange={(max) => onChange({ max })}
                />
              </div>
            </div>
          </div>
        )}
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
}

/** Every part of the price on one screen, for editing: how it is priced, whether it is exact, and the amount. */
function PriceQuestion(props: PriceQuestionProps) {
  const { price, onChange, sharesPrice, isFood, headcount, names } = props;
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
      <div className='space-y-2'>
        <Label>Do you know the amount yet?</Label>
        <KindPills value={price.mode} onPick={(mode) => onChange({ mode })} />
      </div>
      <AmountEntry {...props} />
    </div>
  );
}

export default PriceQuestion;
