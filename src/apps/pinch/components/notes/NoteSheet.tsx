import { useState } from 'react';

import FormSheet from '@/components/FormSheet';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import NoteForm from '@apps/pinch/components/notes/NoteForm';
import type { WrittenNoteKind } from '@apps/pinch/components/notes/NoteKindPills';

interface NoteSheetProps {
  uid: string;
  recipeId: string;
  noteId: string | null;
  initialCookId: string | null;
  initialKind?: WrittenNoteKind | null;
  onKindChange?: (kind: WrittenNoteKind) => void;
  initialStepIndex?: number | null;
  onClose: () => void;
}

function NoteSheet({
  uid,
  recipeId,
  noteId,
  initialCookId,
  initialKind = null,
  onKindChange,
  initialStepIndex = null,
  onClose,
}: NoteSheetProps) {
  const [isDirty, setIsDirty] = useState(false);
  const requestClose = useDiscardGuard({ isDirty, onClose });

  return (
    <FormSheet isOpen onClose={requestClose} title='Note'>
      <NoteForm
        key={noteId ?? 'new'}
        uid={uid}
        recipeId={recipeId}
        noteId={noteId}
        initialCookId={initialCookId}
        initialKind={initialKind}
        onKindChange={onKindChange}
        initialStepIndex={initialStepIndex}
        onCancel={requestClose}
        onDone={onClose}
        onDirtyChange={setIsDirty}
      />
    </FormSheet>
  );
}

export default NoteSheet;
