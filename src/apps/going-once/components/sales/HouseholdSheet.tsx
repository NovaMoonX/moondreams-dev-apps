import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import HouseholdQuestions from '@apps/going-once/components/sales/HouseholdQuestions';
import { updateSaleHousehold } from '@apps/going-once/store/actions/saleActions';
import type { SaleHousehold } from '@apps/going-once/types';
import {
  EMPTY_HOUSEHOLD,
  hasHouseholdAnswer,
  isSameHousehold,
} from '@apps/going-once/utils/household';

const SAVE_FAILED = "That didn't save. Check your connection and try again.";
/** An offline write never settles, so after this long it counts as kept on the device and the sheet closes. */
const QUEUED_AFTER_MS = 2000;

interface HouseholdSheetProps {
  saleId: string;
  value: SaleHousehold | null;
  onClose: () => void;
}

/** This sale's household answers in their own sheet: written on Done, only when they changed, and never touching the seller's defaults. */
function HouseholdSheet({ saleId, value, onClose }: HouseholdSheetProps) {
  const { addToast } = useToast();
  const [draft, setDraft] = useState(value ?? EMPTY_HOUSEHOLD);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const isChanged = !isSameHousehold(draft, value);
  const requestClose = useDiscardGuard({
    isDirty: isChanged,
    isBusy: isSaving,
    onClose,
    title: 'Discard these changes?',
    message: 'Buyers keep seeing the answers you had before.',
  });

  const done = async () => {
    if (isSaving) return;
    if (!isChanged) {
      onClose();
      return;
    }
    setIsSaving(true);
    setFailure(null);
    const write = updateSaleHousehold(
      saleId,
      hasHouseholdAnswer(draft) ? draft : null,
    );
    const outcome = await Promise.race([
      write.then(
        () => 'saved' as const,
        (reason: unknown) => {
          setFailure(
            reason instanceof Error ? reason : new Error(String(reason)),
          );
          return 'failed' as const;
        },
      ),
      new Promise<'queued'>((resolve) =>
        window.setTimeout(() => resolve('queued'), QUEUED_AFTER_MS),
      ),
    ]);
    if (outcome === 'failed') {
      setIsSaving(false);
      return;
    }
    if (outcome === 'queued')
      write.catch((reason: unknown) => {
        console.error(reason);
        addToast({
          title: "Your home answers didn't save",
          description: 'Open them and try again.',
          type: 'error',
        });
      });
    onClose();
  };

  return (
    <FormSheet isOpen onClose={requestClose} title='Your home'>
      <div className='space-y-3 pb-4'>
        <p className='text-muted-foreground text-sm text-pretty'>
          Changes only this sale. Your next sale starts from the answers you
          gave in Start a sale. Tap an answer again to clear it.
        </p>
        <HouseholdQuestions value={draft} onChange={setDraft} />
        {failure !== null && (
          <DebugDetails
            message={`${failure.name}: ${failure.message}`}
            facts={[
              `Sale: ${saleId}`,
              `Online: ${navigator.onLine ? 'yes' : 'no'}`,
            ]}
            trace={
              failure.stack ? { label: 'Stack', text: failure.stack } : null
            }
          />
        )}
      </div>
      <ModalFooterActions
        note={failure === null ? null : SAVE_FAILED}
        rightActions={
          <Button type='button' disabled={isSaving} onClick={() => void done()}>
            Done
          </Button>
        }
      />
    </FormSheet>
  );
}

export default HouseholdSheet;
