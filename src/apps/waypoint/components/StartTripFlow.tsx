import { useRef, useState } from 'react';

import { Button, Calendar, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronLeft } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import QuestionFlow from '@/components/QuestionFlow';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import CitySelect from '@/components/forms/CitySelect';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { getCityLabel } from '@/lib/cities/cityApi';
import type { City } from '@/lib/cities/types';
import { useAppDispatch } from '@/store';
import {
  fromDateInputValue,
  toLocalDateInputValue,
} from '@/utils/dateInputUtils';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { toWebLink } from '@/utils/urlUtils';
import DebugDetails from '@/components/DebugDetails';
import { addMemberByEmail } from '@apps/waypoint/store/actions/emailInviteActions';
import { createTrip } from '@apps/waypoint/store/actions/tripActions';
import { addMemberByUid } from '@apps/waypoint/store/actions/uidInviteActions';
import type { TripSpace } from '@apps/waypoint/types';
import { useInviteEmails } from '@apps/waypoint/hooks/useInviteEmails';
import { usePeoplePicks } from '@apps/waypoint/hooks/usePeoplePicks';
import InviteEmailsField from './InviteEmailsField';
import { usePickerEntries } from '@apps/waypoint/hooks/usePickerEntries';
import PeoplePicker from './PeoplePicker';

interface DayRange {
  startKey: string;
  endKey: string;
}

interface StartTripFlowProps {
  isOpen: boolean;
  uid: string;
  email: string | null;
  onClose: () => void;
  onStarted: (tripId: string) => void;
}

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const dayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

// The calendar's own selection is cleared: the cells draw the range this flow holds, which is still there when the person comes back to the question.
const RANGE_STYLES = {
  containerClassName: 'h-auto!',
  cellClassName: 'p-0 hover:bg-transparent focus:bg-transparent',
  selectedCellClassName: 'bg-transparent! text-foreground!',
  rangeCellClassName: 'bg-transparent!',
  rangeStartCellClassName: 'bg-transparent! text-foreground!',
  rangeEndCellClassName: 'bg-transparent! text-foreground!',
  todayCellClassName: 'border-0',
};

const toCellDate = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const getCellDayKey = (date: Date) => toLocalDateInputValue(date.getTime());

const formatDay = (dayKey: string) =>
  dayFormatter.format(fromDateInputValue(dayKey) ?? 0);

const getRangeLine = ({ startKey, endKey }: DayRange) => {
  if (startKey === '') return 'Tap the first and last day';
  if (endKey === '')
    return 'Now tap the last day, or this day again for just one';
  const start = fromDateInputValue(startKey) ?? 0;
  const end = fromDateInputValue(endKey) ?? 0;
  const count = getDayCount(start, end);
  const days = `${count} ${count === 1 ? 'day' : 'days'}`;
  return startKey === endKey
    ? `${formatDay(startKey)} · ${days}`
    : `${formatDay(startKey)} to ${formatDay(endKey)} · ${days}`;
};

const getDefaultTitle = (city: City | null) =>
  city ? `${city.name} trip` : 'My trip';

const getInviteLine = (count: number) =>
  `Couldn't send ${count} ${count === 1 ? 'invitation' : 'invitations'}`;

function StartTripFlow({
  isOpen,
  uid,
  email,
  onClose,
  onStarted,
}: StartTripFlowProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [city, setCity] = useState<City | null>(null);
  const [range, setRange] = useState<DayRange>({ startKey: '', endKey: '' });
  const [isTentative, setIsTentative] = useState(false);
  const [titleText, setTitleText] = useState<string | null>(null);
  const invites = useInviteEmails(email);
  const { emails, text: emailText } = invites;
  const { entries: pickerEntries, failure: pickerFailure } = usePickerEntries(uid, null, isOpen);
  const picks = usePeoplePicks(pickerEntries);
  const invitedCount = new Set([...emails, ...picks.emails]).size + picks.uids.length;
  const invitedLine =
    invitedCount === 0
      ? null
      : `${invitedCount} ${invitedCount === 1 ? 'person' : 'people'} · invites go when you create the trip`;
  const [albumText, setAlbumText] = useState('');
  const tentativeRowRef = useRef<HTMLLabelElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; raw: string } | null>(null);

  const defaultTitle = getDefaultTitle(city);
  const title = titleText ?? defaultTitle;
  const hasRange = range.startKey !== '' && range.endKey !== '';
  const albumLink = albumText.trim() === '' ? null : toWebLink(albumText);
  const isAlbumValid = albumText.trim() === '' || albumLink !== null;

  const requestClose = useDiscardGuard({
    isDirty:
      city !== null ||
      range.startKey !== '' ||
      isTentative ||
      titleText !== null ||
      invites.isDirty ||
      picks.isDirty ||
      albumText.trim() !== '',
    isBusy: isSubmitting,
    onClose,
  });

  const sendInvites = async (trip: TripSpace, list: string[], uids: string[]) => {
    const results = await Promise.allSettled([
      ...list.map((address) =>
        dispatch(
          addMemberByEmail({ trip, uid, email: address, role: 'EDITOR' }),
        ).unwrap(),
      ),
      ...uids.map((inviteeUid) =>
        dispatch(addMemberByUid({ trip, uid, inviteeUid })).unwrap(),
      ),
    ]);
    const failedList = list.filter(
      (_, index) => results[index].status === 'rejected',
    );
    const failedUids = uids.filter(
      (_, index) => results[list.length + index].status === 'rejected',
    );
    const failedCount = failedList.length + failedUids.length;
    if (failedCount === 0) return;
    addToast({
      title: getInviteLine(failedCount),
      description: `${trip.title} is started. Members can add them again.`,
      type: 'error',
      action: {
        label: 'Try again',
        onClick: () => void sendInvites(trip, failedList, failedUids),
      },
    });
  };

  const handleStart = async () => {
    const { error: problem, list } = invites.read();
    if (problem !== null) {
      invites.setError(problem);
      questions.reopen('who');
      return;
    }
    const startDate = fromDateInputValue(range.startKey);
    const endDate = fromDateInputValue(range.endKey);
    if (startDate === undefined || endDate === undefined) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const trip = await dispatch(
        createTrip({
          uid,
          title: title.trim(),
          startDate,
          endDate,
          timezone: city?.timezone ?? DEVICE_ZONE,
          city: city && {
            name: city.name,
            region: city.region,
            country: city.country,
            latitude: city.latitude,
            longitude: city.longitude,
          },
          areDatesTentative: isTentative,
          sharedAlbumUrl: albumLink,
        }),
      ).unwrap();
      onStarted(trip.id);
      onClose();
      addToast({ title: `${trip.title} is ready`, type: 'success' });
      const allEmails = [...new Set([...list, ...picks.emails])];
      if (allEmails.length + picks.uids.length > 0) await sendInvites(trip, allEmails, picks.uids);
    } catch (startError) {
      setIsSubmitting(false);
      setError({
        message: getErrorMessage(startError, "We couldn't start this trip."),
        raw: startError instanceof Error ? startError.message : String(startError),
      });
    }
  };

  const steps: QuestionStep[] = [
    {
      id: 'where',
      title: 'Where to?',
      summaryLabel: 'Where',
      summaryValue: city ? getCityLabel(city) : 'Not sure yet',
      isAnswered: true,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <div className='space-y-1.5'>
            <CitySelect value={city} onChange={setCity} />
            <p className='text-muted-foreground text-xs'>
              It sets the time zone and the weather for every day.
            </p>
          </div>
          <SkipQuestionButton
            label='Not sure yet'
            note="Times follow this device's time zone until you set a city in the trip's menu."
            onSkip={() => {
              setCity(null);
              moveOn();
            }}
          />
        </div>
      ),
    },
    {
      id: 'when',
      title: 'When are you thinking?',
      summaryLabel: 'When',
      summaryValue: hasRange ? `${getRangeLine(range)}${isTentative ? ' · might change' : ''}` : '',
      isAnswered: hasRange,
      render: () => (
        <div className='space-y-4'>
          <div className='space-y-3'>
            <Calendar
              mode='range'
              size='auto'
              className='mx-auto w-full max-w-sm'
              initialDate={toCellDate(
                range.startKey || getCellDayKey(new Date()),
              )}
              customStyles={RANGE_STYLES}
              onRangeSelect={({ start, end }) =>
                // The calendar reports a range from inside its own state update, so it is applied just after.
                queueMicrotask(() => {
                  setRange({
                    startKey: start ? getCellDayKey(start) : '',
                    endKey: end ? getCellDayKey(end) : '',
                  });
                  if (end) {
                    requestAnimationFrame(() =>
                      tentativeRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
                    );
                  }
                })
              }
              renderCell={(date, _isSelected, _isDisabled, isToday) => {
                const dayKey = getCellDayKey(date);
                const isEnd =
                  dayKey === range.startKey || dayKey === range.endKey;
                const isInRange =
                  range.endKey !== '' &&
                  dayKey >= range.startKey &&
                  dayKey <= range.endKey;
                return (
                  <span
                    className={join(
                      'flex h-9 w-full items-center justify-center rounded-md',
                      isInRange && !isEnd && 'bg-primary/15',
                      isEnd &&
                        'bg-primary text-primary-foreground font-semibold',
                      isToday && !isEnd && 'font-semibold',
                    )}
                  >
                    {date.getDate()}
                  </span>
                );
              }}
            />
            <p
              className={join(
                'text-sm',
                hasRange ? 'font-medium' : 'text-muted-foreground',
              )}
              aria-live='polite'
            >
              {getRangeLine(range)}
            </p>
          </div>
          <label
            ref={tentativeRowRef}
            className='border-border flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2'
          >
            <span className='min-w-0 flex-1'>
              <span className='block font-medium'>
                These dates might change
              </span>
              <span className='text-muted-foreground block text-xs'>
                The trip says "dates not final" until you set them.
              </span>
            </span>
            <AppToggle
              checked={isTentative}
              onCheckedChange={setIsTentative}
              aria-label='These dates might change'
            />
          </label>
        </div>
      ),
    },
    {
      id: 'name',
      title: 'What should we call it?',
      summaryLabel: 'Name',
      summaryValue: title,
      isAnswered: title.trim() !== '',
      blocker: 'Give it a name, or keep the one suggested.',
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <Input
            variant='outline'
            aria-label='Trip name'
            placeholder={defaultTitle}
            value={title}
            onChange={(event) => setTitleText(event.target.value)}
          />
          <SkipQuestionButton
            label={`Keep "${defaultTitle}"`}
            note='You can rename it any time.'
            onSkip={() => {
              setTitleText(null);
              moveOn();
            }}
          />
        </div>
      ),
    },
    {
      id: 'who',
      title: "Who's coming?",
      summaryLabel: 'Who',
      summaryValue: invitedLine ?? 'Just me for now',
      isAnswered: true,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <InviteEmailsField invites={invites} />
          <PeoplePicker entries={pickerEntries} failure={pickerFailure} picks={picks} />
          <SkipQuestionButton
            label='Just me for now'
            note='Share the invite code or add people any time from Members.'
            onSkip={() => {
              invites.clear();
              picks.clear();
              moveOn();
            }}
          />
        </div>
      ),
    },
    {
      id: 'album',
      title: 'Got a shared album?',
      summaryLabel: 'Album',
      summaryValue: albumLink ?? 'Not yet',
      isAnswered: isAlbumValid,
      blocker: "That doesn't look like a link yet.",
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <div className='space-y-1.5'>
            <Input
              type='url'
              variant='outline'
              aria-label='Shared album link'
              placeholder='Paste a Google Photos or iCloud link'
              value={albumText}
              onChange={(event) => setAlbumText(event.target.value)}
            />
            <p className='text-muted-foreground text-xs'>
              Everyone&apos;s trip photos in one place. You can add it later.
            </p>
          </div>
          <SkipQuestionButton
            label='Not yet'
            note='An Admin can add it any time from the album.'
            onSkip={() => {
              setAlbumText('');
              moveOn();
            }}
          />
        </div>
      ),
    },
  ];

  const questions = useQuestionFlow({ steps });
  const goBack = questions.back;
  useBackStep(isOpen && goBack !== null && !isSubmitting, () => goBack?.());

  const stepTotal = steps.length;
  const stepNumber = questions.hasReviewed
    ? stepTotal
    : steps.findIndex((step) => step.id === questions.open?.id) + 1;
  const isLastStep = questions.hasReviewed || questions.open?.id === 'album';
  const isReady = steps.every((step) => step.isAnswered);

  const handleNext = () => {
    if (
      questions.open?.id === 'who' &&
      emailText.trim() !== '' &&
      !invites.add()
    )
      return;
    questions.advance();
  };

  const primary = isLastStep ? (
    <Button
      type='button'
      loading={isSubmitting}
      disabled={isSubmitting || !isReady}
      onClick={() => void handleStart()}
    >
      {isSubmitting ? 'Starting…' : 'Start the trip'}
    </Button>
  ) : (
    <Button
      type='button'
      disabled={!questions.open?.isAnswered}
      onClick={handleNext}
    >
      Next
    </Button>
  );

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='New trip'>
      <div className='flex flex-col gap-5 max-sm:min-h-[calc(92dvh-7.3rem)] max-sm:[@media(max-height:599px)]:min-h-[calc(92dvh-6.3rem)]'>
        <div className='flex-1 space-y-5'>
          <div
            role='progressbar'
            data-sticky-cover
            aria-label={`Step ${stepNumber} of ${stepTotal}`}
            aria-valuemin={1}
            aria-valuemax={stepTotal}
            aria-valuenow={stepNumber}
            className='bg-popover sticky -top-6 z-10 -mt-6 -mb-2 flex gap-1 pt-6 pb-2'
          >
            {steps.map((step, index) => (
              <span
                key={step.id}
                className={join(
                  'h-0.5 flex-1 rounded-full',
                  index < stepNumber ? 'bg-primary' : 'bg-border',
                )}
              />
            ))}
          </div>
          <QuestionFlow flow={questions} />
          {error && (
            <div className='space-y-1'>
              <p className='text-destructive text-sm' role='alert'>
                {error.message}
              </p>
              <DebugDetails message={error.raw} />
            </div>
          )}
        </div>
        <ModalFooterActions
          note={
            questions.blocker ??
            (questions.open?.id === 'who' ? invitedLine : null)
          }
          cancelAction={
            goBack !== null ? (
              <Button
                type='button'
                variant='secondary'
                className='gap-1'
                disabled={isSubmitting}
                onClick={goBack}
              >
                <ChevronLeft className='size-4' aria-hidden='true' />
                Back
              </Button>
            ) : (
              <Button type='button' variant='secondary' onClick={requestClose}>
                Cancel
              </Button>
            )
          }
          rightActions={primary}
        />
      </div>
    </FormSheet>
  );
}

export default StartTripFlow;
