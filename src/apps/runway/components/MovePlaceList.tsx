import { useState } from 'react';

import { ChevronDown, ChevronRight, Lock, Wallet } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SearchInput from '@/components/SearchInput';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  MOVE_MONEY_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import type { Cents, OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';

export interface Place {
  key: string;
  /** Null is an account's own share of Free to Spend. */
  itemId: string | null;
  accountId: string;
  name: string;
  rowName: string;
  emoji: string | null;
  kind: 'free' | 'envelope' | 'goal' | 'bill';
  /** What can leave it; null when its account's balance is not known. */
  spareCents: Cents | null;
}

// While amounts are hidden only an unknown balance locks: a lock on an empty one would say which are empty.
const getLock = (place: Place, isHidden: boolean) => {
  if (place.spareCents === null) return 'unknown' as const;
  if (isHidden || place.spareCents > 0) return null;
  return 'empty' as const;
};

interface PlaceListProps {
  label: string;
  accounts: readonly OpenAccount[];
  places: readonly Place[];
  value: string;
  hasLocks: boolean;
  isHidden: boolean;
  hasBillDoor?: boolean;
  isBillsOpen?: boolean;
  onOpenBills?: () => void;
  onChange: (key: string) => void;
}

const getDetail = (place: Place, hasLocks: boolean) => {
  if (place.kind === 'bill' || place.spareCents === null) return null;
  if (!hasLocks && place.spareCents <= 0) return null;
  return place.kind === 'free'
    ? MOVE_MONEY_WORDS.spare(formatCents(place.spareCents))
    : MOVE_MONEY_WORDS.left(formatCents(place.spareCents));
};

function PlaceList({
  label,
  isHidden,
  accounts,
  places,
  value,
  hasLocks,
  hasBillDoor = false,
  isBillsOpen = false,
  onOpenBills,
  onChange,
}: PlaceListProps) {
  const [query, setQuery] = useState('');
  const [isEmptyOpen, setIsEmptyOpen] = useState(false);
  const needle = query.trim().toLowerCase();
  const isSearching = needle !== '';
  const billCount = places.filter((place) => place.kind === 'bill').length;
  const isDoorShown =
    hasBillDoor && !isBillsOpen && !isSearching && billCount > 0;
  const pool = places.filter((place) => {
    if (isBillsOpen) return place.kind === 'bill';
    if (isDoorShown) return place.kind !== 'bill';
    return true;
  });
  const matched = pool.filter(
    (place) =>
      !isSearching ||
      place.rowName.toLowerCase().includes(needle) ||
      place.name.toLowerCase().includes(needle),
  );
  const lockOf = (place: Place) => (hasLocks ? getLock(place, isHidden) : null);
  const usable = matched.filter((place) => lockOf(place) !== 'empty');
  const empty = matched.filter((place) => lockOf(place) === 'empty');
  const nameOfAccount = (id: string) =>
    accounts.find((account) => account.id === id)?.name ?? '';

  const renderRow = (place: Place) => {
    const lock = lockOf(place);
    const isChosen = value === place.key;
    const detail = getDetail(place, hasLocks);
    return (
      <Button
        key={place.key}
        type='button'
        variant='tertiary'
        aria-pressed={lock === null ? isChosen : undefined}
        aria-disabled={lock !== null}
        className={join(
          'text-foreground! border-border h-auto min-h-14 w-full items-center justify-start gap-3 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal transition-none',
          isChosen &&
            'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
          lock !== null && 'border-dashed',
        )}
        onClick={() => {
          if (lock === null) onChange(place.key);
        }}
      >
        {place.kind === 'free' ? (
          <span
            className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
            aria-hidden='true'
          >
            <Wallet />
          </span>
        ) : (
          <ItemBadge
            name={place.name}
            emoji={place.emoji}
            itemId={place.itemId}
          />
        )}
        <span className='min-w-0 flex-1'>
          <span
            className={join(
              'block text-[15px] leading-5 font-medium break-words',
              lock !== null && 'text-muted-foreground',
            )}
          >
            {place.rowName}
          </span>
          {(lock !== null || detail !== null) && (
            <span className='text-muted-foreground block text-sm leading-5'>
              {lock === 'unknown' ? (
                MOVE_MONEY_WORDS.balanceUnknown
              ) : (
                <MaskedText>{detail ?? ''}</MaskedText>
              )}
            </span>
          )}
        </span>
        {lock !== null && (
          <Lock
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        )}
      </Button>
    );
  };

  return (
    <div role='group' aria-label={label} className='space-y-4'>
      {pool.length >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={MOVE_MONEY_WORDS.searchPlaces}
        />
      )}
      {accounts.map((account) => {
        const rows = usable.filter((place) => place.accountId === account.id);
        if (rows.length === 0) return null;
        return (
          <div key={account.id} className='space-y-2'>
            <div className='flex items-center gap-3'>
              <BankBadge name={account.institution} linkId={account.linkId} />
              <span className='min-w-0'>
                <span className='block truncate text-[15px] leading-5 font-medium'>
                  {account.name}
                </span>
                <span className='text-muted-foreground block truncate text-sm leading-5'>
                  {describeAccountLine(account)}
                </span>
              </span>
            </div>
            {rows.map(renderRow)}
          </div>
        );
      })}
      {isSearching && matched.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          {MOVE_MONEY_WORDS.noMatch}
        </p>
      )}
      {isDoorShown && (
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! border-border h-auto min-h-14 w-full justify-between gap-3 rounded-2xl border px-3! py-2! text-left font-normal transition-none'
          onClick={onOpenBills}
        >
          <span className='text-[15px] font-medium'>
            {MOVE_MONEY_WORDS.billsDoor(billCount)}
          </span>
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      )}
      {empty.length > 0 && (
        <div className='space-y-2'>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            aria-expanded={isEmptyOpen}
            className='text-muted-foreground! h-auto min-h-10 gap-1 px-1 text-sm font-medium'
            onClick={() => setIsEmptyOpen(!isEmptyOpen)}
          >
            {MOVE_MONEY_WORDS.emptyPlaces(empty.length)}
            <ChevronDown
              className={join('size-4', isEmptyOpen && 'rotate-180')}
              aria-hidden='true'
            />
          </Button>
          {isEmptyOpen &&
            empty.map((place) => (
              <div
                key={place.key}
                className='border-border text-muted-foreground flex min-h-14 items-center gap-3 rounded-2xl border border-dashed px-3 py-2'
              >
                {place.kind === 'free' ? (
                  <span
                    className='bg-muted grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
                    aria-hidden='true'
                  >
                    <Wallet />
                  </span>
                ) : (
                  <ItemBadge
                    name={place.name}
                    emoji={place.emoji}
                    itemId={place.itemId}
                  />
                )}
                <span className='min-w-0 flex-1'>
                  <span className='block text-[15px] leading-5 font-medium break-words'>
                    {place.rowName}
                  </span>
                  <span className='block truncate text-sm leading-5'>
                    {nameOfAccount(place.accountId)}
                  </span>
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/** The places money can leave or land in, grouped by account. */
export default PlaceList;
