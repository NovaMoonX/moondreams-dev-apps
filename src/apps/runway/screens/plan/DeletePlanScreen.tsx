import { useState } from 'react';
import { Trash2, TriangleAlert } from 'lucide-react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ModalFooterActions from '@/components/ModalFooterActions';
import Subview from '@/components/Subview';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from 'react-redux';

import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { waitUntil } from '@/utils/waitUntil';
import { DELETE_PLAN_WORDS } from '@apps/runway/constants';
import {
  deleteRunwayPlan,
  isPhraseTyped,
} from '@apps/runway/store/actions/deletePlanActions';
import { clearRunway, setKeyStatus } from '@apps/runway/store/runwaySlice';
import { forgetSetup } from '@apps/runway/utils/setupStore';

interface DeletePlanScreenProps {
  onClose: () => void;
  onDeleted: () => void;
}

const GONE_WAIT_MS = 5000;

/** Asks for the typed phrase, then deletes; a failed run leaves the screen open to run again. */
function DeletePlanScreen({ onClose, onDeleted }: DeletePlanScreenProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const [phrase, setPhrase] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canDelete = isPhraseTyped(phrase) && !isBusy;
  // A plan that was never tracked holds no purchases, so the words leave them out.
  const hasPurchases = useAppSelector(
    ({ runway }) =>
      (runway.plan?.trackingPeriods.length ?? 0) > 0 ||
      runway.purchases.length > 0 ||
      runway.needsHome.length > 0,
  );

  const remove = async () => {
    if (!user || !canDelete) return;
    const isConfirmed = await confirm({
      title: DELETE_PLAN_WORDS.confirmTitle,
      message: hasPurchases
        ? DELETE_PLAN_WORDS.confirmMessage
        : DELETE_PLAN_WORDS.confirmMessageNoPurchases,
      confirmText: DELETE_PLAN_WORDS.confirmText,
      destructive: true,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      await deleteRunwayPlan(user.uid, phrase);
      forgetSetup(user.uid);
      // The listeners stay on through the delete so the device's copy drops what the server removed.
      await waitUntil(
        () => {
          const { runway } = store.getState();
          return runway.plan === null && runway.items.length === 0;
        },
        { timeoutMs: GONE_WAIT_MS },
      );
      dispatch(clearRunway());
      dispatch(setKeyStatus('loading'));
      onDeleted();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, DELETE_PLAN_WORDS.partial));
      setIsBusy(false);
    }
  };

  return (
    <Subview overlay title={DELETE_PLAN_WORDS.title} onClose={onClose}>
      <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
        <div className='border-destructive/50 bg-destructive/10 text-destructive flex items-start gap-2.5 rounded-xl border p-3 text-sm'>
          <TriangleAlert
            className='mt-0.5 h-4 w-4 shrink-0'
            aria-hidden='true'
          />
          <div className='min-w-0 text-pretty'>
            <p className='font-semibold'>
              {hasPurchases
                ? DELETE_PLAN_WORDS.goes
                : DELETE_PLAN_WORDS.goesNoPurchases}
            </p>
            <p>{DELETE_PLAN_WORDS.kept}</p>
          </div>
        </div>
        <div className='space-y-2'>
          <p className='text-muted-foreground block text-xs'>
            {DELETE_PLAN_WORDS.phraseLabel}
          </p>
          <Input
            aria-label={DELETE_PLAN_WORDS.phraseLabel}
            variant='outline'
            value={phrase}
            autoComplete='off'
            autoCapitalize='none'
            spellCheck={false}
            disabled={isBusy}
            onChange={(changeEvent) => setPhrase(changeEvent.target.value)}
          />
        </div>
        {error && (
          <p className='text-destructive text-sm text-pretty' role='alert'>
            {error}
          </p>
        )}
        <ModalFooterActions
          rightActions={
            <Button
              type='button'
              variant='destructive'
              className='gap-2'
              disabled={!canDelete}
              onClick={() => void remove()}
            >
              <Trash2 className='h-4 w-4' aria-hidden='true' />
              <span>
                {isBusy ? 'Deleting…' : DELETE_PLAN_WORDS.confirmText}
              </span>
            </Button>
          }
        />
      </div>
    </Subview>
  );
}

export default DeletePlanScreen;
