import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  CircleHelp,
  Clock,
  CreditCard,
  ListChecks,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BackHeading from '@/components/BackHeading';
import SearchInput from '@/components/SearchInput';
import SegmentedBar from '@/components/SegmentedBar';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import SheetHead from '@apps/runway/components/SheetHead';
import { ACCOUNT_WORDS, RUNWAY_SEARCH_THRESHOLD } from '@apps/runway/constants';
import {
  byBiggest,
  formatSigned,
  getContentsParts,
  BELOW_ID,
  SMALLER_ID,
} from '@apps/runway/utils/accountContents';
import type {
  ContentsKind,
  ContentsRow,
} from '@apps/runway/utils/accountContents';

const WHY: Record<ContentsKind, string> = {
  held: ACCOUNT_WORDS.whyHeld,
  counted: ACCOUNT_WORDS.whyCounted,
  free: ACCOUNT_WORDS.whyFree,
  unexplained: ACCOUNT_WORDS.whyNotExplained,
  card: ACCOUNT_WORDS.whyCardMoney,
  pending: ACCOUNT_WORDS.whyPending,
};

interface AccountContentsViewProps {
  rows: ContentsRow[];
  balanceCents: number | null;
  warning: ReactNode;
  onBack: () => void;
  onChooseHolds: () => void;
}

/** Everything an account's money is for, as the balance, one bar of its parts and a searchable list under it. */
function AccountContentsView({
  rows,
  balanceCents,
  warning,
  onBack,
  onChooseHolds,
}: AccountContentsViewProps) {
  const { isHidden, isScrambled } = useValuesHidden();
  const isUnscaled = isHidden || isScrambled;
  const [search, setSearch] = useState('');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const entries = getContentsParts(rows, isUnscaled);
  const selected = entries.find((entry) => entry.part.id === pickedId) ?? null;
  const searchKey = search.trim().toLocaleLowerCase();
  const ordered = isUnscaled ? rows : byBiggest(rows);
  const shown = (selected?.rows ?? ordered)
    .slice()
    .sort((a, b) => ordered.indexOf(a) - ordered.indexOf(b))
    .filter((row) => row.name.toLocaleLowerCase().includes(searchKey));
  const why =
    selected === null
      ? null
      : selected.part.id === SMALLER_ID
        ? ACCOUNT_WORDS.whySmaller
        : selected.part.id === BELOW_ID
          ? ACCOUNT_WORDS.whyBelowZero
          : WHY[selected.rows[0].kind];

  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={ACCOUNT_WORDS.holdsTitle} />
      <SheetHead
        label={ACCOUNT_WORDS.contentsBalance}
        figure={
          balanceCents === null
            ? ACCOUNT_WORDS.noBalance
            : formatCents(balanceCents)
        }
      />
      {entries.length > 0 && (
        <SegmentedBar
          parts={entries.map((entry) => entry.part)}
          selectedId={selected?.part.id ?? null}
          onSelect={setPickedId}
          isHidden={isUnscaled}
          ariaLabel={ACCOUNT_WORDS.contentsBar}
        />
      )}
      {why !== null && (
        <p className='text-muted-foreground text-sm' aria-live='polite'>
          {why}
        </p>
      )}
      {warning}
      {rows.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.holdsEmpty}
        </p>
      ) : (
        <>
          {rows.length >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={ACCOUNT_WORDS.contentsSearch}
            />
          )}
          {shown.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.contentsNoMatch}
            </p>
          ) : (
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {shown.map((row) => (
                <li
                  key={row.id}
                  className='flex min-h-14 items-center gap-3 px-3 py-2'
                >
                  {row.kind === 'free' ||
                  row.kind === 'unexplained' ||
                  row.kind === 'card' ||
                  row.kind === 'pending' ? (
                    <span
                      className='border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border [&_svg]:size-5'
                      aria-hidden='true'
                    >
                      {row.kind === 'free' ? (
                        <Wallet />
                      ) : row.kind === 'card' ? (
                        <CreditCard />
                      ) : row.kind === 'pending' ? (
                        <Clock />
                      ) : (
                        <CircleHelp />
                      )}
                    </span>
                  ) : (
                    <ItemBadge
                      name={row.name}
                      emoji={row.emoji}
                      itemId={row.id}
                    />
                  )}
                  <span
                    className={join(
                      'min-w-0 flex-1 text-sm break-words',
                      row.kind === 'unexplained' && 'text-muted-foreground',
                    )}
                  >
                    <span className='line-clamp-2 font-medium'>{row.name}</span>
                    {row.kind === 'counted' && (
                      <span className='text-muted-foreground block'>
                        {ACCOUNT_WORDS.countedHere}
                      </span>
                    )}
                    {row.detail && (
                      <span className='text-muted-foreground line-clamp-2'>
                        {row.detail}
                      </span>
                    )}
                  </span>
                  <span
                    className={join(
                      'shrink-0 text-sm whitespace-nowrap tabular-nums',
                      !isHidden && row.cents < 0 && 'text-destructive',
                    )}
                  >
                    <SensitiveValue>{formatSigned(row.cents)}</SensitiveValue>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Button
        type='button'
        variant='secondary'
        className='w-full'
        onClick={onChooseHolds}
      >
        <ListChecks aria-hidden='true' />
        {ACCOUNT_WORDS.chooseHolds}
      </Button>
    </div>
  );
}

export default AccountContentsView;
