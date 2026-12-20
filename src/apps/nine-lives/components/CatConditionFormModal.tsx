import { useRef } from 'react';

import { Modal } from '@moondreamsdev/dreamer-ui/components';

import { useSheetHistory } from '@/hooks/useBackHistory';

import type { CatCondition, LibraryCondition } from '../types';
import CatConditionFormFields from './CatConditionFormFields';

interface CatConditionFormModalProps {
  isOpen: boolean;
  householdId?: string;
  libraryConditions: LibraryCondition[];
  /** When provided, renders a required "Cat" selector so the form isn't tied to one cat. */
  catOptions?: { label: string; value: string }[];
  initialCondition?: Partial<CatCondition> | null;
  isSubmitting?: boolean;
  onSubmit: (
    condition: Partial<CatCondition> & Pick<CatCondition, 'name' | 'category' | 'status' | 'occurredAt'>,
  ) => Promise<void> | void;
  onDelete?: (conditionId: string) => Promise<void> | void;
  onClose: () => void;
}

function CatConditionFormModal({
  isOpen,
  householdId,
  libraryConditions,
  catOptions,
  initialCondition,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: CatConditionFormModalProps) {
  const closeRef = useRef<(() => void) | null>(null);
  const requestClose = () => (closeRef.current ?? onClose)();
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  return (
    <Modal id={dialogId} isOpen={isOpen} onClose={onDialogClose} title='Condition'>
      <CatConditionFormFields
        householdId={householdId}
        libraryConditions={libraryConditions}
        catOptions={catOptions}
        initialCondition={initialCondition}
        isSubmitting={isSubmitting}
        onSubmit={onSubmit}
        onDelete={onDelete}
        onClose={onClose}
        closeRef={closeRef}
      />
    </Modal>
  );
}

export default CatConditionFormModal;
