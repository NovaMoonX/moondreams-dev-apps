import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowLeftRight,
  CircleHelp,
  CreditCard,
  ListChecks,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import LazyMount from '@/components/LazyMount';
import { useAppSelector } from '@/store';
import SearchInput from '@/components/SearchInput';
import SensitiveValue from '@/components/SensitiveValue';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import HopRoute from '@apps/runway/components/HopRoute';
import IconTile from '@apps/runway/components/IconTile';
import ItemRow from '@apps/runway/components/ItemRow';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import SheetHead from '@apps/runway/components/SheetHead';
import StartedPaymentRows from '@apps/runway/components/StartedPaymentRows';
import {
  ACCOUNT_WORDS,
  CARD_MOVE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import type {
  CardMoneyPart,
  WaitingDoor,
} from '@apps/runway/engine/accountShares';
import type { BankOwed } from '@apps/runway/engine/cards';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import { selectCardDueOnByCard } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import {
  formatSigned,
  getBarCents,
  isOffBar,
} from '@apps/runway/utils/accountContents';
import type { ContentsRow } from '@apps/runway/utils/accountContents';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';

const CHUNK = 12;
const ROW_HEIGHT = 57;
const VERY_SHORT_SCREEN_MAX_HEIGHT = 499;
const LIST =
  'border-border divide-border bg-card divide-y overflow-hidden rounded-2xl border [&_button:focus-visible]:-outline-offset-2';

const isTransfer = (purchase: OpenPurchase) =>
  isOwnMoveKind(purchase) || purchase.pairedWithId !== null;

interface Line {
  key: string;
  searchText: string;
  node: ReactNode;
}

interface Group {
  label: string;
  lines: Line[];
}

interface AccountRowBreakdownProps {
  row: ContentsRow;
  /** The view Back returns to, said on its chip. */
  backTitle: string;
  /** What this account holds, so a charge says whether the person chose the account for its envelope. */
  holds: readonly string[];
  /** Whether what no account holds counts here. */
  isMain: boolean;
  purchases: readonly OpenPurchase[];
  pendingIds: ReadonlySet<string>;
  looks: ReadonlyMap<string, { name: string; emoji: string | null }>;
  /** What the card of a 'started' row owes its bank, with the payments behind the row. */
  owed: BankOwed | undefined;
  accountNameOf: (accountId: string) => string;
  cardNameOf: (cardId: string) => string;
  /** What a tap on an item does, or null when it has nowhere to open. */
  getItemOpener: (itemId: string) => (() => void) | null;
  onOpenDoor: (door: WaitingDoor) => void;
  onOpenPurchase: (purchaseId: string) => void;
  onOpenCard: (cardId: string, view: 'menu' | 'history') => void;
  onBack: () => void;
}

/** A figure of the sum that is no record of its own, so it carries no mark and opens nothing. */
const SumLine = ({ name, cents }: { name: string; cents: number }) => (
  <li className='flex items-start gap-3 p-3'>
    <span className='min-w-0 flex-1 font-medium break-words'>{name}</span>
    <span className='shrink-0 font-semibold whitespace-nowrap tabular-nums'>
      <SensitiveValue>{formatSigned(cents)}</SensitiveValue>
    </span>
    <span className='size-4 shrink-0' aria-hidden='true' />
  </li>
);

/** What one amount of an account is made of: a card's charges, the transfers that brought its money in or took it out and whatever no charge explains; the pending charges; the payments on their way; or the items a transfer not made yet is for. The lines add up to the figure. */
function AccountRowBreakdown({
  row,
  backTitle,
  holds,
  isMain,
  purchases,
  pendingIds,
  looks,
  owed,
  accountNameOf,
  cardNameOf,
  getItemOpener,
  onOpenDoor,
  onOpenPurchase,
  onOpenCard,
  onBack,
}: AccountRowBreakdownProps) {
  const { isHidden } = useValuesHidden();
  // A card's move page exists only while it has a due day, so a door to it is promised only then.
  const dueOnByCard = useAppSelector(selectCardDueOnByCard);
  const isVeryShort = useIsShortScreen(VERY_SHORT_SCREEN_MAX_HEIGHT);
  const accounts = useAppSelector(selectAccounts);
  const mask = useMaskedText();
  const [search, setSearch] = useState('');
  const byId = new Map(purchases.map((purchase) => [purchase.id, purchase]));
  const nameOf = (itemId: string) => looks.get(itemId)?.name ?? '';
  const titleOf = (purchase: OpenPurchase) =>
    getPurchaseTitle(purchase, nameOf, isHidden);

  const shareOf = (part: { purchaseId: string; cents: number }) => {
    const wholeCents = Math.abs(byId.get(part.purchaseId)?.amountCents ?? 0);
    return Math.abs(part.cents) < wholeCents
      ? [ACCOUNT_WORDS.partShareOf(formatCents(wholeCents))]
      : [];
  };

  const toChargeLine = (
    part: Extract<CardMoneyPart, { kind: 'charge' }>,
  ): Line => {
    const purchase = byId.get(part.purchaseId);
    const envelope =
      part.itemId === null ? ACCOUNT_WORDS.partNoEnvelope : nameOf(part.itemId);
    const key = `${part.purchaseId}-${part.itemId ?? ''}`;
    return purchase === undefined
      ? {
          key,
          searchText: envelope,
          node: (
            <ItemRow
              name={ACCOUNT_WORDS.partCharge}
              detail={envelope}
              figure={formatSigned(part.cents)}
              hasChevronRoom
            />
          ),
        }
      : {
          key,
          searchText: `${titleOf(purchase)} ${envelope}`,
          node: (
            <PurchaseRow
              purchase={purchase}
              looks={looks}
              isBrief
              shareCents={-part.cents}
              extraFacts={[
                ...(envelope === '' ? [] : [envelope]),
                ...shareOf(part),
              ]}
              onOpen={() => onOpenPurchase(purchase.id)}
            />
          ),
        };
  };
  const toMovedLine = (
    part: Extract<CardMoneyPart, { kind: 'moved' }>,
  ): Line => {
    const other = accountNameOf(part.otherAccountId);
    const day = formatDateOrdinalUTC(part.on);
    const name = isOffBar(row)
      ? row.kind === 'arriving'
        ? ACCOUNT_WORDS.partAlreadyHere
        : ACCOUNT_WORDS.partAlreadyMoved
      : part.cents < 0
        ? ACCOUNT_WORDS.partMovedTo(other)
        : ACCOUNT_WORDS.partMovedFrom(other);
    return {
      key: `${part.purchaseId}-${part.cents < 0}`,
      searchText: `${name} ${day}`,
      node: (
        <ItemRow
          name={name}
          leading={
            <IconTile>
              <ArrowLeftRight />
            </IconTile>
          }
          detail={[day, ...shareOf(part)].join(' · ')}
          figure={formatSigned(part.cents)}
          onOpen={
            byId.has(part.purchaseId)
              ? () => onOpenPurchase(part.purchaseId)
              : undefined
          }
        />
      ),
    };
  };

  const toItemLine = (item: {
    id: string;
    name: string;
    cents: number;
  }): Line => {
    const name = nameOf(item.id) || item.name || ACCOUNT_WORDS.partNoEnvelope;
    return {
      key: item.id,
      searchText: name,
      node: (
        <ItemRow
          name={name}
          emoji={looks.get(item.id)?.emoji ?? null}
          figure={formatSigned(item.cents)}
          hasChevronRoom
          onOpen={getItemOpener(item.id) ?? undefined}
        />
      ),
    };
  };
  const toPlainLine = (name: string, cents: number): Line => ({
    key: name,
    searchText: name,
    node: <SumLine name={name} cents={cents} />,
  });

  const started =
    row.kind === 'started' && owed !== undefined
      ? {
          landed: owed.landedNotLeft,
          waiting: owed.waiting.filter(
            (entry) => !entry.hasLeft && !entry.hasOtherLanded,
          ),
        }
      : null;
  const coveredCents =
    started === null
      ? 0
      : [
          ...started.landed,
          ...started.waiting.map((entry) => entry.payment),
        ].reduce((sum, payment) => sum + payment.amountCents, 0) - row.cents;
  const items = row.items ?? [];
  const noItemCents =
    row.items === undefined
      ? 0
      : row.cents - items.reduce((sum, item) => sum + item.cents, 0);
  const doors = [
    ...new Map(
      (row.doors ?? []).map((door) => [
        door.kind === 'card' ? `card-${door.cardId}` : door.kind,
        door,
      ]),
    ),
  ];
  const doorLabelOf = (door: WaitingDoor) =>
    door.kind === 'card'
      ? dueOnByCard[door.cardId] === undefined
        ? ACCOUNT_WORDS.partsSeeCard(cardNameOf(door.cardId))
        : CARD_MOVE_WORDS.homeRow(cardNameOf(door.cardId))
      : door.kind === 'payday'
        ? ACCOUNT_WORDS.doorPayday
        : ACCOUNT_WORDS.doorTodo;
  const alsoFrom =
    row.card?.alsoFrom === undefined ? undefined : mask(row.card.alsoFrom);
  const getDoorSubtitle = (door: WaitingDoor) => {
    if (door.kind !== 'card') return undefined;
    if (door.cardId === row.card?.id && alsoFrom !== undefined) return alsoFrom;
    return dueOnByCard[door.cardId] === undefined
      ? ACCOUNT_WORDS.doorCardNotDue
      : undefined;
  };
  const moreCents = isOffBar(row) ? 0 : row.cents - getBarCents(row);
  const headLabel = isOffBar(row)
    ? ACCOUNT_WORDS.notInBalanceYet
    : row.kind === 'waiting'
      ? ACCOUNT_WORDS.toMove
      : ACCOUNT_WORDS.inThisAccount;

  const { card } = row;
  const parts = row.parts ?? [];
  const charges = parts.filter((part) => part.kind === 'charge');
  const isChosen = (itemId: string | null) =>
    !isMain || (itemId !== null && holds.includes(itemId));
  const groups: Group[] = (
    row.kind === 'pending'
      ? [
          {
            label: ACCOUNT_WORDS.pendingCharges,
            lines: purchases
              .filter((purchase) => pendingIds.has(purchase.id))
              .map((purchase) => ({
                key: purchase.id,
                searchText: titleOf(purchase),
                node: (
                  <PurchaseRow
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
                ),
              })),
          },
        ]
      : [
          {
            label: ACCOUNT_WORDS.toMove,
            lines: [
              ...items.map(toItemLine),
              ...(noItemCents === 0
                ? []
                : [toPlainLine(ACCOUNT_WORDS.cardMoneyOther, noItemCents)]),
            ],
          },
          {
            label: ACCOUNT_WORDS.partsMoved,
            lines: parts
              .filter((part) => part.kind === 'moved')
              .map(toMovedLine),
          },
          {
            label: ACCOUNT_WORDS.partsCharges,
            lines: row.kind === 'card' ? [] : charges.map(toChargeLine),
          },
          {
            label: ACCOUNT_WORDS.partsKept,
            lines: charges
              .filter((part) => row.kind === 'card' && isChosen(part.itemId))
              .map(toChargeLine),
          },
          {
            label: ACCOUNT_WORDS.partsCounted,
            lines: charges
              .filter((part) => row.kind === 'card' && !isChosen(part.itemId))
              .map(toChargeLine),
          },
          {
            label: ACCOUNT_WORDS.partsRest,
            lines: parts
              .filter((part) => part.kind === 'unexplained')
              .map((part) => ({
                key: 'unexplained',
                searchText: ACCOUNT_WORDS.partUnexplained,
                node: (
                  <ItemRow
                    name={ACCOUNT_WORDS.partUnexplained}
                    detail={ACCOUNT_WORDS.partUnexplainedSub}
                    leading={
                      <IconTile>
                        <CircleHelp />
                      </IconTile>
                    }
                    figure={formatSigned(part.cents)}
                    hasChevronRoom
                    onOpen={
                      card === undefined
                        ? undefined
                        : () => onOpenCard(card.id, 'history')
                    }
                  />
                ),
              })),
          },
        ]
  ).filter((group) => group.lines.length > 0);
  const lineCount = groups.reduce((sum, group) => sum + group.lines.length, 0);
  const searchKey = search.trim().toLocaleLowerCase();
  const shown = groups
    .map((group) => ({
      ...group,
      lines: group.lines.filter((line) =>
        line.searchText.toLocaleLowerCase().includes(searchKey),
      ),
    }))
    .filter((group) => group.lines.length > 0);

  return (
    <div className='space-y-4 max-sm:min-h-[calc(92dvh-7.75rem)]'>
      <BackHeading
        onBack={onBack}
        backLabel={backTitle}
        title={<span className='line-clamp-2'>{row.name}</span>}
      />
      <SheetHead
        label={headLabel}
        figure={formatSigned(row.cents)}
        fact={
          moreCents > 0
            ? ACCOUNT_WORDS.stillComing(formatCents(moreCents))
            : null
        }
        isLabelDroppedWhenShort={headLabel === ACCOUNT_WORDS.inThisAccount}
      />
      {row.moved && (
        <div className='border-border bg-card space-y-2 rounded-2xl border p-3 text-sm'>
          <p className='sr-only'>
            {ACCOUNT_WORDS.movedRoute(
              accountNameOf(row.moved.fromAccountId),
              accountNameOf(row.moved.toAccountId),
            )}
          </p>
          <HopRoute
            fromAccountId={row.moved.fromAccountId}
            fromName={accountNameOf(row.moved.fromAccountId)}
            toAccountId={row.moved.toAccountId}
            toName={accountNameOf(row.moved.toAccountId)}
            accounts={accounts}
            isStrong
          />
          <p>{ACCOUNT_WORDS.movedOn(formatDateOrdinalUTC(row.moved.on))}</p>
          <p className='text-muted-foreground'>
            {ACCOUNT_WORDS.movedUntil[row.moved.until]}
          </p>
        </div>
      )}
      {doors.length > 0 && (
        <ActionGroup>
          {doors.map(([key, door]) => (
            <ActionRow
              key={key}
              isGrouped
              hasChevron
              icon={door.kind === 'card' ? <CreditCard /> : <ListChecks />}
              label={doorLabelOf(door)}
              subtitle={getDoorSubtitle(door)}
              onClick={() => onOpenDoor(door)}
            />
          ))}
        </ActionGroup>
      )}
      {started !== null && (
        <StartedPaymentRows
          waiting={started.waiting}
          landed={started.landed}
          today={todayAsUtcDate()}
          isInSum
        >
          {coveredCents !== 0 && (
            <SumLine
              name={ACCOUNT_WORDS.startedCovered}
              cents={-coveredCents}
            />
          )}
        </StartedPaymentRows>
      )}
      {lineCount >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={ACCOUNT_WORDS.partsSearch}
          isCompact={isVeryShort}
        />
      )}
      {lineCount === 0 && row.kind === 'pending' && (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.pendingNone}
        </p>
      )}
      {lineCount > 0 && shown.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.contentsNoMatch}
        </p>
      )}
      {shown.map((group) => (
        <div key={group.label} className='space-y-1.5'>
          {parts.length > 0 && (
            <h3 className='text-muted-foreground text-xs font-medium'>
              {group.label}
            </h3>
          )}
          <div className={LIST}>
            {Array.from(
              { length: Math.ceil(group.lines.length / CHUNK) },
              (_, index) =>
                group.lines.slice(index * CHUNK, (index + 1) * CHUNK),
            ).map((chunk, index) => (
              <LazyMount
                key={chunk[0].key}
                eager={index === 0}
                estimatedHeight={chunk.length * ROW_HEIGHT}
              >
                <ul className='divide-border divide-y'>
                  {chunk.map((line) => (
                    <Fragment key={line.key}>{line.node}</Fragment>
                  ))}
                </ul>
              </LazyMount>
            ))}
          </div>
        </div>
      ))}
      {card !== undefined && doors.length === 0 && (
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<CreditCard />}
            label={ACCOUNT_WORDS.partsSeeCard(cardNameOf(card.id))}
            subtitle={alsoFrom}
            onClick={() => onOpenCard(card.id, 'menu')}
          />
        </ActionGroup>
      )}
    </div>
  );
}

export default AccountRowBreakdown;
