import { useState } from 'react';
import { Undo2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import CodeChip from '@/components/CodeChip';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import SheetHead from '@apps/runway/components/SheetHead';
import { ACCOUNT_MOVE_WORDS, PAIR_WORDS } from '@apps/runway/constants';
import { useUnpairAccounts } from '@apps/runway/hooks/useBankMatch';
import { usePairNames } from '@apps/runway/hooks/usePairNames';
import { selectPairCodes } from '@apps/runway/store/selectors/carriedMoveSelectors';
import type { AccountPairEntry } from '@apps/runway/store/selectors/runwaySelectors';

/** A matched move between two of the person's accounts: the amount, the day, both sides, and taking the match apart. */
function PairSheet({
  pair,
  onClose,
}: {
  pair: AccountPairEntry;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const namesOf = usePairNames();
  const unpairPair = useUnpairAccounts();
  const codes = useAppSelector(selectPairCodes);
  const code = pair.kind === 'transfer' ? codes[pair.out.id] : undefined;
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<{ text: string; raw: string } | null>(
    null,
  );
  const { title, text } = namesOf(pair);

  const unpair = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await unpairPair(user.uid, pair);
      onClose();
    } catch (unpairError) {
      setError({
        text: getErrorMessage(unpairError, PAIR_WORDS.unpairFailed),
        raw: String(unpairError),
      });
      setIsBusy(false);
    }
  };

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={title}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <SheetHead
          label={PAIR_WORDS.screenTitle}
          figure={formatCents(pair.out.amountCents)}
          fact={formatDateOrdinalUTC(pair.out.date)}
        />
        <p className='text-muted-foreground text-sm'>{text}</p>
        {code !== undefined && (
          <div className='space-y-2'>
            <span className='text-muted-foreground block text-sm'>
              {PAIR_WORDS.memoCode}
            </span>
            <CodeChip code={code} label={ACCOUNT_MOVE_WORDS.copyCode} isLarge />
          </div>
        )}
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={<Undo2 />}
            label={PAIR_WORDS.unpair}
            subtitle={error?.text ?? PAIR_WORDS.unpairSub}
            isDisabled={isBusy}
            onClick={() => void unpair()}
          />
        </ActionGroup>
        {error !== null && <DebugDetails message={error.raw} />}
      </div>
    </FormSheet>
  );
}

export default PairSheet;
