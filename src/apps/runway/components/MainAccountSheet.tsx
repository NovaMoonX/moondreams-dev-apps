import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import DebugDetails from '@/components/DebugDetails';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import AccountPicker from '@apps/runway/components/AccountPicker';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setMainAccount } from '@apps/runway/store/actions/accountActions';
import {
  selectAccounts,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';

const NO_ACCOUNT = '';

interface MainAccountSheetProps {
  /** An account listed first, such as the one most pays name. */
  firstId?: string | null;
  /** Opened because no main account could be worked out, so letting Runway work it out is no answer. */
  isAskedFromNudge?: boolean;
  onClose: () => void;
}

/** The small sheet that says which open account the pay comes in to; "Let Runway work it out" clears the saved choice. */
function MainAccountSheet({
  firstId = null,
  isAskedFromNudge = false,
  onClose,
}: MainAccountSheetProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const openAccounts = useAppSelector(selectAccounts);
  const accounts = [
    ...openAccounts.filter((account) => account.id === firstId),
    ...openAccounts.filter((account) => account.id !== firstId),
  ];
  const current = useAppSelector(selectMainAccountId) ?? NO_ACCOUNT;
  const isAsking = isAskedFromNudge && current === NO_ACCOUNT;
  const [choice, setChoice] = useState(isAsking ? '' : current);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);

  const save = async () => {
    if (!user || isSaving) return;
    const chosen = accounts.find((account) => account.id === choice) ?? null;
    setError(null);
    setRawError(null);
    setIsSaving(true);
    try {
      await setMainAccount(
        user.uid,
        await getRunwayEncryption(user.uid),
        chosen?.id ?? null,
        chosen === null
          ? ACCOUNT_WORDS.changeMainCleared
          : ACCOUNT_WORDS.changeMainSet(chosen.name),
      );
      addToast({
        title:
          chosen === null
            ? ACCOUNT_WORDS.mainCleared
            : ACCOUNT_WORDS.mainSaved(chosen.name),
        type: 'success',
      });
      onClose();
    } catch (saveError) {
      setRawError(getErrorMessage(saveError, String(saveError)));
      setError(
        `${ACCOUNT_WORDS.mainFailed}. ${getErrorMessage(saveError, ACCOUNT_WORDS.failed)}`,
      );
      setIsSaving(false);
    }
  };

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      title={ACCOUNT_WORDS.mainTitle}
      onClose={onClose}
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {ACCOUNT_WORDS.mainRowSub}
        </p>
        <AccountPicker
          label={ACCOUNT_WORDS.mainLabel}
          accounts={accounts}
          none={
            isAsking
              ? null
              : { value: NO_ACCOUNT, label: ACCOUNT_WORDS.mainNone }
          }
          value={choice}
          onChange={setChoice}
        />
        {error && <InlineNotice tone='warning'>{error}</InlineNotice>}
        {rawError && (
          <DebugDetails
            message={rawError}
            facts={['Write: the plan’s main account']}
          />
        )}
        <ModalFooterActions
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving || choice === current || choice === ''}
              onClick={() => void save()}
            >
              {ACCOUNT_WORDS.mainSave}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default MainAccountSheet;
