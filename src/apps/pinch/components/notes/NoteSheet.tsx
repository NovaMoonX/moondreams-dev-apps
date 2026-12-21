import { useRef } from 'react';

import FormSheet from '@/components/FormSheet';
import { useAppSelector } from '@/store';
import NoteForm from '@apps/pinch/components/notes/NoteForm';
import { NOTE_KIND_LABELS } from '@apps/pinch/constants';
import { selectNotesById } from '@apps/pinch/store/selectors';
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
  const kind = useAppSelector(selectNotesById).get(noteId ?? '')?.kind;
  const closeRef = useRef<(() => void) | null>(null);
  const requestClose = () => (closeRef.current ?? onClose)();

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={kind === undefined ? 'Note' : NOTE_KIND_LABELS[kind]}
    >
      <NoteForm
        key={noteId ?? 'new'}
        uid={uid}
        recipeId={recipeId}
        noteId={noteId}
        initialCookId={initialCookId}
        initialKind={initialKind}
        onKindChange={onKindChange}
        initialStepIndex={initialStepIndex}
        isReadFirst
        onCancel={onClose}
        onDone={onClose}
        closeRef={closeRef}
      />
    </FormSheet>
  );
}

export default NoteSheet;
