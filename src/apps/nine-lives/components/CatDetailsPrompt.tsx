import { Modal } from '@moondreamsdev/dreamer-ui/components';

import { useSheetHistory } from '@/hooks/useBackHistory';

interface CatDetailsPromptProps {
  isOpen: boolean;
  catName: string;
  onAddDetails: () => void;
  onDismiss: () => void;
}

function CatDetailsPrompt({ isOpen, catName, onAddDetails, onDismiss }: CatDetailsPromptProps) {
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, onDismiss);
  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title={`${catName} added!`}
      actions={[
        { label: 'Not now', variant: 'secondary', onClick: onDismiss },
        { label: 'Add details', onClick: onAddDetails },
      ]}
    >
      <p className='text-sm text-muted-foreground'>
        Want to add more details for {catName} now, like lifestyle, insurance, or a vet clinic?
        You can always do this later.
      </p>
    </Modal>
  );
}

export default CatDetailsPrompt;
