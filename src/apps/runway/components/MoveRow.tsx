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
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import HopRoute from '@apps/runway/components/HopRoute';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { ACCOUNT_MOVE_WORDS, MOVE_MONEY_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { hasBankBalance } from '@apps/runway/engine/accounts';
import type { AccountMove } from '@apps/runway/engine/moves';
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
  movedCents?: number;
  /** What is left of a transfer moved in part; 0 otherwise. */
  leftCents?: number;
  /** The share of the moved money that has paid bills since. */
  usedCents?: number;
  /** What the moved money covered, in the order it covered it. */
  covered?: readonly { name: string; isWhole: boolean }[];
}

/** One transfer between the person's accounts: ticking it says it is done (Runway moves nothing), the code goes in the bank transfer's memo, and its chevron lists what the money is for. */
function MoveRow({
  view,
  accounts,
  move,
  toAccountId,
  isDone,
  onDone,
  movedCents = 0,
  leftCents = 0,
  usedCents = 0,
  covered = [],
}: MoveRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [account, setAccount] = useState<OpenedAccount | null>(null);
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const title = describeHopTitle(view);
  const join = (name: string, code: string | null) =>
    code === null ? name : `${name}. ${code}`;
  const amount = mask(formatCents(view.cents));
  const movedSoFar =
    movedCents > 0
      ? ACCOUNT_MOVE_WORDS.movedSoFar(formatCents(movedCents))
      : null;
  const to = view.toName;
  const target = accounts.find((entry) => entry.id === toAccountId);
  const balanceDate = target?.balanceOn ?? null;
  const isBankBalance = useAppSelector(
    (state) =>
      target !== undefined &&
      hasBankBalance(target, state.runway.accountBalances),
  );

  // Whole or part compares two amounts, so nothing is said while they are hidden.
  const coveredLine =
    isHidden || covered.length === 0
      ? null
      : ACCOUNT_MOVE_WORDS.covered(
          [
            ...new Set(
              covered.filter((part) => part.isWhole).map((part) => part.name),
            ),
          ],
          covered.find((part) => !part.isWhole)?.name ?? null,
        );

  // A bill that left after the balance was typed makes its sum disagree with the row, so it isn't told then.
  const onwardCents = view.parts.reduce(
    (sum, part) =>
      part.finalName !== null && part.finalName !== to ? sum + part.cents : sum,
    0,
  );
  const isBalanceTold =
    move !== null &&
    move.balanceCents !== null &&
    move.moveCents === view.cents - onwardCents;

  return (
    <li>
      <ul>
        <ItemRow
          name={amount}
          detailNode={
            <>
              <HopRoute
                fromAccountId={view.fromAccountId}
                fromName={view.fromName}
                toAccountId={view.toAccountId}
                toName={to}
                accounts={accounts}
              />
              {movedSoFar !== null && (
                <span className='text-muted-foreground block text-sm'>
                  <MaskedText>{movedSoFar}</MaskedText>
                </span>
              )}
            </>
          }
          ariaLabel={join(
            movedSoFar === null
              ? mask(title)
              : `${mask(title)}. ${mask(movedSoFar)}`,
            view.code,
          )}
          hiddenAriaLabel={join(
            movedSoFar === null
              ? mask(title)
              : `${mask(title)}. ${mask(movedSoFar)}`,
            view.code,
          )}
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
          {movedSoFar !== null && (
            <p className='text-muted-foreground text-sm'>
              <MaskedText>
                {leftCents > 0
                  ? ACCOUNT_MOVE_WORDS.movedAndLeft(
                      formatCents(movedCents),
                      formatCents(leftCents),
                      usedCents > 0,
                    )
                  : `${movedSoFar}.`}
              </MaskedText>
            </p>
          )}
          {view.parts.length > 0 && (
            <div className='space-y-2'>
              <h3 className='text-muted-foreground text-sm font-medium'>
                {ACCOUNT_MOVE_WORDS.partsHeading}
              </h3>
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {view.parts.map((part, index) => (
                  <li
                    key={`${part.name}:${part.finalName}:${index}`}
                    className='flex flex-wrap items-start justify-between gap-x-3 p-3'
                  >
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium break-words'>
                        {part.name}
                      </span>
                      {part.finalName !== null && (
                        <span className='text-muted-foreground block text-sm'>
                          {part.dueOn !== null &&
                            `${formatDateOrdinalUTC(part.dueOn)} · `}
                          {ACCOUNT_MOVE_WORDS.endsIn(part.finalName)}
                        </span>
                      )}
                    </span>
                    <span className='shrink-0 font-semibold tabular-nums'>
                      {part.cents < 0 && '−'}
                      <SensitiveValue>
                        {formatCents(Math.abs(part.cents))}
                      </SensitiveValue>
                    </span>
                    {part.cents < 0 && coveredLine !== null && (
                      <span className='text-muted-foreground block basis-full text-sm'>
                        {coveredLine}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
          {move !== null && (move.balanceCents === null || isBalanceTold) && (
            <p className='text-muted-foreground text-sm'>
              {isBalanceTold && balanceDate !== null ? (
                <MaskedText>
                  {ACCOUNT_MOVE_WORDS.freshBalance(
                    to,
                    formatCents(move.balanceCents ?? 0),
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
