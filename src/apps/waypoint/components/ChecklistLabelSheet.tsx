import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import LockedButton from '@/components/LockedButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import { getErrorMessage } from '@/utils/errorUtils';
import { changeChecklistLabel } from '@apps/waypoint/store/actions/checklistLabelActions';
import {
  CHECKLIST_LABEL_MAX_LENGTH,
  findSavedLabel,
} from '@apps/waypoint/utils/checklistLabels';

interface ChecklistLabelSheetProps {
  tripId: string;
  label: string | null;
  savedLabels: string[];
  sharedCount: number;
  onClose: () => void;
  onRenamed: (to: string) => void;
  onRemoved: () => void;
}

function ChecklistLabelSheet({
  tripId,
  label,
  savedLabels,
  sharedCount,
  onClose,
  onRenamed,
  onRemoved,
}: ChecklistLabelSheetProps) {
  const { confirm } = useActionModal();
  const [name, setName] = useState(label ?? '');
  const [error, setError] = useState<{ plain: string; raw: string } | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);

  if (label === null) {
    return null;
  }

  const trimmed = name.trim();
  const clash = findSavedLabel(
    trimmed,
    savedLabels.filter((saved) => saved !== label),
  );
  const canSave = trimmed !== '' && trimmed !== label && clash === null;

  const run = async (to: string | null) => {
    setIsSaving(true);
    setError(null);
    try {
      await changeChecklistLabel({ tripId, from: label, to });
      if (to === null) {
        onRemoved();
      } else {
        onRenamed(to);
      }
    } catch (changeError) {
      setError({
        plain: getErrorMessage(changeError, "We couldn't change that label."),
        raw:
          changeError instanceof Error && changeError.cause instanceof Error
            ? changeError.cause.message
            : String(changeError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    const isConfirmed = await confirm({
      title: `Remove ${label}?`,
      message: 'It stops showing as a pill. No shared to-dos carry it.',
      confirmText: 'Remove',
      destructive: true,
    });
    if (isConfirmed) {
      await run(null);
    }
  };

  const getRemoveAction = () =>
    sharedCount > 0 ? (
      <LockedButton label='Remove' title={`${label} is still in use`}>
        {label} is on {sharedCount === 1 ? '1 to-do' : `${sharedCount} to-dos`}.
        Move {sharedCount === 1 ? 'it' : 'them'} to another label first.
      </LockedButton>
    ) : (
      <DeleteIconButton
        label='Remove label'
        disabled={isSaving}
        onClick={() => void handleRemove()}
      />
    );

  return (
    <FormSheet isOpen onClose={onClose} title='Label'>
      <div className='space-y-2'>
        <Label htmlFor='checklist-label-name'>Name</Label>
        <Input
          id='checklist-label-name'
          aria-label='Name'
          variant='outline'
          value={name}
          maxLength={CHECKLIST_LABEL_MAX_LENGTH}
          onChange={(event) => setName(event.target.value)}
        />
        <p className='text-muted-foreground text-sm'>
          {clash === null
            ? `A new name reaches every to-do with this label, private ones included.${sharedCount > 0 ? ` It's on ${sharedCount === 1 ? '1 to-do' : `${sharedCount} to-dos`}, so it can't be removed yet.` : ''}`
            : `There's already a label called ${clash}.`}
        </p>
        {error !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm'>{error.plain}</p>
            <DebugDetails message={error.raw} />
          </div>
        )}
      </div>
      <ModalFooterActions
        leftActions={getRemoveAction()}
        rightActions={
          <Button
            type='button'
            disabled={!canSave || isSaving}
            onClick={() => void run(trimmed)}
          >
            {isSaving ? 'Saving…' : 'Rename'}
          </Button>
        }
      />
    </FormSheet>
  );
}

export default ChecklistLabelSheet;
