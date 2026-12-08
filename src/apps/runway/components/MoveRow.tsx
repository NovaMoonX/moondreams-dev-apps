import { useState } from 'react';
import { Wallet } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import CopyTextButton from '@/components/CopyTextButton';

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
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { ACCOUNT_MOVE_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { hasBankBalance } from '@apps/runway/engine/accounts';
import type { AccountMove } from '@apps/runway/engine/moves';
import type { OpenAccount } from '@apps/runway/types';
import {
  describeHopFor,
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
  const title = mask(describeHopTitle(view));
  const forText = describeHopFor(view);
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
          name={title}
          detail={forText}
          ariaLabel={`${title}. ${forText}. ${view.code}`}
          hiddenAriaLabel={`${title}. ${mask(forText)}. ${view.code}`}
          tick={{ checked: isDone, onChange: onDone }}
          onOpen={() => setIsOpen(true)}
        />
        <li className='flex items-center gap-2 pr-3 pb-2 pl-11'>
          <code className='bg-muted rounded-md px-2 py-0.5 font-mono text-[13px]'>
            {view.code}
          </code>
          <CopyTextButton
            text={view.code}
            label='Copy'
            variant='tertiary'
            isCompact
          />
        </li>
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
                  className='flex items-start justify-between gap-3 p-3'
                >
                  <span className='min-w-0'>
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
          <div className='border-border bg-card flex items-center justify-between gap-3 rounded-2xl border p-3'>
            <span className='min-w-0'>
              <span className='text-muted-foreground block text-sm'>
                {ACCOUNT_MOVE_WORDS.codeLabel}
              </span>
              <code className='font-mono text-base font-medium'>
                {view.code}
              </code>
              <span className='text-muted-foreground block text-sm'>
                {ACCOUNT_MOVE_WORDS.codeHelp}
              </span>
            </span>
            <CopyTextButton
              text={view.code}
              label='Copy'
              variant='secondary'
              isCompact
            />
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
