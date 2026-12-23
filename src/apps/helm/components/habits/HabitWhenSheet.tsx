import { useRef, useState } from 'react';
import type { RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import FormSheet from '@/components/FormSheet';
import SayWhenField from '@/components/SayWhenField';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppSelector } from '@/store';
import {
  OftenFields,
  TimesFields,
} from '@apps/helm/components/habits/HabitWhenFields';
import { HELM_COPY } from '@apps/helm/constants';
import { getHelmEncryption } from '@apps/helm/queries/helmKeyQueries';
import { updateHabitWhen } from '@apps/helm/store/actions/habitActions';
import type { OpenHabit } from '@apps/helm/types';
import { readHabitWords } from '@apps/helm/utils/sayWhen';
import {
  fromWhenDraft,
  readWhenBlocker,
  toWhenDraft,
  type WhenDraft,
} from '@apps/helm/utils/habitDraft';

interface HabitWhenSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called once new times are saved, before the sheet closes; not when Save changed nothing. */
  onSaved?: () => void;
  habit: OpenHabit;
}

interface HabitWhenFormProps extends Omit<HabitWhenSheetProps, 'isOpen'> {
  closeRef: RefObject<(() => void) | null>;
}

function HabitWhenForm({
  habit,
  onClose,
  onSaved,
  closeRef,
}: HabitWhenFormProps) {
  const [isDirty, setIsDirty] = useState(false);
  const requestClose = useDiscardGuard({ isDirty, onClose, closeRef });
  const { user } = useAuth();
  const { addToast } = useToast();
  const profile = useAppSelector((state) => state.helm.profile);
  const [startDraft] = useState<WhenDraft>(() => toWhenDraft(habit));
  const [draft, setDraft] = useState(startDraft);
  const [isSaving, setIsSaving] = useState(false);
  const blocker = readWhenBlocker(draft);

  const dayWindow = {
    dayStartTime: profile?.dayStartTime ?? '08:00',
    dayEndTime: profile?.dayEndTime ?? '22:00',
  };
  const sayWhen = (text: string) => {
    const read = readHabitWords(text, draft, {
      now: Date.now(),
      zone: profile?.timeZone ?? 'UTC',
      profile: dayWindow,
    });
    if (!read) return null;
    setDraft(read.draft);
    setIsDirty(true);
    return { words: read.words, key: JSON.stringify(read.draft) };
  };

  const change = (next: WhenDraft) => {
    setDraft(next);
    setIsDirty(true);
  };

  const save = async () => {
    if (!user || isSaving || blocker !== null) return;
    setIsSaving(true);
    try {
      const result = await updateHabitWhen(
        user.uid,
        await getHelmEncryption(user.uid),
        habit.id,
        fromWhenDraft(draft, habit, Date.now()),
      );
      if (result === 'saved') {
        if (JSON.stringify(draft) !== JSON.stringify(startDraft)) onSaved?.();
        onClose();
        return;
      }
      addToast({
        title:
          result === 'offline'
            ? HELM_COPY.habitEditNeedsConnection
            : result === 'missing'
              ? HELM_COPY.habitGone
              : HELM_COPY.habitUnreadable,
        type: 'info',
      });
    } catch (error) {
      console.error('Helm habit times were not saved', error);
      addToast({ title: HELM_COPY.habitEditFailed, type: 'error' });
    }
    setIsSaving(false);
  };

  return (
    <div className='space-y-5'>
      <p className='text-muted-foreground text-[15px] text-pretty'>
        {HELM_COPY.habitWhenHint}
      </p>
      <SayWhenField
        label={HELM_COPY.sayWhenLabel}
        placeholder={HELM_COPY.sayWhenHabitPlaceholder}
        unreadLine={HELM_COPY.sayWhenHabitUnread}
        className='helm-field'
        onRead={sayWhen}
        currentKey={JSON.stringify(draft)}
      />
      <OftenFields draft={draft} onChange={change} showsLabels />
      <TimesFields
        draft={draft}
        profile={dayWindow}
        onChange={change}
        showsLabels
      />
      <ModalFooterActions
        note={blocker}
        cancelAction={
          <Button
            type='button'
            variant='tertiary'
            onClick={requestClose}
            disabled={isSaving}
          >
            {HELM_COPY.editCancel}
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={blocker !== null}
            onClick={() => void save()}
          >
            {HELM_COPY.habitWhenSave}
          </Button>
        }
      />
    </div>
  );
}

/** Change which days a habit asks for something and when in the day, on the person's own clock. */
function HabitWhenSheet({
  isOpen,
  onClose,
  onSaved,
  habit,
}: HabitWhenSheetProps) {
  const closeRef = useRef<(() => void) | null>(null);
  const requestClose = () => (closeRef.current ?? onClose)();

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={HELM_COPY.habitWhenTitle}
    >
      {isOpen && (
        <HabitWhenForm
          habit={habit}
          onClose={onClose}
          onSaved={onSaved}
          closeRef={closeRef}
        />
      )}
    </FormSheet>
  );
}

export default HabitWhenSheet;
