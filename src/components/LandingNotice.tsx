import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import { getErrorMessage } from '@/utils/errorUtils';

const RECHECK_MS = 400;

const isCovered = () =>
  Array.from(document.querySelectorAll('[role="dialog"]')).some(
    (dialog) => getComputedStyle(dialog).pointerEvents !== 'none',
  );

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

/** A one-time note that opens by itself the first time the person lands where it is mounted, never over another open sheet. Closing it any other way marks it seen too. */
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
  const [isDone, setIsDone] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isWaiting = isDue && !isOpen && !isDone;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setInterval(() => {
      if (isCovered()) return;
      setIsOpen(true);
    }, RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [isWaiting]);

  const finish = () => {
    setIsOpen(false);
    setIsDone(true);
  };

  const dismiss = () => {
    finish();
    onSeen().catch(() => undefined);
  };

  const confirm = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await onSeen();
      finish();
    } catch (saveError) {
      setError(getErrorMessage(saveError, failedMessage));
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
        <p className='text-destructive mt-4 text-sm' role='alert'>
          {error}
        </p>
      )}
    </DetailSheet>
  );
}

export default LandingNotice;
