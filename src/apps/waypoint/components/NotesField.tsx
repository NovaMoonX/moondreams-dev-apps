import { useState } from 'react';

import { Button, Textarea } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Pencil } from 'lucide-react';

import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { getErrorMessage } from '@/utils/errorUtils';

interface NotesFieldProps {
  notes: string | null;
  canEdit: boolean;
  onSave: (notes: string) => Promise<void>;
  variant: 'link' | 'subtle';
  placeholder: string;
  /** Lets a card tuck away what hangs over its corner while the editor is open. */
  onEditingChange?: (isEditing: boolean) => void;
  /** The editor holds a note that differs from the saved one. */
  onDirtyChange?: (isDirty: boolean) => void;
}

export function NotesField({
  notes,
  canEdit,
  onSave,
  variant,
  placeholder,
  onEditingChange,
  onDirtyChange,
}: NotesFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const changeDraft = (next: string | null) => {
    setDraft(next);
    onEditingChange?.(next !== null);
    onDirtyChange?.(next !== null && next.trim() !== (notes ?? ''));
  };
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditing = draft !== null;
  const cancelEditing = useDiscardGuard({
    isDirty: draft !== null && draft.trim() !== (notes ?? ''),
    onClose: () => {
      changeDraft(null);
      setError(null);
    },
    isBusy: isSaving,
    title: 'Discard this note?',
  });
  const isLarge = variant === 'link';

  const handleSave = async () => {
    if (draft === null) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave(draft);
      changeDraft(null);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Unable to save this note.'));
    } finally {
      setIsSaving(false);
    }
  };

  if (!isEditing && !notes && !canEdit) {
    return null;
  }

  return (
    <div
      className='space-y-2'
      onClick={(clickEvent) => clickEvent.stopPropagation()}
    >
      {isEditing ? (
        <>
          <Textarea
            rows={isLarge ? 3 : 2}
            autoFocus
            value={draft}
            variant={isLarge ? 'outline' : 'left-line'}
            className={isLarge ? undefined : 'text-xs!'}
            placeholder={placeholder}
            onChange={(changeEvent) => changeDraft(changeEvent.target.value)}
          />
          <div
            className={join(
              'gap-2',
              isLarge ? 'grid grid-cols-2' : 'flex justify-end',
            )}
          >
            <Button
              type='button'
              size={isLarge ? 'md' : 'sm'}
              variant='secondary'
              disabled={isSaving}
              onClick={cancelEditing}
            >
              Cancel
            </Button>
            <Button
              type='button'
              size={isLarge ? 'md' : 'sm'}
              loading={isSaving}
              disabled={isSaving || draft.trim() === (notes ?? '')}
              onClick={() => void handleSave()}
            >
              Save note
            </Button>
          </div>
          {error && <p className='text-destructive text-sm'>{error}</p>}
        </>
      ) : (
        <>
          {notes && (
            <p className='border-border text-muted-foreground border-l-2 pl-3 text-xs whitespace-pre-line'>
              {notes}
            </p>
          )}
          {canEdit && variant === 'link' && (
            <Button
              type='button'
              variant='tertiary'
              className='border-border h-10 w-full justify-start gap-3 rounded-xl border px-3 text-sm font-normal'
              onClick={() => changeDraft(notes ?? '')}
            >
              <Pencil
                className='text-muted-foreground h-4 w-4'
                aria-hidden='true'
              />
              {notes ? 'Edit note' : 'Add a note'}
            </Button>
          )}
          {canEdit && variant === 'subtle' && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='text-muted-foreground! hover:text-foreground! -ml-2 h-7 gap-1.5 px-2 text-xs'
              onClick={() => changeDraft(notes ?? '')}
            >
              <Pencil className='h-3.5 w-3.5' aria-hidden='true' />
              {notes ? 'Edit note' : 'Add note'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export default NotesField;
