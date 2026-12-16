import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import AppSelect from '@/components/AppSelect';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useAppDispatch } from '@/store';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { makeOuting } from '@apps/waypoint/store/actions/eventActions';
import type { TripSpace } from '@apps/waypoint/types';

const MAX_DAY_PILLS = 6;
const OTHER_DAY = 'OTHER';
const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

interface OutingStartFlowProps {
  trip: TripSpace;
  dayCount: number;
  defaultDayIndex: number;
  onClose: () => void;
  onMade: (outingId: string) => void;
}

function OutingStartFlow({ trip, dayCount, defaultDayIndex, onClose, onMade }: OutingStartFlowProps) {
  const dispatch = useAppDispatch();
  const [name, setName] = useState('');
  const [dayIndex, setDayIndex] = useState(defaultDayIndex);
  const [isOtherDay, setIsOtherDay] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ plain: string; raw: string } | null>(null);

  const days = Array.from({ length: dayCount }, (_, index) => index);
  const hasOtherDay = days.length > MAX_DAY_PILLS + 1;
  const pillDays = hasOtherDay ? days.slice(0, MAX_DAY_PILLS) : days;
  const dayValue = isOtherDay || !pillDays.includes(dayIndex) ? (hasOtherDay ? OTHER_DAY : null) : String(dayIndex);
  const weekday = (day: number) => WEEKDAY_FORMAT.format(new Date(trip.startDate + day * 86_400_000));
  const trimmed = name.trim();
  const isBackwards = startTime !== '' && endTime !== '' && endTime <= startTime;
  const isHalfSet = (startTime === '') !== (endTime === '');
  const note = isBackwards ? 'It ends before it starts.' : isHalfSet ? 'Set both times, or leave both empty.' : null;

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const outingId = await dispatch(
        makeOuting({
          tripId: trip.id,
          name: trimmed,
          dayIndex,
          startTime: startTime === '' ? null : startTime,
          endTime: endTime === '' ? null : endTime,
          stopIds: [],
        }),
      ).unwrap();
      onMade(outingId);
    } catch (saveError) {
      setError({ plain: getErrorMessage(saveError, "That didn't save. Try again in a moment."), raw: saveError instanceof Error ? saveError.message : String(saveError) });
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title='Make an outing'>
      <form
        className='space-y-5'
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed !== '' && note === null && !isSaving) void save();
        }}
      >
        <div className='space-y-2'>
          <Label htmlFor='outing-start-name'>What’s it called?</Label>
          <Input
            id='outing-start-name'
            variant='outline'
            placeholder='Exploring downtown'
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className='space-y-3'>
          <p className='text-sm font-medium'>When?</p>
          <div className='space-y-2 [&_[aria-pressed]]:min-w-11'>
            <PillGroup
              label='Day'
              wrapsNarrow
              options={[
                ...pillDays.map((day) => ({
                  value: String(day),
                  label: weekday(day),
                  ariaLabel: getDayDateLabel(trip.startDate, day),
                })),
                ...(hasOtherDay ? [{ value: OTHER_DAY, label: 'Another day…' }] : []),
              ]}
              value={dayValue}
              onChange={(value) => {
                if (value === OTHER_DAY) {
                  setIsOtherDay(true);
                  return;
                }
                setIsOtherDay(false);
                setDayIndex(Number(value));
              }}
            />
            {(isOtherDay || dayValue === OTHER_DAY) && (
              <AppSelect
                aria-label='Day'
                options={days.map((day) => ({ value: String(day), text: getDayDateLabel(trip.startDate, day) }))}
                value={String(dayIndex)}
                onChange={(value) => setDayIndex(Number(value))}
              />
            )}
          </div>
          <div className='grid grid-cols-2 gap-3'>
            <div className='min-w-0 space-y-1.5'>
              <Label htmlFor='outing-start-from' className='text-muted-foreground text-xs'>
                From
              </Label>
              <Input
                id='outing-start-from'
                type='time'
                variant='outline'
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </div>
            <div className='min-w-0 space-y-1.5'>
              <Label htmlFor='outing-start-to' className='text-muted-foreground text-xs'>
                To
              </Label>
              <Input
                id='outing-start-to'
                type='time'
                variant='outline'
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
              />
            </div>
          </div>
          <p className='text-muted-foreground text-xs'>Leave the times out if you don’t know them yet.</p>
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
          note={note}
          cancelAction={
            <Button type='button' variant='secondary' disabled={isSaving} onClick={onClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button type='submit' loading={isSaving} disabled={isSaving || trimmed === '' || note !== null}>
              Make outing
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default OutingStartFlow;
