import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

import AmountField, { type AmountMode } from '@/components/AmountField';
import BackLink from '@/components/BackLink';
import DeleteIconButton from '@/components/DeleteIconButton';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SummaryRow from '@/components/SummaryRow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { percentOf } from '@apps/runway/engine/money';
import type { MoneyRange } from '@apps/runway/types';
import { getShareBps } from '@apps/runway/utils/fundingText';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import {
  PAIRING_ALL_WORDS,
  PAIRING_BILL_WORDS,
  PICK_KIND_HEADINGS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';

export type PairingOf = 'dayMoney' | 'remaining';

export type BillShareChoice = 'full' | 'half' | 'other';

export interface PairingRow {
  key: number;
  targetItemId: string | null;
  /** `bill` takes a share of the bill it pays first. */
  mode: AmountMode | 'bill';
  of: PairingOf;
  /** Money for `exact`, a percent for `percent` and for `bill` with an `other` share. */
  amount: string;
  share: BillShareChoice;
  topUp: boolean;
}

export interface PairingChoice {
  value: string;
  text: string;
  emoji: string | null;
  description: string;
  kind: 'bill' | 'envelope' | 'goal';
}

type View = 'main' | 'what' | 'how' | 'topUp';

const MODE_OPTIONS = [
  { value: 'all', label: 'All of it' },
  { value: 'exact', label: 'Exact' },
  { value: 'percent', label: 'Percent' },
  { value: 'rest', label: 'The rest' },
] as const;

const BILL_MODE_OPTION = {
  value: 'bill',
  label: PAIRING_BILL_WORDS.mode,
} as const;

const SHARE_OPTIONS = [
  { value: 'full', label: PAIRING_BILL_WORDS.full },
  { value: 'half', label: PAIRING_BILL_WORDS.half },
  { value: 'other', label: PAIRING_BILL_WORDS.other },
] as const;

const OF_OPTIONS = [
  { value: 'dayMoney', label: "Of the day's money" },
  { value: 'remaining', label: 'Of what is left' },
] as const;

const TOP_UP_OPTIONS = [
  { value: 'hold', label: 'Hold it until I choose' },
  { value: 'topUp', label: 'Top up from the rest' },
] as const;

interface PairingRowSheetProps {
  row: PairingRow;
  /** Starts on the first question and walks through them, for a row just added. */
  isNew: boolean;
  choices: PairingChoice[];
  fromLabel: string;
  /** What the amount reads as, "$300.00" or "10% of this pay". */
  amountText: string;
  /** The most an exact amount can be: what the bill it pays first still needs; null when nothing limits it. */
  maxCents: number | null;
  /** Said under the amount when the typed figure is above that. */
  capNote: string | null;
  /** Why the row can't be kept as it is; null when it can. */
  problem: string | null;
  /** The bill it pays first, at the high end of its amount; null when it pays an envelope or goal. */
  bill: {
    cents: number;
    lowCents: number;
    isRanged: boolean;
    isUndated: boolean;
    hasPaymentAhead: boolean;
  } | null;
  /** Edits one income day's own set, so a share reads as from this pay. */
  isOneDay: boolean;
  /** What the pay brings, All of it's figure; null when the set covers several pays or rows above take from it first. */
  payAmount: MoneyRange | null;
  /** Other rows take from the pay before this one. */
  hasRowsAbove: boolean;
  onChange: (patch: Partial<PairingRow>) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** One thing a pay funds, edited one question at a time in place of the list inside the same sheet: what it funds, how much, and what happens when the money runs short. */
function PairingRowSheet({
  row,
  isNew,
  choices,
  fromLabel,
  amountText,
  maxCents,
  capNote,
  problem,
  bill,
  isOneDay,
  payAmount,
  hasRowsAbove,
  onChange,
  onRemove,
  onClose,
}: PairingRowSheetProps) {
  const [view, setView] = useState<View>(isNew ? 'what' : 'main');
  const [query, setQuery] = useState('');
  const { isHidden } = useValuesHidden();
  const picked = choices.find((choice) => choice.value === row.targetItemId);
  const shown = choices.filter((choice) =>
    choice.text.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const isAllOfIt =
    row.mode === 'percent' && row.of === 'dayMoney' && row.amount === '100';
  // Typing 100 under Percent keeps the field; only a saved 100% opens as All of it.
  const [isAllPicked, setIsAllPicked] = useState(isAllOfIt);
  const isAllShown = isAllPicked && isAllOfIt;

  const getBillLine = () => {
    const bps = getShareBps(row);
    if (bill === null || !picked) return null;
    if (bill.isUndated || !bill.hasPaymentAhead)
      return (
        <p className='text-muted-foreground text-sm'>
          {bill.isUndated
            ? PAIRING_BILL_WORDS.undated(picked.text)
            : PAIRING_BILL_WORDS.nothingAhead(picked.text)}
        </p>
      );
    if (bps === null && row.amount.trim() !== '') return null;
    if (bps === null)
      return (
        <p className='text-muted-foreground text-sm'>
          {PAIRING_BILL_WORDS.typeShare}
        </p>
      );
    const shareWord =
      row.share === 'other'
        ? `${bps / 100}%`
        : PAIRING_BILL_WORDS.shareWords[row.share];
    return (
      <div className='text-muted-foreground space-y-1 text-sm'>
        <p className='text-pretty'>
          <MaskedText>
            {PAIRING_BILL_WORDS.worked(
              shareWord,
              picked.text,
              row.share === 'full'
                ? null
                : bill.isRanged
                  ? `${formatCents(bill.lowCents)} to ${formatCents(bill.cents)}`
                  : formatCents(bill.cents),
              formatCents(percentOf(bill.cents, bps)),
              isOneDay,
            )}
          </MaskedText>
        </p>
        <p className='text-xs'>
          {bill.isRanged
            ? PAIRING_BILL_WORDS.ranged
            : PAIRING_BILL_WORDS.follows}
        </p>
      </div>
    );
  };

  const getBody = () => {
    if (view === 'what') {
      return (
        <div className='flex flex-col gap-3'>
          <h3 className='text-2xl font-semibold'>What comes out first?</h3>
          {choices.length >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder='Search your plan'
            />
          )}
          <div className='max-h-[max(14rem,calc(92dvh-19rem))] space-y-3 overflow-y-auto'>
            {(['bill', 'envelope', 'goal'] as const).map((kind) => {
              const group = shown.filter((choice) => choice.kind === kind);
              return group.length === 0 ? null : (
                <div key={kind} className='space-y-2'>
                  <SectionDivider label={PICK_KIND_HEADINGS[kind]} />
                  <ul className='border-border divide-border divide-y rounded-2xl border'>
                    {group.map((choice) => (
                      <li key={choice.value}>
                        <Button
                          type='button'
                          variant='tertiary'
                          className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
                          onClick={() => {
                            onChange(
                              choice.kind !== 'bill' && row.mode === 'bill'
                                ? {
                                    targetItemId: choice.value,
                                    mode: 'exact',
                                    amount: '',
                                  }
                                : { targetItemId: choice.value },
                            );
                            setView(isNew ? 'how' : 'main');
                          }}
                        >
                          <ItemBadge
                            name={choice.text}
                            emoji={choice.emoji}
                            itemId={choice.value}
                          />
                          <span className='min-w-0 flex-1 text-left'>
                            <span className='block break-words'>
                              {choice.text}
                            </span>
                            <span className='text-muted-foreground block text-xs'>
                              {choice.description}
                            </span>
                          </span>
                          {choice.value === row.targetItemId && (
                            <Check
                              className='mt-0.5 h-4 w-4 shrink-0'
                              aria-label='Chosen'
                            />
                          )}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {shown.length === 0 && (
              <p className='text-muted-foreground p-3 text-sm'>
                Nothing matches that.
              </p>
            )}
          </div>
        </div>
      );
    }
    if (view === 'how') {
      return (
        <div className='space-y-4'>
          <h3 className='text-2xl font-semibold'>How much?</h3>
          <PillGroup
            label='How much'
            isThin
            options={
              picked?.kind === 'bill'
                ? [...MODE_OPTIONS, BILL_MODE_OPTION]
                : MODE_OPTIONS
            }
            value={
              isAllShown ? 'all' : row.mode === 'range' ? 'exact' : row.mode
            }
            onChange={(mode) => {
              setIsAllPicked(mode === 'all');
              return mode === 'all'
                ? onChange({
                    mode: 'percent',
                    of: 'dayMoney',
                    amount: '100',
                    share: 'full',
                  })
                : onChange({
                    mode: mode as PairingRow['mode'],
                    amount: '',
                    share: 'full',
                  });
            }}
          />
          {isAllShown ? (
            <div className='space-y-1 py-2 text-center'>
              {payAmount === null || hasRowsAbove ? (
                <p className='text-lg font-medium'>
                  {PAIRING_ALL_WORDS.caption(
                    fromLabel,
                    hasRowsAbove ? 'afterRows' : 'eachPay',
                  )}
                </p>
              ) : (
                <>
                  <p
                    className={join(
                      'font-semibold tabular-nums',
                      payAmount.lowCents === payAmount.highCents
                        ? 'text-5xl'
                        : 'text-3xl',
                    )}
                  >
                    {payAmount.lowCents === payAmount.highCents ? (
                      <MaskedText>{formatCents(payAmount.lowCents)}</MaskedText>
                    ) : (
                      <>
                        <span className='block'>
                          <MaskedText>
                            {formatCents(payAmount.lowCents)}
                          </MaskedText>
                        </span>
                        <span className='text-muted-foreground block text-base font-normal'>
                          {PAIRING_ALL_WORDS.rangeTo}
                        </span>
                        <span className='block'>
                          <MaskedText>
                            {formatCents(payAmount.highCents)}
                          </MaskedText>
                        </span>
                      </>
                    )}
                  </p>
                  <p className='text-muted-foreground text-sm'>
                    {PAIRING_ALL_WORDS.caption(fromLabel, 'whole')}
                  </p>
                </>
              )}
              <p className='text-muted-foreground pt-3 text-sm'>
                {PAIRING_ALL_WORDS.upTo(picked?.text ?? null)}
              </p>
            </div>
          ) : row.mode === 'bill' ? (
            <div className='space-y-3'>
              <PillGroup
                label={PAIRING_BILL_WORDS.shareLabel}
                isThin
                options={SHARE_OPTIONS}
                value={row.share}
                onChange={(share) => onChange({ share, amount: '' })}
              />
              {row.share === 'other' && (
                <AmountField
                  isHero
                  autoFocus={canFocusFieldOnOpen()}
                  label='Percent'
                  value={row.amount}
                  onChange={(amount) => onChange({ amount })}
                  mode='percent'
                  percentOfLabel='of the bill'
                  hint={
                    row.amount.trim() !== '' && getShareBps(row) === null
                      ? PAIRING_BILL_WORDS.badShare
                      : undefined
                  }
                />
              )}
              {getBillLine()}
            </div>
          ) : row.mode === 'rest' ? (
            <p className='text-muted-foreground text-sm'>
              Takes what is left of {fromLabel} after the others.
            </p>
          ) : (
            <div
              onBlurCapture={() => {
                const typed = parseMoneyToCents(row.amount);
                if (
                  !isHidden &&
                  maxCents !== null &&
                  typed !== null &&
                  typed > maxCents
                )
                  onChange({ amount: centsToInputValue(maxCents) });
              }}
            >
              <AmountField
                isHero
                autoFocus
                label={row.mode === 'percent' ? 'Percent' : 'Amount'}
                value={row.amount}
                onChange={(amount) => onChange({ amount })}
                mode={row.mode}
                percentOfLabel={`of ${fromLabel}`}
                hint={capNote ?? undefined}
              />
            </div>
          )}
          {row.mode === 'percent' && !isAllShown && (
            <PillGroup
              label='A percentage of'
              isThin
              options={OF_OPTIONS}
              value={row.of}
              onChange={(of) => onChange({ of })}
            />
          )}
        </div>
      );
    }
    if (view === 'topUp') {
      return (
        <div className='space-y-4'>
          <h3 className='text-2xl font-semibold'>
            If the money{' '}
            <span className='whitespace-nowrap'>
              runs short?
              <span className='ml-1 inline-flex align-middle'>
                <HelpTip title='Running short'>
                  Held means a Must or Should waits until you choose what to do.
                  Topping up takes the difference from the rest of the pay.
                </HelpTip>
              </span>
            </span>
          </h3>
          <PillGroup
            label='If the money runs short'
            options={TOP_UP_OPTIONS}
            value={row.topUp ? 'topUp' : 'hold'}
            onChange={(value) => onChange({ topUp: value === 'topUp' })}
          />
        </div>
      );
    }
    return (
      <div className='space-y-2'>
        <SummaryRow label='Paid first' onClick={() => setView('what')}>
          {picked?.text ?? 'Pick one'}
        </SummaryRow>
        <SummaryRow label='How much' onClick={() => setView('how')}>
          {row.amount === '' &&
          row.mode !== 'rest' &&
          (row.mode !== 'bill' || row.share === 'other')
            ? 'Not set yet'
            : amountText}
        </SummaryRow>
        <SummaryRow label='If it runs short' onClick={() => setView('topUp')}>
          {row.topUp ? 'Top up from the rest' : 'Hold it until I choose'}
        </SummaryRow>
      </div>
    );
  };

  const next = () => {
    if (view === 'how' && isNew) setView('topUp');
    else if (view === 'main' || (view === 'topUp' && isNew)) onClose();
    else setView('main');
  };
  const isAnswered =
    view === 'what' ? row.targetItemId !== null : problem === null;

  return (
    <>
      <div className={join('space-y-4 pb-4')}>
        <BackLink
          onBack={() =>
            view === 'main' || (isNew && view === 'what')
              ? onClose()
              : setView('main')
          }
        />
        {getBody()}
      </div>
      <ModalFooterActions
        note={view === 'main' && problem ? problem : null}
        leftActions={
          isNew ? undefined : (
            <DeleteIconButton
              onClick={onRemove}
              label='Stop paying this first'
            />
          )
        }
        rightActions={
          <Button
            type='button'
            disabled={view === 'main' ? problem !== null : !isAnswered}
            onClick={next}
          >
            {view === 'main' || (view === 'topUp' && isNew) ? 'Done' : 'Next'}
          </Button>
        }
      />
    </>
  );
}

export default PairingRowSheet;
