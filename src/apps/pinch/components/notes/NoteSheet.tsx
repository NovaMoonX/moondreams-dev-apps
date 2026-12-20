import { useRef } from 'react';

import FormSheet from '@/components/FormSheet';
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
  const closeRef = useRef<(() => void) | null>(null);
  const requestClose = () => (closeRef.current ?? onClose)();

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
        onCancel={onClose}
        onDone={onClose}
        closeRef={closeRef}
      />
    </FormSheet>
  );
}

export default NoteSheet;
