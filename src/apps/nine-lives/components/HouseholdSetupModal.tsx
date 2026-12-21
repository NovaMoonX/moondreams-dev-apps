import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useState } from 'react';

import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import CreateOrJoinModal from '@/ui/CreateOrJoinModal';
import { getErrorMessage } from '@/utils';

import { HOUSEHOLD_CODE_LENGTH } from '../store/actions/householdsActions';

interface HouseholdSetupModalProps {
  isOpen: boolean;
  defaultName: string;
  isSubmitting?: boolean;
  onCreate: (name: string) => Promise<void> | void;
  onJoin: (inviteCode: string) => Promise<void> | void;
  onClose?: () => void;
}

function HouseholdSetupModal({
  isOpen,
  defaultName,
  isSubmitting = false,
  onCreate,
  onJoin,
  onClose,
}: HouseholdSetupModalProps) {
  const [name, setName] = useState(defaultName);
  const [joinInput, setJoinInput] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty: isOpen && (name.trim() !== defaultName.trim() || joinInput.trim() !== ''),
    isBusy: isSubmitting,
    onClose: onClose ?? (() => undefined),
  });

  const handleCreate = async () => {
    const trimmedName = name.trim();

    if (!trimmedName) {
      setCreateError('Household name is required.');
      return;
    }

    setCreateError(null);

    try {
      await onCreate(trimmedName);
    } catch (error) {
      setCreateError(getErrorMessage(error, 'Unable to create your household.'));
    }
  };

  return (
    <CreateOrJoinModal
      isOpen={isOpen}
      onClose={onClose && requestClose}
      isSubmitting={isSubmitting}
      noun='household'
      createDescription='Start a household for your cats, vets, and care records.'
      createContent={
        <>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Luna's household"
            aria-label='Household name'
            name='nine-lives-household-name'
          />
          {createError && <p className='text-destructive text-sm'>{createError}</p>}
          <Button
            onClick={handleCreate}
            disabled={isSubmitting || !name.trim()}
            className='w-full'
          >
            {isSubmitting ? 'Creating…' : 'Create household'}
          </Button>
        </>
      }
      joinDescription='Enter the code shared by someone already in the household.'
      inviteCodeLength={HOUSEHOLD_CODE_LENGTH}
      joinFieldName='nine-lives-household-invite-code'
      joinInput={joinInput}
      onJoinInputChange={setJoinInput}
      onJoin={onJoin}
    />
  );
}

export default HouseholdSetupModal;
