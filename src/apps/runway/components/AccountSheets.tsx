import { afterBackLayersClose, markReturn } from '@/hooks/useBackHistory';
import AccountSheet from '@apps/runway/components/AccountSheet';
import AccountForm from '@apps/runway/forms/AccountForm';
import type { OpenAccount } from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

export type OpenedAccount = {
  accountId: string;
  view: 'menu' | 'change' | 'balance' | 'gap' | 'contents';
  /** The rows open inside that view, outermost first. */
  rowIds?: readonly string[];
};

interface AccountSheetsProps {
  accounts: readonly OpenAccount[];
  open: OpenedAccount | null;
  onChange: (open: OpenedAccount | null) => void;
  /** Names this host for `useReturnedSheet`, so a day opened from the sheet returns to it on Back. */
  returnKey?: string;
}

/** The sheet an account opens and the form it leads to (Change the account), swapped in place; Cancel returns to the sheet. */
function AccountSheets({
  accounts,
  open,
  onChange,
  returnKey,
}: AccountSheetsProps) {
  const { openDayAbove } = useRunwayUrlState();
  const opened = accounts.find((account) => account.id === open?.accountId);
  if (!opened || !open) return null;

  if (open.view === 'change') {
    return (
      <AccountForm
        isOpen
        editing={opened}
        onClose={() => onChange(null)}
        onCancel={() => onChange({ accountId: opened.id, view: 'menu' })}
      />
    );
  }
  return (
    <AccountSheet
      account={opened}
      startView={open.view}
      startRowIds={open.rowIds}
      onClose={() => onChange(null)}
      onChange={() => onChange({ accountId: opened.id, view: 'change' })}
      onLeaveForDay={
        returnKey === undefined
          ? undefined
          : (dayKey, view, rowIds) =>
              afterBackLayersClose(() => {
                const back: OpenedAccount = {
                  accountId: opened.id,
                  view,
                  rowIds,
                };
                markReturn(returnKey, back);
                void openDayAbove(dayKey);
              })
      }
    />
  );
}

export default AccountSheets;
