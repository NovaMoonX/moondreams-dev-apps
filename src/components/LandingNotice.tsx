import { useEffect, useState, type ReactNode } from 'react';
import DebugDetails from '@/components/DebugDetails';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import { hasDialogOnTop } from '@/utils/dialogUtils';
import { getErrorMessage } from '@/utils/errorUtils';

const RECHECK_MS = 400;

const shownThisSession = new Set<string>();

interface LandingNoticeProps {
  /** True while the person has not seen the note and the screen has what it needs to show it. */
  isDue: boolean;
  /** Marks the note seen; the confirm button waits for it and shows its failure. */
  onSeen: () => Promise<void>;
  title: string;
  confirmLabel: string;
  failedMessage: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** A one-time note that opens by itself the first time the person lands where it is mounted, never over another open sheet, and at most once a session even when marking it seen fails. Closing it any other way marks it seen too. */
function LandingNotice({
  isDue,
  onSeen,
  title,
  confirmLabel,
  failedMessage,
  actions,
  children,
}: LandingNoticeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDone, setIsDone] = useState(() => shownThisSession.has(title));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ line: string; raw: string } | null>(
    null,
  );
  const isWaiting = isDue && !isOpen && !isDone;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setInterval(() => {
      if (hasDialogOnTop()) return;
      setIsOpen(true);
    }, RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [isWaiting]);

  const finish = () => {
    shownThisSession.add(title);
    setIsOpen(false);
    setIsDone(true);
  };

  const dismiss = () => {
    finish();
    onSeen().catch((seenError: unknown) =>
      console.error('A landing notice was not marked seen', seenError),
    );
  };

  const confirm = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await onSeen();
      finish();
    } catch (saveError) {
      setError({
        line: getErrorMessage(saveError, failedMessage),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={dismiss}
      title={title}
      actions={actions}
      footer={
        <div className='p-4'>
          <Button
            type='button'
            className='w-full'
            disabled={isSaving}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {children}
      {error !== null && (
        <>
          <p className='text-destructive mt-4 text-sm' role='alert'>
            {error.line}
          </p>
          <DebugDetails message={error.raw} className='mt-2' />
        </>
      )}
    </DetailSheet>
  );
}

export default LandingNotice;
