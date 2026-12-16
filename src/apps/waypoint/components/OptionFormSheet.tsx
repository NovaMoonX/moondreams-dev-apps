import { useState, type FormEvent } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { Clock, StickyNote } from 'lucide-react';

import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import type { PlaceRef, PlaceSelectionResult } from '@/lib/places/types';
import DebugDetails from '@/components/DebugDetails';
import { useAppDispatch } from '@/store';
import {
  fromLocalDateAndTimeInputValues,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import { getDayInputValue } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  createEventOption,
  updateEventOption,
  type OptionFields,
} from '@apps/waypoint/store/actions/eventOptionActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

interface OptionFormSheetProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  /** The option being changed; absent when adding one. */
  option?: OptionView | null;
  onClose: () => void;
}

interface Place {
  locationName: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  place: PlaceRef | null;
}

const NO_PLACE: Place = {
  locationName: null,
  address: '',
  latitude: null,
  longitude: null,
  place: null,
};

const getOptionTimes = (
  trip: TripSpace,
  option: OptionView | null | undefined,
) =>
  isRelativeTrip(trip)
    ? { start: option?.startTime ?? '', end: option?.endTime ?? '' }
    : {
        start: toLocalTimeInputValue(option?.startAt),
        end: toLocalTimeInputValue(option?.endAt),
      };

/** Adds an Other option to an event, or changes one: a place or a name, an optional different time, an optional note. */
function OptionFormSheet({
  trip,
  event,
  currentUserId,
  option = null,
  onClose,
}: OptionFormSheetProps) {
  const dispatch = useAppDispatch();
  const initialTimes = getOptionTimes(trip, option);
  const [name, setName] = useState(option?.title ?? '');
  const [place, setPlace] = useState<Place>(
    option
      ? {
          locationName: option.locationName,
          address: option.address ?? '',
          latitude: option.latitude,
          longitude: option.longitude,
          place: option.place,
        }
      : NO_PLACE,
  );
  const [isTimeOn, setIsTimeOn] = useState(initialTimes.start !== '');
  const [start, setStart] = useState(initialTimes.start);
  const [end, setEnd] = useState(initialTimes.end);
  const [hasNote, setHasNote] = useState(Boolean(option?.note));
  const [note, setNote] = useState(option?.note ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ plain: string; raw: string | null } | null>(null);

  const isDirty =
    name !== (option?.title ?? '') ||
    isTimeOn !== (initialTimes.start !== '') ||
    start !== initialTimes.start ||
    end !== initialTimes.end ||
    note !== (option?.note ?? '') ||
    place.address !== (option?.address ?? '');
  const requestClose = useDiscardGuard({ isDirty, isBusy: isSaving, onClose });

  const getTimeFields = ():
    | Pick<
        OptionFields,
        'dayIndex' | 'startTime' | 'endTime' | 'startAt' | 'endAt'
      >
    | string => {
    const none = {
      dayIndex: null,
      startTime: null,
      endTime: null,
      startAt: null,
      endAt: null,
    };
    if (!isTimeOn) return none;
    if (!TIME_PATTERN.test(start))
      return 'Choose a start time, or remove the different time.';
    if (end !== '' && !TIME_PATTERN.test(end))
      return 'Choose a valid end time, or clear it.';
    if (end !== '' && end <= start)
      return 'The end time needs to be after the start time.';
    if (isRelativeTrip(trip)) {
      return {
        ...none,
        dayIndex: option?.dayIndex ?? null,
        startTime: start,
        endTime: end === '' ? null : end,
      };
    }
    const eventStart = getEventTime(trip, event).startMs;
    const date =
      eventStart === null
        ? getDayInputValue(trip.startDate, event.dayIndex ?? 0)
        : toLocalDateInputValue(eventStart);
    const startAt = fromLocalDateAndTimeInputValues(date, start);
    const endAt =
      end === '' ? null : (fromLocalDateAndTimeInputValues(date, end) ?? null);
    return startAt === undefined
      ? 'Choose a start time, or remove the different time.'
      : { ...none, startAt, endAt };
  };

  const handleSubmit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const times = getTimeFields();
    if (typeof times === 'string') {
      setError({ plain: times, raw: null });
      return;
    }
    const trimmed = name.trim();
    const fields: OptionFields = {
      title: trimmed,
      locationName: place.place === null ? place.locationName : trimmed,
      address: place.address || null,
      latitude: place.latitude,
      longitude: place.longitude,
      place: place.place,
      note: hasNote ? note.trim() || null : null,
      ...times,
    };
    setError(null);
    setIsSaving(true);
    try {
      await (option
        ? dispatch(
            updateEventOption({ uid: currentUserId, trip, option, fields }),
          ).unwrap()
        : dispatch(
            createEventOption({
              uid: currentUserId,
              trip,
              eventId: event.id,
              fields,
            }),
          ).unwrap());
      onClose();
    } catch (saveError) {
      setError({
        plain: getErrorMessage(saveError, 'Couldn’t save this option. Please try again.'),
        raw: saveError instanceof Error ? saveError.message : String(saveError),
      });
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isOpen onClose={requestClose} title={option ? 'Change this option' : 'Add an option'}>
      <form
        className='space-y-4'
        onSubmit={(submitEvent) => void handleSubmit(submitEvent)}
      >
        <div className='space-y-1.5'>
          <Label>Place or name</Label>
          <PlaceAutocompleteInput
            placeholder='A place, or just a name'
            value={name}
            onChange={(next) => {
              setName(next);
              setPlace(NO_PLACE);
            }}
            bias={
              event.latitude !== null && event.longitude !== null
                ? { latitude: event.latitude, longitude: event.longitude }
                : undefined
            }
            onSelect={(result: PlaceSelectionResult) => {
              setName(result.name);
              setPlace({
                locationName: result.name,
                address: result.address,
                latitude: result.latitude,
                longitude: result.longitude,
                place: result.place,
              });
            }}
            className='mb-0'
          />
        </div>
        {isTimeOn ? (
          <RemovableField
            label='Different time'
            removeLabel='Remove the different time'
            onRemove={() => {
              setIsTimeOn(false);
              setStart('');
              setEnd('');
            }}
          >
            <div className='grid grid-cols-2 gap-2'>
              <Input
                type='time'
                aria-label='Start time'
                variant='outline'
                value={start}
                onChange={(changeEvent) => setStart(changeEvent.target.value)}
              />
              <Input
                type='time'
                aria-label='End time (optional)'
                variant='outline'
                value={end}
                onChange={(changeEvent) => setEnd(changeEvent.target.value)}
              />
            </div>
          </RemovableField>
        ) : null}
        {hasNote && (
          <div className='space-y-1.5'>
            <Label>Note</Label>
            <Textarea
              rows={2}
              variant='outline'
              value={note}
              onChange={(changeEvent) => setNote(changeEvent.target.value)}
            />
          </div>
        )}
        <AddFieldChips
          heading='Add more details'
          chips={[
            ...(isTimeOn
              ? []
              : [
                  {
                    key: 'time',
                    label: 'Add a time',
                    icon: <Clock className='h-4 w-4' />,
                  },
                ]),
            ...(hasNote
              ? []
              : [
                  {
                    key: 'note',
                    label: 'Add a note',
                    icon: <StickyNote className='h-4 w-4' />,
                  },
                ]),
          ]}
          onAdd={(key) =>
            key === 'time' ? setIsTimeOn(true) : setHasNote(true)
          }
        />
        {error && (
          <div className='space-y-1'>
            <p className='text-destructive text-sm' role='alert'>
              {error.plain}
            </p>
            {error.raw !== null && <DebugDetails message={error.raw} />}
          </div>
        )}
        <ModalFooterActions
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={requestClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='submit'
              loading={isSaving}
              disabled={isSaving || name.trim() === ''}
            >
              {option ? 'Save' : 'Add option'}
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default OptionFormSheet;
