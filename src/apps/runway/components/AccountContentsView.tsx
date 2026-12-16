import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ChevronRight,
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
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import SheetHead from '@apps/runway/components/SheetHead';
import { ACCOUNT_WORDS, RUNWAY_SEARCH_THRESHOLD } from '@apps/runway/constants';
import {
  byBiggest,
  formatSigned,
  getContentsParts,
  BELOW_ID,
  SMALLER_ID,
} from '@apps/runway/utils/accountContents';
import type { OpenPurchase } from '@apps/runway/types';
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
  /** The pending charges behind the Pending row. */
  pendingPurchases: OpenPurchase[];
  looks: ReadonlyMap<string, { name: string; emoji: string | null }>;
  onOpenPurchase: (purchaseId: string) => void;
  onOpenCard: (cardId: string) => void;
  /** What a tap on a held or counted item does, or null when it has nowhere to open. */
  getItemOpener: (itemId: string) => (() => void) | null;
  onBack: () => void;
  onChooseHolds: () => void;
}

/** Everything an account's money is for, as the balance, one bar of its parts and a searchable list under it. */
function AccountContentsView({
  rows,
  balanceCents,
  warning,
  pendingPurchases,
  looks,
  onOpenPurchase,
  onOpenCard,
  getItemOpener,
  onBack,
  onChooseHolds,
}: AccountContentsViewProps) {
  const { isHidden, isScrambled } = useValuesHidden();
  const isUnscaled = isHidden || isScrambled;
  const [search, setSearch] = useState('');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = rows.find((row) => row.id === openedId) ?? null;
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

  if (
    opened !== null &&
    (opened.kind === 'pending' || opened.kind === 'free')
  ) {
    const head = (
      <>
        <BackHeading
          onBack={() => setOpenedId(null)}
          title={ACCOUNT_WORDS.holdsTitle}
        />
        <SheetHead label={opened.name} figure={formatSigned(opened.cents)} />
      </>
    );
    if (opened.kind === 'pending') {
      return (
        <div className='space-y-4'>
          {head}
          {pendingPurchases.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.pendingNone}
            </p>
          ) : (
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {pendingPurchases.map((purchase) => (
                <li key={purchase.id}>
                  <PurchaseRow
                    purchase={purchase}
                    looks={looks}
                    isBrief
                    onOpen={() => onOpenPurchase(purchase.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }
    const operands = rows.filter(
      (row) => row.kind !== 'free' && row.kind !== 'unexplained',
    );
    const otherCents =
      (balanceCents ?? 0) -
      operands.reduce((total, row) => total + row.cents, 0) -
      opened.cents;
    const sumRows = [
      {
        id: 'balance',
        label: ACCOUNT_WORDS.sumBalance,
        cents: balanceCents ?? 0,
      },
      ...operands.map((row) => ({
        id: row.id,
        label: ACCOUNT_WORDS.sumTakeOut(row.name),
        cents: -row.cents,
      })),
      ...(otherCents === 0
        ? []
        : [{ id: 'other', label: ACCOUNT_WORDS.sumOther, cents: -otherCents }]),
      { id: 'result', label: ACCOUNT_WORDS.sumResult, cents: opened.cents },
    ];
    return (
      <div className='space-y-4'>
        {head}
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {sumRows.map((entry) => (
            <li
              key={entry.id}
              className={join(
                'flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm',
                entry.id === 'result' && 'font-medium',
              )}
            >
              <span className='min-w-0 flex-1 break-words'>{entry.label}</span>
              <span className='shrink-0 whitespace-nowrap tabular-nums'>
                <SensitiveValue>{formatSigned(entry.cents)}</SensitiveValue>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const getOpener = (row: ContentsRow) =>
    row.kind === 'card' && row.card !== undefined
      ? () => onOpenCard(row.card?.id ?? '')
      : row.kind === 'pending' || row.kind === 'free'
        ? () => setOpenedId(row.id)
        : row.kind === 'held' || row.kind === 'counted'
          ? getItemOpener(row.id)
          : null;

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
              {shown.map((row) => {
                const open = getOpener(row);
                const body = [
                  row.kind === 'card' && row.card !== undefined ? (
                    <BankBadge
                      key='badge'
                      name={row.card.issuer}
                      linkId={row.card.linkId}
                    />
                  ) : row.kind === 'free' ||
                    row.kind === 'unexplained' ||
                    row.kind === 'card' ||
                    row.kind === 'pending' ? (
                    <span
                      key='badge'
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
                      key='badge'
                      name={row.name}
                      emoji={row.emoji}
                      itemId={row.id}
                    />
                  ),
                  <span
                    key='text'
                    className={join(
                      'min-w-0 flex-1 text-left text-sm break-words',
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
                  </span>,
                  <span
                    key='figure'
                    className={join(
                      'shrink-0 text-sm whitespace-nowrap tabular-nums',
                      !isHidden && row.cents < 0 && 'text-destructive',
                    )}
                  >
                    <SensitiveValue>{formatSigned(row.cents)}</SensitiveValue>
                  </span>,
                  open !== null && (
                    <ChevronRight
                      key='chevron'
                      className='text-muted-foreground size-4 shrink-0'
                      aria-hidden='true'
                    />
                  ),
                ];
                return (
                  <li key={row.id}>
                    {open === null ? (
                      <div className='flex min-h-14 items-center gap-3 px-3 py-2'>
                        {body}
                      </div>
                    ) : (
                      <Button
                        type='button'
                        variant='tertiary'
                        className='hover:bg-muted/60 h-auto min-h-14 w-full items-center justify-start gap-3 rounded-none px-3! py-2 font-normal whitespace-normal'
                        onClick={open}
                      >
                        {body}
                      </Button>
                    )}
                  </li>
                );
              })}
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
