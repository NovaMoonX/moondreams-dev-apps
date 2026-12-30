import { useState } from 'react';
import { Wallet } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import CodeChip from '@/components/CodeChip';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { useAppSelector } from '@/store';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import BankBadge from '@apps/runway/components/BankBadge';
import HopRoute from '@apps/runway/components/HopRoute';
import ItemBadge from '@apps/runway/components/ItemBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  ACCOUNT_MOVE_WORDS,
  MOVE_MONEY_WORDS,
  MOVE_WORDS,
} from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { hasBankBalance } from '@apps/runway/engine/accounts';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { AccountMove } from '@apps/runway/engine/moves';
import { FREE_TO_SPEND_PART_ID } from '@apps/runway/engine/payTransfers';
import {
  selectAccounts,
  selectBills,
  selectCards,
  selectEnvelopes,
  selectGoals,
  selectHorizonItems,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount } from '@apps/runway/types';
import {
  describeHopSummary,
  describeHopTitle,
  type HopView,
} from '@apps/runway/utils/moveText';

interface MoveRowProps {
  view: HopView;
  accounts: readonly OpenAccount[];
  /** What the receiving account pulls and holds, when it is one a pull account was moved into; its balance paragraph and update door show in the sheet. */
  move: AccountMove | null;
  /** The account the hop ends in for its balance door; null when the hop only passes money on. */
  toAccountId: string;
  isDone: boolean;
  onDone: (isDone: boolean) => void;
}

/** What a part of a transfer is for, by id; without one, by name only when a single live item, card or account has it. */
function PartMark({ itemId, name }: { itemId: string | null; name: string }) {
  const today = todayAsUtcDate();
  const looks = useAppSelector(selectItemLooks);
  const cards = useAppSelector(selectCards);
  const accounts = useAppSelector(selectAccounts);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const events = useAppSelector((state) => selectHorizonItems(state, today));
  const findByName = () => {
    const named = [
      ...[...envelopes, ...bills, ...goals, ...events].map(
        ({ item, version }) => ({ id: item.id, name: version.payload.name }),
      ),
      ...cards,
      ...accounts,
    ].filter((entry) => entry.name === name);
    return named.length === 1 ? named[0].id : null;
  };
  if (itemId === FREE_TO_SPEND_PART_ID || name === MOVE_WORDS.freeToSpend) {
    return (
      <PriorityMark kind='free' className='size-10 rounded-xl [&_svg]:size-5' />
    );
  }
  const id = itemId ?? findByName();
  const card = cards.find((entry) => entry.id === id);
  if (card) return <BankBadge name={card.issuer} linkId={card.linkId} />;
  const account = accounts.find((entry) => entry.id === id);
  if (account) {
    return <BankBadge name={account.institution} linkId={account.linkId} />;
  }
  return (
    <ItemBadge
      name={name}
      emoji={(id && looks.get(id)?.emoji) || null}
      itemId={id}
    />
  );
}

/** One transfer between the person's accounts: ticking it says it is done (Runway moves nothing), the code goes in the bank transfer's memo, and its chevron lists what the money is for. */
function MoveRow({
  view,
  accounts,
  move,
  toAccountId,
  isDone,
  onDone,
}: MoveRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [account, setAccount] = useState<OpenedAccount | null>(null);
  const mask = useMaskedText();
  const title = describeHopTitle(view);
  const join = (name: string, code: string | null) =>
    code === null ? name : `${name}. ${code}`;
  const amount = mask(formatCents(view.cents));
  const to = view.toName;
  const target = accounts.find((entry) => entry.id === toAccountId);
  const balanceDate = target?.balanceOn ?? null;
  const isBankBalance = useAppSelector(
    (state) =>
      target !== undefined &&
      hasBankBalance(target, state.runway.accountBalances),
  );

  return (
    <li>
      <ul>
        <ItemRow
          name={amount}
          isMarkless
          detailNode={
            <HopRoute
              fromAccountId={view.fromAccountId}
              fromName={view.fromName}
              toAccountId={view.toAccountId}
              toName={to}
              accounts={accounts}
            />
          }
          ariaLabel={join(mask(title), view.code)}
          hiddenAriaLabel={join(mask(title), view.code)}
          openLabel={mask(title)}
          tick={{
            checked: isDone,
            onChange: onDone,
            label: ACCOUNT_MOVE_WORDS.tickAria(mask(title)),
          }}
          onOpen={() => setIsOpen(true)}
        />
        {view.code !== null && (
          <li className='pt-2 pr-3 pb-2.5 pl-11'>
            <CodeChip code={view.code} label={ACCOUNT_MOVE_WORDS.copyCode} />
          </li>
        )}
      </ul>
      <DetailSheet
        isOpen={isOpen && account === null}
        onClose={() => setIsOpen(false)}
        title={ACCOUNT_MOVE_WORDS.sheetTitle(to)}
        actions={<ValuesEyeButton />}
      >
        <div className='space-y-4'>
          <p className='text-sm'>
            <MaskedText>{`${describeHopSummary(view)}.`}</MaskedText>
          </p>
          <div className='space-y-2'>
            <h3 className='text-muted-foreground text-sm font-medium'>
              {ACCOUNT_MOVE_WORDS.partsHeading}
            </h3>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {view.parts.map((part, index) => (
                <li
                  key={`${part.name}:${part.finalName}:${index}`}
                  className='flex items-start gap-3 p-3'
                >
                  <PartMark itemId={part.itemId} name={part.name} />
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium break-words'>
                      {part.name}
                    </span>
                    <span className='text-muted-foreground block text-sm'>
                      {part.dueOn !== null &&
                        `${formatDateOrdinalUTC(part.dueOn)} · `}
                      {ACCOUNT_MOVE_WORDS.endsIn(part.finalName)}
                    </span>
                  </span>
                  <span className='shrink-0 font-semibold tabular-nums'>
                    <SensitiveValue>{formatCents(part.cents)}</SensitiveValue>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className='border-border bg-card space-y-2 rounded-2xl border p-3'>
            <span className='text-muted-foreground block text-sm'>
              {view.code === null
                ? MOVE_MONEY_WORDS.noCode
                : MOVE_MONEY_WORDS.codeHelp}
            </span>
            {view.code !== null && (
              <CodeChip
                code={view.code}
                label={ACCOUNT_MOVE_WORDS.copyCode}
                isLarge
              />
            )}
          </div>
          <label className='flex min-h-10 items-center gap-3 text-sm font-medium'>
            <AppCheckbox
              checked={isDone}
              onCheckedChange={(next) => onDone(Boolean(next))}
            />
            {ACCOUNT_MOVE_WORDS.tickLabel}
          </label>
          {move !== null && (
            <p className='text-muted-foreground text-sm'>
              {move.balanceCents !== null && balanceDate !== null ? (
                <MaskedText>
                  {ACCOUNT_MOVE_WORDS.freshBalance(
                    to,
                    formatCents(move.balanceCents),
                    formatDateOrdinalUTC(balanceDate),
                    formatCents(move.moveCents),
                    formatCents(move.pullsCents),
                  )}
                </MaskedText>
              ) : (target?.balanceCents ?? null) === null ||
                balanceDate === null ? (
                ACCOUNT_MOVE_WORDS.noBalance(to)
              ) : isBankBalance ? (
                ACCOUNT_MOVE_WORDS.staleBankBalance(
                  to,
                  formatDateOrdinalUTC(balanceDate),
                )
              ) : (
                ACCOUNT_MOVE_WORDS.staleBalance(
                  to,
                  formatDateOrdinalUTC(balanceDate),
                )
              )}
            </p>
          )}
          {move !== null && !isBankBalance && (
            <ActionGroup>
              <ActionRow
                isGrouped
                hasChevron
                icon={<Wallet />}
                label={ACCOUNT_MOVE_WORDS.updateBalance(to)}
                subtitle={ACCOUNT_MOVE_WORDS.updateBalanceSub}
                onClick={() =>
                  setAccount({ accountId: toAccountId, view: 'balance' })
                }
              />
            </ActionGroup>
          )}
        </div>
      </DetailSheet>
      <AccountSheets
        accounts={accounts}
        open={account}
        onChange={(next) => {
          setAccount(next);
          if (next === null) setIsOpen(false);
        }}
      />
    </li>
  );
}

export default MoveRow;
