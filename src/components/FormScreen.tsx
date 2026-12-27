import type { ReactNode } from 'react';

import { Modal } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import Subview, { SubviewBackButton } from '@/components/Subview';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useIsViewShown } from '@/hooks/useIsViewShown';

interface FormScreenProps {
  isOpen: boolean;
  onClose: () => void;
  /** A plain noun, the same for creating and editing. */
  title: string;
  children: ReactNode;
  /** For a form opened from another sheet that closing returns to: the modal's title gets the subview's back button too. */
  backLabel?: string;
  actions?: ReactNode;
  isTitleWrapped?: boolean;
}

/**
 * Where a form that is too long for a phone's modal lives: a full-screen subview on phones (with its
 * footer pinned to the bottom, so the form can be as long as it needs to be) and a modal from `sm` up,
 * where there is room. Forms that fit a phone screen without scrolling stay a plain `Modal`.
 */
function FormScreen({
  isOpen: isAsked,
  onClose,
  title,
  children,
  backLabel,
  actions,
  isTitleWrapped = false,
}: FormScreenProps) {
  const isViewShown = useIsViewShown();
  const isOpen = isAsked && isViewShown;
  const isPhone = useMediaQuery().isBelow('sm');
  // The phone's subview keeps its own entry; the modal needs one so Back closes it, not the screen under it.
  const { dialogId, onDialogClose } = useSheetHistory(
    isOpen && !isPhone,
    onClose,
  );

  if (!isOpen) {
    return null;
  }

  if (isPhone) {
    return (
      <Subview
        overlay
        title={title}
        headerAction={actions}
        isTitleWrapped={isTitleWrapped || actions !== undefined}
        onClose={onClose}
      >
        {children}
      </Subview>
    );
  }

  return (
    <Modal
      id={dialogId}
      isOpen
      onClose={onDialogClose}
      title={
        backLabel === undefined && actions === undefined ? (
          title
        ) : (
          <span className='flex min-w-0 items-center gap-2'>
            {backLabel !== undefined && (
              <SubviewBackButton label={backLabel} onClick={onClose} />
            )}
            <span
              className={join(
                'min-w-0 flex-1',
                isTitleWrapped ? 'wrap-break-word' : 'truncate',
              )}
            >
              {title}
            </span>
            {actions}
          </span>
        )
      }
    >
      {children}
    </Modal>
  );
}

export default FormScreen;
