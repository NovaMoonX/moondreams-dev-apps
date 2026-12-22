import { useRef, useState } from 'react';

import HabitWhenSheet from '@apps/helm/components/habits/HabitWhenSheet';
import { useAppSelector } from '@/store';
import { selectHabitById } from '@apps/helm/store/selectors/habitSelectors';

/** Changing a habit's days and times where the person stands: `changeWhen` opens the sheet, `onSaved` runs once that change saves and is dropped if they close it. Render `whenSheet` once on the screen, outside anything the change makes disappear. */
export function useChangeWhen() {
  const [habitId, setHabitId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const whenSavedRef = useRef<(() => void) | null>(null);
  const habit = useAppSelector(selectHabitById).get(habitId ?? '') ?? null;

  const changeWhen = (id: string, onSaved?: () => void) => {
    whenSavedRef.current = onSaved ?? null;
    setHabitId(id);
    setIsOpen(true);
  };

  const close = () => {
    whenSavedRef.current = null;
    setIsOpen(false);
  };

  return {
    changeWhen,
    whenSheet: habit && !habit.isUnreadable && (
      <HabitWhenSheet
        isOpen={isOpen}
        onClose={close}
        onSaved={() => whenSavedRef.current?.()}
        habit={habit}
      />
    ),
  };
}
