import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import { FULL_STRIP_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  getEnvelopeStretches,
  revertEnvelopeStretches,
  StretchesChanged,
  writeEnvelopeStretches,
} from '@apps/runway/store/actions/itemActions';
import type { Cents } from '@apps/runway/types';

interface FullStripProps {
  itemId: string;
  name: string;
  /** What it gets each time, which it already holds. */
  amountCents: Cents;
  heldCents: Cents;
  /** No next-fill row above it, so it is the box's only line. */
  isAlone: boolean;
}

function FullStrip({
  itemId,
  name,
  amountCents,
  heldCents,
  isAlone,
}: FullStripProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const amount = formatCents(amountCents);

  const stopFilling = async () => {
    if (isSavingRef.current || !user) return;
    const uid = user.uid;
    const from = todayAsUtcDate();
    const readStretches = () =>
      getEnvelopeStretches(store.getState().runway.versions, itemId, from);
    const back = readStretches();
    if (back.length === 0) return;
    const wrote = back.map((stretch) => {
      const { funding, maxCents } = stretch.payload;
      return maxCents === null &&
        funding.cadence.kind !== 'none' &&
        funding.amount.kind === 'exact' &&
        funding.amount.cents > 0
        ? {
            ...stretch,
            payload: { ...stretch.payload, maxCents: funding.amount.cents },
          }
        : stretch;
    });
    isSavingRef.current = true;
    setError(null);
    setFailure(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(uid);
      await writeEnvelopeStretches(uid, encryption, {
        itemId,
        stretches: wrote,
        summary: FULL_STRIP_WORDS.line(name, amount),
        note: null,
        effectiveFrom: from,
      });
      addToast({
        title: mask(FULL_STRIP_WORDS.done(name, amount)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: FULL_STRIP_WORDS.undo,
          onClick: () =>
            void revertEnvelopeStretches(uid, encryption, {
              itemId,
              current: readStretches(),
              wrote,
              back,
              summary: FULL_STRIP_WORDS.undoLine(name),
              today: todayAsUtcDate(),
            })
              .then(() =>
                addToast({ title: FULL_STRIP_WORDS.undone, type: 'success' }),
              )
              .catch((undoError: unknown) =>
                addToast({
                  title:
                    undoError instanceof StretchesChanged
                      ? FULL_STRIP_WORDS.changedSince
                      : getErrorMessage(undoError, FULL_STRIP_WORDS.failed),
                  type: 'error',
                }),
              ),
        },
      });
    } catch (saveError) {
      setError(getErrorMessage(saveError, FULL_STRIP_WORDS.failed));
      setFailure(saveError);
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div
      className={join(
        'py-2 pr-3',
        isAlone ? 'pl-3' : 'border-border border-t pl-10',
      )}
    >
      <div className='flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3'>
        <p className='text-muted-foreground min-w-0 text-[13px] sm:flex-1'>
          {FULL_STRIP_WORDS.lead(formatCents(heldCents))}
        </p>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          className='relative shrink-0 after:absolute after:inset-x-0 after:-inset-y-1.5'
          disabled={isSaving}
          onClick={() => void stopFilling()}
        >
          {FULL_STRIP_WORDS.action(amount)}
        </Button>
      </div>
      {error !== null && (
        <p className='text-destructive mt-1.5 text-sm' role='alert'>
          {error}
        </p>
      )}
      {failure !== null && (
        <DebugDetails
          message={failure instanceof Error ? failure.message : String(failure)}
          trace={
            failure instanceof Error && failure.stack
              ? { label: 'Stack trace', text: failure.stack }
              : null
          }
        />
      )}
    </div>
  );
}

export default FullStrip;
