import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { Button, Textarea } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Pencil } from 'lucide-react';

import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { getErrorMessage } from '@/utils/errorUtils';

/** Leaves the note, asking first when it holds typed text, and then runs the given step. */
export type NoteLeave = (then: () => void) => void;

interface NotesFieldProps {
  notes: string | null;
  canEdit: boolean;
  onSave: (notes: string) => Promise<void>;
  variant: 'link' | 'subtle';
  placeholder: string;
  /** Lets a card tuck away what hangs over its corner while the editor is open. */
  onEditingChange?: (isEditing: boolean) => void;
  /** Filled with this note's way out while it is shown, so a host's buttons that leave ask first. */
  leaveRef?: RefObject<NoteLeave | null>;
}

export function NotesField({
  notes,
  canEdit,
  onSave,
  variant,
  placeholder,
  onEditingChange,
  leaveRef,
}: NotesFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const changeDraft = (next: string | null) => {
    setDraft(next);
    onEditingChange?.(next !== null);
  };
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditing = draft !== null;
  const afterLeaveRef = useRef<() => void>(() => {});
  const requestLeave = useDiscardGuard({
    isDirty: draft !== null && draft.trim() !== (notes ?? ''),
    onClose: () => {
      changeDraft(null);
      setError(null);
      afterLeaveRef.current();
    },
    isBusy: isSaving,
    title: 'Discard this note?',
  });
  const leaveThen: NoteLeave = (then) => {
    afterLeaveRef.current = then;
    requestLeave();
  };
  const cancelEditing = () => leaveThen(() => {});

  useLayoutEffect(() => {
    if (!leaveRef) return;
    leaveRef.current = leaveThen;
    return () => {
      leaveRef.current = null;
    };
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
