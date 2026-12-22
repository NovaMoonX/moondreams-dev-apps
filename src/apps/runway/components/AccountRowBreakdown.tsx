import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeftRight, CircleHelp, CreditCard } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import IconTile from '@apps/runway/components/IconTile';
import ItemRow from '@apps/runway/components/ItemRow';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import SheetHead from '@apps/runway/components/SheetHead';
import { ACCOUNT_WORDS, RUNWAY_SEARCH_THRESHOLD } from '@apps/runway/constants';
import type { CardMoneyPart } from '@apps/runway/engine/accountShares';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import type { OpenPurchase } from '@apps/runway/types';
import { formatSigned } from '@apps/runway/utils/accountContents';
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
  accountNameOf: (accountId: string) => string;
  cardNameOf: (cardId: string) => string;
  onOpenPurchase: (purchaseId: string) => void;
  onOpenCard: (cardId: string, view: 'menu' | 'history') => void;
  onBack: () => void;
}

/** What one card or pending amount of an account is made of: each charge with why it waits here, each transfer that brought its money in or took it out, and whatever no charge explains. The lines add up to the figure. */
function AccountRowBreakdown({
  row,
  backTitle,
  holds,
  isMain,
  purchases,
  pendingIds,
  looks,
  accountNameOf,
  cardNameOf,
  onOpenPurchase,
  onOpenCard,
  onBack,
}: AccountRowBreakdownProps) {
  const { isHidden } = useValuesHidden();
  const isVeryShort = useIsShortScreen(VERY_SHORT_SCREEN_MAX_HEIGHT);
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
    const [name, detail] =
      part.cents < 0
        ? [ACCOUNT_WORDS.partMovedOut, ACCOUNT_WORDS.partMovedTo(other, day)]
        : [ACCOUNT_WORDS.partMovedIn, ACCOUNT_WORDS.partMovedFrom(other, day)];
    return {
      key: `${part.purchaseId}-${part.cents < 0}`,
      searchText: `${name} ${detail}`,
      node: (
        <ItemRow
          name={name}
          leading={
            <IconTile>
              <ArrowLeftRight />
            </IconTile>
          }
          detail={[detail, ...shareOf(part)].join(' · ')}
          figure={formatSigned(part.cents)}
          onOpen={() => onOpenPurchase(part.purchaseId)}
        />
      ),
    };
  };

  const card = row.kind === 'card' ? row.card : undefined;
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
            label: ACCOUNT_WORDS.partsMoved,
            lines: parts
              .filter((part) => part.kind === 'moved')
              .map(toMovedLine),
          },
          {
            label: ACCOUNT_WORDS.partsKept,
            lines: charges
              .filter((part) => isChosen(part.itemId))
              .map(toChargeLine),
          },
          {
            label: ACCOUNT_WORDS.partsCounted,
            lines: charges
              .filter((part) => !isChosen(part.itemId))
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
      <BackHeading onBack={onBack} backLabel={backTitle} title={row.name} />
      <SheetHead
        label={ACCOUNT_WORDS.inThisAccount}
        figure={formatSigned(row.cents)}
        isLabelDroppedWhenShort
      />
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
          {row.kind === 'card' && (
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
      {card !== undefined && (
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<CreditCard />}
            label={ACCOUNT_WORDS.partsSeeCard(cardNameOf(card.id))}
            onClick={() => onOpenCard(card.id, 'menu')}
          />
        </ActionGroup>
      )}
    </div>
  );
}

export default AccountRowBreakdown;
