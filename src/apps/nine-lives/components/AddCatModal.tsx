import { Modal } from '@moondreamsdev/dreamer-ui/components';

import { useSheetHistory } from '@/hooks/useBackHistory';

import CatQuickAddForm, { type CatQuickAddValues } from './CatQuickAddForm';

interface AddCatModalProps {
  isOpen: boolean;
  isSubmitting?: boolean;
  onSubmit: (values: CatQuickAddValues) => Promise<void> | void;
  onClose: () => void;
}

function AddCatModal({ isOpen, isSubmitting, onSubmit, onClose }: AddCatModalProps) {
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, onClose);
  return (
    <Modal id={dialogId} isOpen={isOpen} onClose={onDialogClose} title='New cat'>
      <p className='mb-4 text-sm text-muted-foreground'>
        Just the basics for now — you can fill in the rest later.
      </p>
      <CatQuickAddForm isSubmitting={isSubmitting} onSubmit={onSubmit} />
    </Modal>
  );
}

export default AddCatModal;
