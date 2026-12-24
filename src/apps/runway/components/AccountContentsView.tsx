import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  CircleHelp,
  Clock,
  CreditCard,
  Hourglass,
  ListChecks,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BackHeading from '@/components/BackHeading';
import SearchInput from '@/components/SearchInput';
import SegmentedBar from '@/components/SegmentedBar';
import CodeChip from '@/components/CodeChip';
import SensitiveValue from '@/components/SensitiveValue';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import BankLogo from '@apps/runway/components/BankLogo';
import ItemBadge from '@apps/runway/components/ItemBadge';
import IconTile from '@apps/runway/components/IconTile';
import { MaskedText } from '@apps/runway/components/MaskedText';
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
  getBarCents,
  getContentsParts,
  getOffBarSign,
  hasBreakdown,
  isOffBar,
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
  started: ACCOUNT_WORDS.startedOutHelp,
  waiting: ACCOUNT_WORDS.whyWaiting,
  arriving: ACCOUNT_WORDS.whyComing,
  passing: ACCOUNT_WORDS.whyPassing,
  moved: ACCOUNT_WORDS.whyMoved,
  sentOn: ACCOUNT_WORDS.whySentOn,
};

const VERY_SHORT_SCREEN_MAX_HEIGHT = 499;

const ROWS =
  'border-border divide-border bg-card divide-y overflow-hidden rounded-2xl border [&_button:focus-visible]:-outline-offset-2';

const getSearchText = (row: ContentsRow) =>
  (row.kind === 'sentOn'
    ? `${row.name} ${row.detail}`
    : row.name
  ).toLocaleLowerCase();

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

/** The mark a row leads with, the same in the list and in a worked sum. */
function RowMark({ row }: { row: ContentsRow }) {
  if (row.route !== undefined) return <WaitingMark route={row.route} />;
  if (row.card !== undefined) {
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
  if (row.kind === 'moved') {
    return (
      <IconTile>
        {row.moved?.isComing ? <ArrowDownLeft /> : <ArrowUpRight />}
      </IconTile>
    );
  }
  if (row.kind === 'sentOn') {
    return (
      <IconTile>
        <Hourglass />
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
  children,
}: {
  open: (() => void) | null;
  isTintedByParent?: boolean;
  children: ReactNode;
}) {
  return open === null ? (
    <div className='flex min-h-14 items-center gap-3 px-3 py-2 max-[359px]:gap-2 max-[359px]:px-2'>
      {children}
    </div>
  ) : (
    <Button
      type='button'
      variant='tertiary'
      data-row-frame
      className={join(
        'text-foreground! h-auto min-h-14 w-full items-center justify-start gap-3 rounded-none px-3! py-2 font-normal whitespace-normal max-[359px]:gap-2 max-[359px]:px-2!',
        !isTintedByParent && 'hover:bg-muted/60',
      )}
      onClick={open}
    >
      {children}
    </Button>
  );
}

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
      (row.moved !== undefined ||
        getBarCents(row) !== 0 ||
        (row.comingIn ?? []).length > 0),
  );
  // Money moved and not in the balance yet is added when coming in, and taken out when going.
  const getTakenCents = (row: ContentsRow) => {
    if (!row.moved) return getBarCents(row);
    return row.moved.isComing ? -row.cents : row.cents;
  };
  const otherCents =
    (balanceCents ?? 0) -
    operands.reduce((total, row) => total + getTakenCents(row), 0) -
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
  const [search, setSearch] = useState('');
  const searchKey = search.trim().toLocaleLowerCase();
  const shown = operands.filter((row) =>
    getSearchText(row).includes(searchKey),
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
      <div
        className={join(
          'space-y-1.5',
          searchKey !== '' && 'max-sm:min-h-[60dvh]',
        )}
      >
        <h3 className='text-muted-foreground text-xs font-medium'>
          {ACCOUNT_WORDS.sumTakeOut}
        </h3>
        {operands.length >= RUNWAY_SEARCH_THRESHOLD && (
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={ACCOUNT_WORDS.contentsSearch}
            className='pb-1.5'
          />
        )}
        {shown.length === 0 && searchKey !== '' && (
          <p className='text-muted-foreground text-sm'>
            {ACCOUNT_WORDS.contentsNoMatch}
          </p>
        )}
        <ul className={join(frame, 'empty:hidden')}>
          {shown.flatMap((row) => {
            const open = getOpener(row);
            const comingIn = row.comingIn ?? [];
            const takenCents =
              getTakenCents(row) +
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
                      <span className='line-clamp-2 text-sm font-medium break-words max-[359px]:line-clamp-3'>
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
              <li key={row.id} data-row-id={row.id}>
                <RowFrame open={open}>
                  <RowMark row={row} />
                  <span className='min-w-0 flex-1 text-left text-sm font-medium break-words'>
                    {row.kind === 'card' && row.card !== undefined
                      ? row.name.replace(/^For /, '')
                      : row.name}
                  </span>
                  <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                    <SensitiveValue>
                      {`${takenCents < 0 ? '+' : ''}${formatSigned(-takenCents)}`}
                    </SensitiveValue>
                  </span>
                  {open !== null ? CHEVRON : chevronRoom}
                </RowFrame>
              </li>,
              ...comingLines,
            ];
          })}
          {otherCents !== 0 && searchKey === '' && (
            <li className={line}>
              <span className='min-w-0 flex-1 break-words'>
                {ACCOUNT_WORDS.sumOther}
                <span className='text-muted-foreground block text-xs'>
                  {ACCOUNT_WORDS.whyRest}
                </span>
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
  /** What a row's amount is made of (`hasBreakdown`), with the way back to this view. */
  renderBreakdown: (
    row: ContentsRow,
    back: { title: string; onBack: () => void },
  ) => ReactNode;
  /** The rows opened one from the other, the one shown last. */
  openedIds: readonly string[];
  onOpenRow: (rowId: string) => void;
  onCloseRow: () => void;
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
  renderBreakdown,
  openedIds,
  onOpenRow,
  onCloseRow,
  getItemOpener,
  onBack,
  onChooseHolds,
}: AccountContentsViewProps) {
  const { isHidden, isScrambled } = useValuesHidden();
  const isUnscaled = isHidden || isScrambled;
  const isVeryShort = useIsShortScreen(VERY_SHORT_SCREEN_MAX_HEIGHT);
  const [search, setSearch] = useState('');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const opened = rows.find((row) => row.id === openedIds.at(-1)) ?? null;
  const entries = getContentsParts(rows, isUnscaled);
  // The bar is left out on a very short screen, so the rows are on screen.
  const selected = isVeryShort
    ? null
    : (entries.find((entry) => entry.part.id === pickedId) ?? null);
  const searchKey = search.trim().toLocaleLowerCase();
  const ordered = isUnscaled ? rows : byBiggest(rows);
  const shown = (selected?.rows ?? ordered)
    .slice()
    .sort((a, b) => ordered.indexOf(a) - ordered.indexOf(b))
    .filter((row) => getSearchText(row).includes(searchKey));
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
          : selected.rows[0].id === 'rest'
            ? ACCOUNT_WORDS.whyRest
            : WHY[selected.rows[0].kind];

  const getOpener = (row: ContentsRow) =>
    row.kind === 'free' || hasBreakdown(row)
      ? () => onOpenRow(row.id)
      : row.kind === 'held' || row.kind === 'counted'
        ? getItemOpener(row.id)
        : null;

  const inBalance = shown.filter((row) => !isOffBar(row));
  const notYet = shown.filter(isOffBar);

  if (opened !== null && opened.kind !== 'free') {
    return renderBreakdown(opened, {
      title:
        openedIds.length > 1
          ? ACCOUNT_WORDS.sumResult
          : ACCOUNT_WORDS.holdsTitle,
      onBack: onCloseRow,
    });
  }
  if (opened !== null) {
    return (
      <div className='space-y-4 max-sm:min-h-[calc(92dvh-7.75rem)]'>
        <BackHeading
          onBack={onCloseRow}
          backLabel={ACCOUNT_WORDS.holdsTitle}
          title={opened.name}
        />
        <SheetHead
          label={ACCOUNT_WORDS.inThisAccount}
          figure={formatSigned(opened.cents)}
        />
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

  const hasOpeners = shown.some((row) => getOpener(row) !== null);
  const renderRow = (row: ContentsRow) => {
    const open = getOpener(row);
    const shownCents = isOffBar(row) ? row.cents : getBarCents(row);
    const moreCents = row.cents - shownCents;
    return (
      <li
        key={row.id}
        data-row-id={row.id}
        className={join(
          open !== null &&
            'hover:bg-muted/60 has-[[data-row-frame]:active]:bg-muted/60',
        )}
      >
        <RowFrame open={open} isTintedByParent>
          <RowMark row={row} />
          <span
            className={join(
              'min-w-0 flex-1 text-left text-sm break-words',
              row.kind === 'unexplained' && 'text-muted-foreground',
            )}
          >
            <span
              className={join(
                'line-clamp-2 font-medium',
                (row.route || row.moved) && 'max-[359px]:line-clamp-3',
              )}
            >
              {row.name}
            </span>
            {row.kind === 'counted' && isCountedMixed && (
              <span className='text-muted-foreground block'>
                {ACCOUNT_WORDS.countedHere}
              </span>
            )}
            {moreCents > 0 && (
              <span className='text-muted-foreground block'>
                <MaskedText>
                  {ACCOUNT_WORDS.stillComing(formatCents(moreCents))}
                </MaskedText>
              </span>
            )}
            {row.note && (
              <span className='text-muted-foreground block'>
                <MaskedText>{row.note}</MaskedText>
              </span>
            )}
            {row.detail && (
              <span
                className={join(
                  'text-muted-foreground',
                  row.kind === 'sentOn'
                    ? 'block'
                    : 'line-clamp-3 min-[360px]:line-clamp-2',
                )}
              >
                {row.detail}
              </span>
            )}
          </span>
          <span
            className={join(
              'shrink-0 text-sm whitespace-nowrap tabular-nums',
              !isHidden &&
                row.cents < 0 &&
                row.kind !== 'sentOn' &&
                'text-destructive',
            )}
          >
            <SensitiveValue>
              {`${getOffBarSign(row)}${formatSigned(shownCents)}`}
            </SensitiveValue>
          </span>
          {open !== null
            ? CHEVRON
            : hasOpeners && (
                <span className='size-4 shrink-0' aria-hidden='true' />
              )}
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
  };

  return (
    <div className='space-y-4 max-sm:min-h-[calc(92dvh-7.75rem)]'>
      <BackHeading onBack={onBack} title={ACCOUNT_WORDS.holdsTitle} />
      {balanceCents === null && (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.noBalance}
        </p>
      )}
      {entries.length > 0 && !isVeryShort && (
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
              isCompact={isVeryShort}
            />
          )}
          {shown.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.contentsNoMatch}
            </p>
          ) : (
            <>
              {inBalance.length > 0 && (
                <ul className={ROWS}>{inBalance.map(renderRow)}</ul>
              )}
              {notYet.length > 0 && (
                <div className='space-y-1.5'>
                  <h3 className='text-muted-foreground text-xs font-medium'>
                    {ACCOUNT_WORDS.notInBalanceYet}
                  </h3>
                  <ul className={ROWS}>{notYet.map(renderRow)}</ul>
                </div>
              )}
            </>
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
