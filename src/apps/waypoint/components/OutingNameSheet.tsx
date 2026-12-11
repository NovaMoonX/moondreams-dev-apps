import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { getErrorMessage } from '@/utils/errorUtils';

interface OutingNameSheetProps {
  title: string;
  submitLabel: string;
  initialName?: string;
  question?: string;
  placeholder?: string;
  hasTime?: boolean;
  onSubmit: (name: string, startTime: string | null) => Promise<void>;
  onClose: () => void;
}

function OutingNameSheet({
  title,
  submitLabel,
  initialName = '',
  question = 'What’s it called?',
  placeholder = 'Exploring downtown',
  hasTime = false,
  onSubmit,
  onClose,
}: OutingNameSheetProps) {
  const [name, setName] = useState(initialName);
  const [time, setTime] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ plain: string; raw: string } | null>(null);
  const trimmed = name.trim();
  const canSave = trimmed !== '' && trimmed !== initialName.trim();

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onSubmit(trimmed, time === '' ? null : time);
    } catch (saveError) {
      setError({ plain: getErrorMessage(saveError, "That didn't save. Try again in a moment."), raw: saveError instanceof Error ? saveError.message : String(saveError) });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title={title}>
      <form
        className='space-y-5'
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave && !isSaving) void save();
        }}
      >
        <div className='space-y-2'>
          <Label htmlFor='outing-name'>{question}</Label>
          <Input
            id='outing-name'
            variant='outline'
            placeholder={placeholder}
            autoFocus
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
          {hasTime && (
            <div className='space-y-1.5 pt-2'>
              <Label htmlFor='outing-stop-time' className='text-muted-foreground text-xs'>
                Time (if you know it)
              </Label>
              <Input
                id='outing-stop-time'
                type='time'
                variant='outline'
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </div>
          )}
          {error !== null && (
            <div className='space-y-1'>
              <p className='text-destructive text-sm' role='alert'>
                {error.plain}
              </p>
              <DebugDetails message={error.raw} />
            </div>
          )}
        </div>
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' disabled={isSaving} onClick={onClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button type='submit' loading={isSaving} disabled={isSaving || !canSave}>
              {submitLabel}
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default OutingNameSheet;
