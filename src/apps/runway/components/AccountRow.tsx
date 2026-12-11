import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import { ACCOUNT_WORDS, LINK_WORDS } from '@apps/runway/constants';
import type { OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { describeBankFacts } from '@apps/runway/utils/bankFreshness';

interface AccountRowProps {
  account: OpenAccount;
  unassignedCents: number | null;
  isMain?: boolean;
  onOpen: () => void;
}

function AccountRow({
  account,
  unassignedCents,
  isMain = false,
  onOpen,
}: AccountRowProps) {
  const { isHidden } = useValuesHidden();
  const hasBalance = account.balanceCents !== null;
  const isShort = !isHidden && unassignedCents !== null && unassignedCents < 0;
  const now = useNow(60_000);
  const bank = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.accountBalances.find(
          (entry) => entry.id === account.id,
        ) ?? null),
  );
  const { isNotShared } = useBankSharing(account.id, account.linkId);
  const bankFacts =
    bank === null ? null : describeBankFacts(bank, now, isNotShared);
  const freshness =
    bankFacts?.text ||
    (account.balanceOn === null || isNotShared
      ? null
      : (bank === null ? ACCOUNT_WORDS.balanceOn : ACCOUNT_WORDS.bankBalanceOn)(
          formatDateOrdinalUTC(account.balanceOn),
        ));
  const bankLine = [
    isMain ? ACCOUNT_WORDS.mainChip : null,
    describeAccountLine(account),
    isShort ? null : freshness,
  ]
    .filter(Boolean)
    .join(' · ');
  const detail = isShort
    ? ACCOUNT_WORDS.rowShort(bankLine, formatCents(-unassignedCents))
    : account.isPullAccount
      ? ACCOUNT_WORDS.rowPulledFrom(bankLine)
      : bankLine;
  return (
    <ItemRow
      name={account.name}
      leading={<BankBadge name={account.institution} linkId={account.linkId} />}
      detail={detail}
      detailNote={isNotShared ? LINK_WORDS.notSharedShort : null}
      isDetailWarning={isShort}
      isDetailInked={isShort}
      isDetailFresh={!isShort && (bankFacts?.isFresh ?? false)}
      figure={
        account.balanceCents === null
          ? ACCOUNT_WORDS.noBalance
          : formatCents(account.balanceCents)
      }
      isPrivate={hasBalance}
      isFigureMuted={!hasBalance}
      ariaLabel={`${account.name}${isNotShared ? `. ${LINK_WORDS.notSharedShort}` : ''}. Open`}
      onOpen={onOpen}
    />
  );
}

export default AccountRow;
