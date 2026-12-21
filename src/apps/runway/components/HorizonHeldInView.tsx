import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import BackLink from '@/components/BackLink';
import DebugDetails from '@/components/DebugDetails';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import AccountPicker from '@apps/runway/components/AccountPicker';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { getHolderById } from '@apps/runway/engine/accounts';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';

const NO_ACCOUNT = 'none';

interface HorizonHeldInViewProps {
  itemId: string;
  name: string;
  onBack: () => void;
}

/** Which account an event's own money is kept in; the account's holds take the event's id like a goal's. */
function HorizonHeldInView({ itemId, name, onBack }: HorizonHeldInViewProps) {
  const { user } = useAuth();
  const accounts = useAppSelector(selectAccounts);
  const toastHoldsSaved = useHoldsUndo();
  const holderId = getHolderById(accounts)[itemId] ?? null;
  const [choice, setChoice] = useState(holderId ?? NO_ACCOUNT);
  const [error, setError] = useState<string | null>(null);
  const [rawError, setRawError] = useState<unknown>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const chosen = accounts.find((account) => account.id === choice) ?? null;
  const holder = accounts.find((account) => account.id === holderId) ?? null;
  const target = chosen ?? holder;
  const isUnchanged = (chosen?.id ?? null) === (holder?.id ?? null);

  const save = async () => {
    if (isSavingRef.current || !user || !target || isUnchanged) return;
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const written = await setAccountHolds(
        user.uid,
        await getRunwayEncryption(user.uid),
        target.id,
        (current) =>
          chosen
            ? Array.from(new Set([...current, itemId]))
            : current.filter((id) => id !== itemId),
        accounts,
        (id) => (id === itemId ? name : ''),
      );
      toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(target.name), written);
      onBack();
    } catch (saveError) {
      setRawError(saveError);
      setError(
        `${ACCOUNT_WORDS.holdsFailed}. ${getErrorMessage(saveError, ACCOUNT_WORDS.failed)}`,
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={onBack} />
      <ActionTitle>{ACCOUNT_WORDS.whichAccountTitle}</ActionTitle>
      <AccountPicker
        label={ACCOUNT_WORDS.whichAccountLabel}
        accounts={accounts}
        none={{ value: NO_ACCOUNT, label: ACCOUNT_WORDS.notInAccount }}
        value={choice}
        onChange={setChoice}
      />
      <AddHereDoor kinds={['account']} onAdded={({ id }) => setChoice(id)} />
      {error !== null && rawError !== null && (
        <DebugDetails message={getErrorMessage(rawError, '')} />
      )}
      <ModalFooterActions
        note={error}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={isSaving || isUnchanged}
            onClick={() => void save()}
          >
            {ACCOUNT_WORDS.holdsSave}
          </Button>
        }
      />
    </div>
  );
}

export default HorizonHeldInView;
