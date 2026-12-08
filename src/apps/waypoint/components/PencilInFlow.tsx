import { useState } from 'react';
import { useStore } from 'react-redux';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronLeft } from 'lucide-react';

import AppSelect from '@/components/AppSelect';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import { useBackStep } from '@/hooks/useBackHistory';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, type RootState } from '@/store';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import { TIME_BLOCK_LABELS, TIME_BLOCKS } from '@apps/waypoint/constants';
import { createEvent, deleteEvent } from '@apps/waypoint/store/actions/eventActions';
import type { EventType, MealType, TimeBlock, TripSpace } from '@apps/waypoint/types';
import { buildPlaceholderEvent, formatPencilledIn, isStillPencilledIn } from '@apps/waypoint/utils/placeholders';

type KindKey = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'DRINKS' | 'SOMETHING' | 'GROCERIES';

interface Kind {
  label: string;
  emoji: string;
  eventType: EventType;
  mealType: MealType | null;
}

const KINDS: Record<KindKey, Kind> = {
  BREAKFAST: { label: 'Breakfast', emoji: '🥐', eventType: 'DINING', mealType: 'BREAKFAST' },
  LUNCH: { label: 'Lunch', emoji: '🥪', eventType: 'DINING', mealType: 'LUNCH' },
  DINNER: { label: 'Dinner', emoji: '🍝', eventType: 'DINING', mealType: 'DINNER' },
  DRINKS: { label: 'Drinks', emoji: '🍹', eventType: 'DINING', mealType: 'SNACK' },
  SOMETHING: { label: 'Something to do', emoji: '✨', eventType: 'ACTIVITY', mealType: null },
  GROCERIES: { label: 'Groceries', emoji: '🛒', eventType: 'ERRAND', mealType: null },
};
const KIND_KEYS = Object.keys(KINDS) as KindKey[];
const MEAL_KEYS: KindKey[] = ['BREAKFAST', 'LUNCH', 'DINNER'];
const MAX_DAY_PILLS = 6;
const OTHER_DAY = 'OTHER';

interface PencilInFlowProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripSpace;
  currentUserId: string;
  dayCount: number;
  firstDayIndex: number;
  defaultDayIndex: number;
  canAddForEveryone: boolean;
}

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

const getWeekday = (trip: TripSpace, dayIndex: number) =>
  WEEKDAY_FORMAT.format(
    new Date(trip.startDate + dayIndex * 86_400_000),
  );

/** Holds a day and a time for something not chosen yet: what kind, then when; the last tap adds it. */
function PencilInFlow({
  isOpen,
  onClose,
  trip,
  currentUserId,
  dayCount,
  firstDayIndex,
  defaultDayIndex,
  canAddForEveryone,
}: PencilInFlowProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const [kind, setKind] = useState<KindKey | null>(null);
  const [titleText, setTitleText] = useState('');
  const [dayIndex, setDayIndex] = useState(defaultDayIndex);
  const [isOtherDay, setIsOtherDay] = useState(false);
  const [isTimeOpen, setIsTimeOpen] = useState(false);
  const [time, setTime] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const chosen = kind === null ? null : KINDS[kind];
  const title = titleText.trim() || chosen?.label || '';
  const isMeal = kind !== null && MEAL_KEYS.includes(kind);
  const days = Array.from({ length: Math.max(dayCount - firstDayIndex, 0) }, (_, index) => firstDayIndex + index);
  const hasOtherDay = days.length > MAX_DAY_PILLS + 1;
  const pillDays = hasOtherDay ? days.slice(0, MAX_DAY_PILLS) : days;
  const dayValue = isOtherDay || !pillDays.includes(dayIndex) ? (hasOtherDay ? OTHER_DAY : null) : String(dayIndex);

  const add = async (day: number, partOfDay: TimeBlock | null, startTime: string | null) => {
    if (isSaving || title === '') return;
    setIsSaving(true);
    try {
      const event = await dispatch(
        createEvent({
          uid: currentUserId,
          trip,
          event: buildPlaceholderEvent(
            {
              title,
              eventType: chosen?.eventType ?? 'ACTIVITY',
              mealType: chosen?.mealType ?? null,
              dayIndex: day,
              startTime,
              partOfDay,
              area: null,
              isJustMe: !canAddForEveryone,
            },
            currentUserId,
          ),
        }),
      ).unwrap();
      onClose();
      addToast({
        title: formatPencilledIn(trip, event),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            if (!isStillPencilledIn(store.getState(), trip.id, event.id)) {
              addToast({ title: 'Already decided, so it stays', description: 'Someone picked the place in the meantime.' });
              return;
            }
            void dispatch(deleteEvent({ uid: currentUserId, trip, eventId: event.id }))
              .unwrap()
              .catch((error: unknown) =>
                addToast({
                  title: 'Unable to undo that',
                  description: getErrorMessage(error, 'Someone may have changed it already.'),
                  type: 'error',
                }),
              );
          },
        },
      });
    } catch (error) {
      setIsSaving(false);
      addToast({ title: 'Unable to pencil that in', description: getErrorMessage(error, 'Please try again.'), type: 'error' });
    }
  };

  const steps: QuestionStep[] = [
    {
      id: 'what',
      title: 'What are you holding time for?',
      summaryLabel: 'What',
      summaryValue: title,
      isAnswered: title !== '',
      blocker: 'Pick one, or say what it is.',
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <p className='text-muted-foreground -mt-2 text-sm'>A time now, the place later.</p>
          <PillGroup
            label='Kinds'
            wrapsNarrow
            options={KIND_KEYS.map((key) => ({ value: key, label: KINDS[key].label, emoji: KINDS[key].emoji }))}
            value={kind}
            onChange={(key) => {
              setKind(key);
              setTitleText('');
              moveOn();
            }}
          />
          <Input
            variant='outline'
            aria-label='Or say what it is'
            placeholder='Or say what it is'
            value={titleText}
            onChange={(event) => setTitleText(event.target.value)}
          />
        </div>
      ),
    },
    {
      id: 'when',
      title: 'When?',
      summaryLabel: 'When',
      summaryValue: getDayDateLabel(trip.startDate, dayIndex),
      isAnswered: false,
      render: () => (
        <div className='space-y-4'>
          <PillGroup
            label='Day'
            wrapsNarrow
            options={[
              ...pillDays.map((day) => ({
                value: String(day),
                label: getWeekday(trip, day),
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
              if (isMeal && !isTimeOpen) void add(Number(value), null, null);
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
          {!isMeal && !isTimeOpen && (
            <PillGroup
              label='Part of day'
              options={TIME_BLOCKS.map((block) => ({ value: block, label: TIME_BLOCK_LABELS[block] }))}
              value={null}
              onChange={(block) => void add(dayIndex, block, null)}
            />
          )}
          {isTimeOpen ? (
            <Input
              type='time'
              variant='outline'
              aria-label='Time'
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          ) : (
            <Button type='button' variant='tertiary' size='sm' onClick={() => setIsTimeOpen(true)}>
              Pick a time
            </Button>
          )}
          {isMeal && !isTimeOpen && (
            <p className='text-muted-foreground text-xs'>
              Tap the day to hold {title.toLowerCase()} at its usual time.
            </p>
          )}
        </div>
      ),
    },
  ];

  const questions = useQuestionFlow({ steps });
  const goBack = questions.back;
  useBackStep(isOpen && goBack !== null && !isSaving, () => goBack?.());

  const isWhen = questions.open?.id === 'when';
  const isDayOnly = isOtherDay || dayValue === OTHER_DAY;
  const canAddNow = isWhen && (isTimeOpen ? time !== '' : isMeal && isDayOnly);

  const primary = isWhen ? (
    canAddNow && (
      <Button
        type='button'
        loading={isSaving}
        disabled={isSaving}
        onClick={() => void add(dayIndex, null, isTimeOpen ? time : null)}
      >
        {isTimeOpen && time !== '' ? `Hold ${formatClockTime(time)}` : 'Pencil it in'}
      </Button>
    )
  ) : (
    <Button type='button' disabled={!questions.open?.isAnswered} onClick={questions.advance}>
      Next
    </Button>
  );

  return (
    <FormSheet isOpen={isOpen} onClose={onClose} title='Pencil something in'>
      <div className='flex flex-col gap-5'>
        <QuestionFlow flow={questions} />
        <ModalFooterActions
          note={questions.blocker}
          cancelAction={
            goBack !== null ? (
              <Button type='button' variant='secondary' className='gap-1' disabled={isSaving} onClick={goBack}>
                <ChevronLeft className='size-4' aria-hidden='true' />
                Back
              </Button>
            ) : (
              <Button type='button' variant='secondary' onClick={onClose}>
                Cancel
              </Button>
            )
          }
          rightActions={primary || undefined}
        />
      </div>
    </FormSheet>
  );
}

export default PencilInFlow;
