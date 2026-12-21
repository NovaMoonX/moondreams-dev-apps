import { useState } from 'react';
import type { ReactNode } from 'react';

import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Lock } from 'lucide-react';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useIsViewShown } from '@/hooks/useIsViewShown';

interface LockedButtonProps {
  label: string;
  /** The dialog's title, the lock stated plainly ("Creating trips is turned off"). */
  title: string;
  /** Why it is locked and what the person can still do. */
  children: ReactNode;
  size?: 'sm';
  className?: string;
}

/** A control the person is kept out of: visible, with a lock and a dashed outline; a tap (never a hover) opens a dialog that says why. Not natively `disabled`, which a phone gives no hover or tap, and never faded with `opacity-*` (the label stayed under 3:1); the state is in the accessible name because Dreamer UI's `Button` drops `aria-disabled`. */
function LockedButton({
  label,
  title,
  children,
  size,
  className,
}: LockedButtonProps) {
  const [isAsked, setIsOpen] = useState(false);
  const isViewShown = useIsViewShown();
  const isOpen = isAsked && isViewShown;
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () =>
    setIsOpen(false),
  );

  return (
    <>
      <Button
        variant='secondary'
        size={size}
        className={join('gap-2 border border-dashed', className)}
        onClick={() => setIsOpen(true)}
      >
        <Lock className='h-4 w-4' aria-hidden />
        {label}
        <span className='sr-only'>, turned off</span>
      </Button>
      {isViewShown && (
        <Modal
          id={dialogId}
          isOpen={isOpen}
          onClose={onDialogClose}
          title={title}
        >
          <div className='space-y-4'>
            <div className='text-muted-foreground space-y-2 text-sm'>
              {children}
            </div>
            <div className='flex justify-end'>
              <Button onClick={onDialogClose}>Got it</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export default LockedButton;
