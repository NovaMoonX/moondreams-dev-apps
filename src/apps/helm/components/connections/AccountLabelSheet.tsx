import { useEffect, useId, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import LockedButton from '@/components/LockedButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import { updateConnection } from '@/lib/connections/connectionCalls';
import { MAX_ACCOUNT_LABEL_LENGTH } from '@/lib/connections/contract';
import { useConnectionAccounts } from '@/lib/connections/useConnectionAccounts';
import { useConnections } from '@/lib/connections/useConnections';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { HELM_COPY } from '@apps/helm/constants';

interface AccountLabelSheetProps {
  isOpen: boolean;
  onClose: () => void;
  grantId: string;
  label: string | null;
}

interface LabelFormProps extends Omit<AccountLabelSheetProps, 'isOpen'> {
  requestClose: () => void;
  onDirtyChange: (isDirty: boolean) => void;
}

function LabelForm({
  onClose,
  requestClose,
  onDirtyChange,
  grantId,
  label,
}: LabelFormProps) {
  const fieldId = useId();
  const isOffline = useNetworkStatus() === 'offline';
  const [value, setValue] = useState(label ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { user } = useAuth();
  const { grants } = useConnections({ readerAppId: 'helm' });
  const { accounts, isLoading } = useConnectionAccounts(user?.uid ?? null);
  const accountId =
    grants.find((grant) => grant.id === grantId)?.accountId ?? null;
  const waitFor = useWaitUntilShown({ accounts, isLoading });
  const isDirty = !isSaving && value.trim() !== (label ?? '').trim();

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const save = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setFailure(null);
    try {
      const nextLabel = value.trim() === '' ? null : value.trim();
      await updateConnection({ grantId, accountLabel: nextLabel });
      if (accountId !== null) {
        await waitFor(
          (current) =>
            !current.isLoading &&
            (current.accounts.find((account) => account.id === accountId)
              ?.label ?? null) === nextLabel,
        );
      }
      onClose();
    } catch (error) {
      console.error('Helm account label was not saved', error);
      setFailure(HELM_COPY.googleLabelFailed);
      setIsSaving(false);
    }
  };

  return (
    <div className='flex flex-col gap-4'>
      <div className='space-y-1.5'>
        <label htmlFor={fieldId} className='text-sm font-medium'>
          {HELM_COPY.googleLabelField}
        </label>
        <Input
          id={fieldId}
          value={value}
          maxLength={MAX_ACCOUNT_LABEL_LENGTH}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
        />
        <p className='text-muted-foreground text-[13px] text-pretty'>
          {HELM_COPY.googleLabelHelp}
        </p>
      </div>
      {failure && (
        <p className='text-destructive text-sm text-pretty' role='alert'>
          {failure}
        </p>
      )}
      <ModalFooterActions
        cancelAction={
          <Button
            type='button'
            variant='tertiary'
            onClick={requestClose}
            disabled={isSaving}
          >
            {HELM_COPY.disconnectCancel}
          </Button>
        }
        rightActions={
          isOffline ? (
            <LockedButton
              label={HELM_COPY.googleLabelSave}
              title={HELM_COPY.connectionsNeedConnection}
            >
              <p>{HELM_COPY.connectionsNeedConnectionBody}</p>
            </LockedButton>
          ) : (
            <Button
              type='button'
              loading={isSaving}
              onClick={() => void save()}
            >
              {HELM_COPY.googleLabelSave}
            </Button>
          )
        }
      />
    </div>
  );
}

/** A short name for an account ("work"), shown beside its email wherever the account is named. */
function AccountLabelSheet({ isOpen, ...form }: AccountLabelSheetProps) {
  const [isDirty, setIsDirty] = useState(false);
  const requestClose = useDiscardGuard({
    isDirty: isOpen && isDirty,
    onClose: form.onClose,
  });

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={HELM_COPY.googleLabelTitle}
    >
      {isOpen && (
        <LabelForm
          {...form}
          requestClose={requestClose}
          onDirtyChange={setIsDirty}
        />
      )}
    </FormSheet>
  );
}

export default AccountLabelSheet;
