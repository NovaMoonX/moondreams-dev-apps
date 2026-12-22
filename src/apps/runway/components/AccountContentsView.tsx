import { Children, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDown,
  ChevronRight,
  CircleHelp,
  ArrowLeftRight,
  Clock,
  CreditCard,
  ListChecks,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BackHeading from '@/components/BackHeading';
import SearchInput from '@/components/SearchInput';
import SegmentedBar from '@/components/SegmentedBar';
import CodeChip from '@/components/CodeChip';
import HelpTip from '@/components/HelpTip';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import BankLogo from '@apps/runway/components/BankLogo';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import SheetHead from '@apps/runway/components/SheetHead';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  ACCOUNT_MOVE_WORDS,
  ACCOUNT_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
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
  waiting: ACCOUNT_WORDS.whyWaiting,
  arriving: ACCOUNT_WORDS.whyComing,
  passing: ACCOUNT_WORDS.whyPassing,
};

const getBarCents = (row: ContentsRow) => row.barCents ?? row.cents;

const codesOf = (row: ContentsRow) => [
  ...(row.route?.codes ?? []),
  ...(row.code == null ? [] : [row.code]),
];

function WaitingEnd({ accountId }: { accountId: string }) {
  const account = useAppSelector((state) =>
    state.runway.accounts.find((entry) => entry.id === accountId),
  );
  const link = useAppSelector((state) =>
    account?.linkId == null
      ? null
      : (state.runway.links.find((entry) => entry.id === account.linkId) ??
        null),
  );
  const name = account?.institution ?? account?.name ?? '';
  return (
    <BankLogo
      link={link}
      name={name}
      className='border-border size-6 shrink-0 rounded-full border p-px'
      fallback={
        <span className='bg-muted text-muted-foreground grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold'>
          {name.charAt(0).toUpperCase()}
        </span>
      }
    />
  );
}

function WaitingMark({
  route,
}: {
  route: { fromAccountId: string; toAccountId: string };
}) {
  return (
    <span
      className='flex w-10 shrink-0 flex-col items-center gap-0.5'
      aria-hidden='true'
    >
      <WaitingEnd accountId={route.fromAccountId} />
      <ArrowDown className='text-muted-foreground size-3 shrink-0' />
      <WaitingEnd accountId={route.toAccountId} />
    </span>
  );
}

function IconTile({ children }: { children: ReactNode }) {
  return (
    <span
      className='border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border [&_svg]:size-5'
      aria-hidden='true'
    >
      {children}
    </span>
  );
}

/** The mark a row leads with, the same in the list and in a worked sum. */
function RowMark({ row }: { row: ContentsRow }) {
  if (row.route !== undefined) return <WaitingMark route={row.route} />;
  if (row.kind === 'card' && row.card !== undefined) {
    return <BankBadge name={row.card.issuer} linkId={row.card.linkId} />;
  }
  if (row.kind === 'free') {
    return (
      <PriorityMark kind='free' className='size-10 rounded-xl [&_svg]:size-5' />
    );
  }
  if (row.kind === 'card') {
    return (
      <IconTile>
        <CreditCard />
      </IconTile>
    );
  }
  if (row.kind === 'pending') {
    return (
      <IconTile>
        <Clock />
      </IconTile>
    );
  }
  if (row.kind === 'unexplained') {
    return (
      <IconTile>
        <CircleHelp />
      </IconTile>
    );
  }
  return <ItemBadge name={row.name} emoji={row.emoji} itemId={row.id} />;
}

/** A row's frame: a button when it opens something, else a plain line. */
function RowFrame({
  open,
  isTintedByParent = false,
  help = null,
  label,
  children,
}: {
  open: (() => void) | null;
  isTintedByParent?: boolean;
  /** A help control beside the name: the row's button is then laid under its content, since buttons don't nest. */
  help?: ReactNode;
  label?: string;
  children: ReactNode;
}) {
  if (open !== null && help !== null) {
    const [mark, name, ...rest] = Children.toArray(children);
    return (
      <div className='relative flex min-h-14 items-center gap-3 px-3 py-2 text-sm'>
        <Button
          type='button'
          variant='base'
          data-row-frame
          aria-label={label}
          className='absolute inset-0 h-full w-full'
          onClick={open}
        />
        {mark}
        {name}
        <span className='relative mr-auto'>{help}</span>
        {rest}
      </div>
    );
  }
  return open === null ? (
    <div className='flex min-h-14 items-center gap-3 px-3 py-2'>{children}</div>
  ) : (
    <Button
      type='button'
      variant='tertiary'
      data-row-frame
      className={join(
        'text-foreground! h-auto min-h-14 w-full items-center justify-start gap-3 rounded-none px-3! py-2 font-normal whitespace-normal',
        !isTintedByParent && 'hover:bg-muted/60',
      )}
      onClick={open}
    >
      {children}
    </Button>
  );
}

const isTransfer = (purchase: OpenPurchase) =>
  isOwnMoveKind(purchase) || purchase.pairedWithId !== null;

const CHEVRON = (
  <ChevronRight
    className='text-muted-foreground size-4 shrink-0'
    aria-hidden='true'
  />
);

/** A balance, what each part takes from it and what is left, one operand per row; a remainder no row explains is its own line. */
export function WorkedSum({
  rows,
  balanceCents,
  resultLabel,
  resultCents,
  getOpener,
  isShort = false,
}: {
  rows: readonly ContentsRow[];
  balanceCents: number | null;
  resultLabel: string;
  resultCents: number;
  getOpener: (row: ContentsRow) => (() => void) | null;
  isShort?: boolean;
}) {
  const operands = rows.filter(
    (row) =>
      row.kind !== 'unexplained' &&
      row.kind !== 'arriving' &&
      row.kind !== 'passing' &&
      (getBarCents(row) !== 0 || (row.comingIn ?? []).length > 0),
  );
  const otherCents =
    (balanceCents ?? 0) -
    operands.reduce((total, row) => total + getBarCents(row), 0) -
    resultCents;
  const frame =
    'border-border divide-border bg-card divide-y rounded-2xl border';
  const line =
    'flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm';
  const opensComing = operands.some((row) =>
    (row.comingIn ?? []).some((entry) =>
      rows.some(
        (other) =>
          other.kind === 'arriving' &&
          other.route?.fromAccountId === entry.fromAccountId &&
          getOpener(other) !== null,
      ),
    ),
  );
  const chevronRoom = (opensComing ||
    operands.some((row) => getOpener(row) !== null)) && (
    <span className='size-4 shrink-0' aria-hidden='true' />
  );
  return (
    <>
      <ul className={frame}>
        <li className={line}>
          <span className='min-w-0 flex-1 break-words'>
            {ACCOUNT_WORDS.sumBalance}
          </span>
          <span className='shrink-0 whitespace-nowrap tabular-nums'>
            <SensitiveValue>{formatSigned(balanceCents ?? 0)}</SensitiveValue>
          </span>
          {chevronRoom}
        </li>
      </ul>
      <div className='space-y-1.5'>
        <h3 className='text-muted-foreground text-xs font-medium'>
          {ACCOUNT_WORDS.sumTakeOut}
        </h3>
        <ul className={frame}>
          {operands.flatMap((row) => {
            const open = getOpener(row);
            const comingIn = row.comingIn ?? [];
            const takenCents =
              getBarCents(row) +
              comingIn.reduce((sum, entry) => sum + entry.cents, 0);
            const comingLines = comingIn.map((entry) => {
              const arriving = rows.find(
                (other) =>
                  other.kind === 'arriving' &&
                  other.route?.fromAccountId === entry.fromAccountId,
              );
              const comingOpen =
                arriving === undefined ? null : getOpener(arriving);
              return (
                <li key={`${row.id}-from-${entry.fromAccountId}`}>
                  <RowFrame open={comingOpen}>
                    {arriving !== undefined && <RowMark row={arriving} />}
                    <span className='min-w-0 flex-1 text-left'>
                      <span className='block text-sm font-medium break-words'>
                        {arriving?.name ?? ACCOUNT_WORDS.sumComingIn}
                      </span>
                      <span className='text-muted-foreground block text-xs break-words'>
                        {ACCOUNT_WORDS.sumComingFor(row.name)}
                      </span>
                    </span>
                    <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                      <SensitiveValue>
                        {`+${formatCents(entry.cents)}`}
                      </SensitiveValue>
                    </span>
                    {comingOpen !== null ? CHEVRON : chevronRoom}
                  </RowFrame>
                </li>
              );
            });
            return [
              <li key={row.id}>
                <RowFrame open={open}>
                  <RowMark row={row} />
                  <span className='min-w-0 flex-1 text-left text-sm font-medium break-words'>
                    {row.kind === 'card' && row.card !== undefined
                      ? row.name.replace(/^For /, '')
                      : row.name}
                  </span>
                  <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                    <SensitiveValue>{formatSigned(-takenCents)}</SensitiveValue>
                  </span>
                  {open !== null ? CHEVRON : chevronRoom}
                </RowFrame>
              </li>,
              ...comingLines,
            ];
          })}
          {otherCents !== 0 && (
            <li className={line}>
              <span className='min-w-0 flex-1 break-words'>
                {ACCOUNT_WORDS.sumOther}
              </span>
              <span className='shrink-0 whitespace-nowrap tabular-nums'>
                <SensitiveValue>{formatSigned(-otherCents)}</SensitiveValue>
              </span>
              {chevronRoom}
            </li>
          )}
        </ul>
      </div>
      <ul
        className={join(
          frame,
          isShort &&
            'border-(--runway-warning-edge) bg-(--runway-warning-soft)',
        )}
      >
        <li className={join(line, 'font-medium')}>
          <span className='min-w-0 flex-1 break-words'>{resultLabel}</span>
          <span
            className={join(
              'shrink-0 text-base font-semibold whitespace-nowrap tabular-nums',
              isShort && 'text-(--runway-warning-ink)',
            )}
          >
            <SensitiveValue>{formatSigned(resultCents)}</SensitiveValue>
          </span>
          {chevronRoom}
        </li>
      </ul>
    </>
  );
}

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
  // "Counted here" names the exception: per row where some items did choose this account, once under the list when none did.
  const hasCounted = rows.some((row) => row.kind === 'counted');
  const isCountedMixed = hasCounted && rows.some((row) => row.kind === 'held');
  const isCountedAll = hasCounted && !isCountedMixed;
  const why =
    selected === null
      ? null
      : selected.part.id === SMALLER_ID
        ? ACCOUNT_WORDS.whySmaller
        : selected.part.id === BELOW_ID
          ? ACCOUNT_WORDS.whyBelowZero
          : WHY[selected.rows[0].kind];

  const getOpener = (row: ContentsRow) =>
    row.kind === 'card' && row.card !== undefined
      ? () => onOpenCard(row.card?.id ?? '')
      : row.kind === 'pending' || row.kind === 'free'
        ? () => setOpenedId(row.id)
        : row.kind === 'held' || row.kind === 'counted'
          ? getItemOpener(row.id)
          : row.kind === 'waiting' ||
              row.kind === 'arriving' ||
              row.kind === 'passing'
            ? (row.open ?? null)
            : null;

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
                <PurchaseRow
                  key={purchase.id}
                  purchase={purchase}
                  looks={looks}
                  isBrief
                  leading={
                    isTransfer(purchase) ? (
                      <IconTile>
                        <ArrowLeftRight />
                      </IconTile>
                    ) : undefined
                  }
                  onOpen={() => onOpenPurchase(purchase.id)}
                />
              ))}
            </ul>
          )}
        </div>
      );
    }
    return (
      <div className='space-y-4'>
        {head}
        <WorkedSum
          rows={rows.filter((row) => row.kind !== 'free')}
          balanceCents={balanceCents}
          resultLabel={ACCOUNT_WORDS.sumResult}
          resultCents={opened.cents}
          getOpener={getOpener}
        />
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={ACCOUNT_WORDS.holdsTitle} />
      {balanceCents === null && (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.noBalance}
        </p>
      )}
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
            <ul className='border-border divide-border bg-card divide-y overflow-hidden rounded-2xl border'>
              {shown.map((row) => {
                const open = getOpener(row);
                return (
                  <li
                    key={row.id}
                    className={join(
                      open !== null &&
                        'hover:bg-muted/60 has-[[data-row-frame]:active]:bg-muted/60',
                    )}
                  >
                    <RowFrame
                      open={open}
                      isTintedByParent
                      help={
                        row.kind === 'pending' ? (
                          <HelpTip title={row.name}>
                            <p>{ACCOUNT_WORDS.whyPending}</p>
                          </HelpTip>
                        ) : null
                      }
                      label={row.name}
                    >
                      <RowMark row={row} />
                      <span
                        className={join(
                          'min-w-0 text-left text-sm break-words',
                          row.kind !== 'pending' && 'flex-1',
                          row.kind === 'unexplained' && 'text-muted-foreground',
                        )}
                      >
                        <span className='block font-medium'>{row.name}</span>
                        {row.kind === 'counted' && isCountedMixed && (
                          <span className='text-muted-foreground block'>
                            {ACCOUNT_WORDS.countedHere}
                          </span>
                        )}
                        {row.detail && (
                          <span className='text-muted-foreground line-clamp-3 min-[360px]:line-clamp-2'>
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
                        <SensitiveValue>
                          {formatSigned(row.cents)}
                        </SensitiveValue>
                      </span>
                      {open !== null && CHEVRON}
                    </RowFrame>
                    {codesOf(row).length > 0 && (
                      <div className='flex flex-wrap gap-2 pr-3 pb-2.5 pl-16'>
                        {codesOf(row).map((code) => (
                          <CodeChip
                            key={code}
                            code={code}
                            label={ACCOUNT_MOVE_WORDS.copyCode}
                          />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {isCountedAll && (
            <p className='text-muted-foreground text-xs'>
              {ACCOUNT_WORDS.countedCaption}
            </p>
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
