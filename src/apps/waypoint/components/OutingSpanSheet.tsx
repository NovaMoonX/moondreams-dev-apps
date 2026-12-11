import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { getErrorMessage } from '@/utils/errorUtils';

interface OutingSpanSheetProps {
  startTime: string | null;
  endTime: string | null;
  onSubmit: (startTime: string | null, endTime: string | null) => Promise<void>;
  onClose: () => void;
}

function OutingSpanSheet({ startTime, endTime, onSubmit, onClose }: OutingSpanSheetProps) {
  const [from, setFrom] = useState(startTime ?? '');
  const [to, setTo] = useState(endTime ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ plain: string; raw: string } | null>(null);
  const isBackwards = from !== '' && to !== '' && to <= from;
  const isHalfSet = (from === '') !== (to === '');
  const note = isBackwards ? 'It ends before it starts.' : isHalfSet ? 'Set both times, or leave both empty.' : null;
  const isChanged = from !== (startTime ?? '') || to !== (endTime ?? '');

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onSubmit(from === '' ? null : from, to === '' ? null : to);
    } catch (saveError) {
      setError({ plain: getErrorMessage(saveError, "That didn't save. Try again in a moment."), raw: saveError instanceof Error ? saveError.message : String(saveError) });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title='Change time'>
      <form
        className='space-y-5'
        onSubmit={(event) => {
          event.preventDefault();
          if (isChanged && note === null && !isSaving) void save();
        }}
      >
        <div className='grid grid-cols-2 gap-3'>
          <div className='min-w-0 space-y-1.5'>
            <Label htmlFor='outing-span-from' className='text-muted-foreground text-xs'>
              From
            </Label>
            <Input
              id='outing-span-from'
              type='time'
              variant='outline'
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className='min-w-0 space-y-1.5'>
            <Label htmlFor='outing-span-to' className='text-muted-foreground text-xs'>
              To
            </Label>
            <Input
              id='outing-span-to'
              type='time'
              variant='outline'
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </div>
        {error !== null && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm' role='alert'>
              {error.plain}
            </p>
            <DebugDetails message={error.raw} />
          </div>
        )}
        <ModalFooterActions
          note={note}
          cancelAction={
            <Button type='button' variant='secondary' disabled={isSaving} onClick={onClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button type='submit' loading={isSaving} disabled={isSaving || !isChanged || note !== null}>
              Save
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default OutingSpanSheet;
