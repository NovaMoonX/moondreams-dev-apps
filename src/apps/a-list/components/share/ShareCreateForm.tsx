import { useMemo, useState } from 'react';
import type { RefObject } from 'react';

import { Button, Calendar } from '@moondreamsdev/dreamer-ui/components';

import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import {
  fromDateInputValue,
  toLocalDateInputValue,
} from '@/utils/dateInputUtils';
import {
  MAX_SHARE_RANGE_DAYS,
  MAX_SHARED_VIEWINGS,
  SHARE_RANGE_OPTIONS,
} from '@apps/a-list/constants';
import type { ShareRangeKind } from '@apps/a-list/types';
import {
  formatShareRange,
  getQuickShareRange,
  getRangeDayCount,
  pickSharedViewings,
  type DayKeyRange,
} from '@apps/a-list/utils/sharing';

const PIN_OPTIONS = [
  { value: 'OPEN', label: 'No, keep it open', emoji: '🔓' },
  { value: 'PIN', label: 'Yes, add a PIN', emoji: '🔒' },
] as const;

interface ShareCreateFormProps {
  /** Resolves true once the link exists; the form stays as typed when it fails. */
  onCreate: (range: DayKeyRange | null, hasPin: boolean) => Promise<boolean>;
  onCancel: () => void;
  onClose: () => void;
  backRef: RefObject<(() => void) | null>;
  closeRef: RefObject<(() => void) | null>;
  isDisabled: boolean;
}

function ShareCreateForm({
  onCreate,
  onCancel,
  onClose,
  backRef,
  closeRef,
  isDisabled,
}: ShareCreateFormProps) {
  const now = useNow();
  const viewings = useAppSelector((state) => state.aList.viewings.items);
  const [kind, setKind] = useState<ShareRangeKind>('LIVE');
  const [hasPin, setHasPin] = useState(false);
  const [custom, setCustom] = useState<DayKeyRange>({
    startKey: '',
    endKey: '',
  });
  const isDirty =
    kind !== 'LIVE' || hasPin || custom.startKey !== '' || custom.endKey !== '';

  const requestCancel = useDiscardGuard({
    isDirty,
    onClose: onCancel,
    isBusy: isDisabled,
    title: 'Discard this link?',
    closeRef: backRef,
  });
  useDiscardGuard({
    isDirty,
    onClose,
    isBusy: isDisabled,
    title: 'Discard this link?',
    closeRef,
  });

  const isLive = kind === 'LIVE';
  const range: DayKeyRange = getQuickShareRange(kind, now) ?? custom;
  const { startKey, endKey } = range;
  const dayCount = getRangeDayCount(range);
  const movieCount = useMemo(
    () =>
      dayCount > 0
        ? pickSharedViewings(viewings, { startKey, endKey }).length
        : 0,
    [viewings, startKey, endKey, dayCount],
  );

  const getSummary = () => {
    if (isLive) {
      return { isReady: true, text: '' };
    }
    if (startKey === '') {
      return {
        isReady: false,
        text: 'Tap the first and last day on the calendar.',
      };
    }
    if (endKey === '') {
      return {
        isReady: false,
        text: 'Now tap the last day, or tap this day again for just one.',
      };
    }
    if (dayCount > MAX_SHARE_RANGE_DAYS) {
      return {
        isReady: false,
        text: 'Shorten the dates: a link can cover up to a year.',
      };
    }
    if (movieCount === 0) {
      return {
        isReady: false,
        text: '🍿 Nothing is planned in these dates yet. Add a movie to the calendar, then come back.',
      };
    }

    if (movieCount > MAX_SHARED_VIEWINGS) {
      return {
        isReady: false,
        text: `That's ${movieCount} movies, more than one link can hold. Try a shorter range.`,
      };
    }

    const start = fromDateInputValue(startKey) ?? 0;
    const end = fromDateInputValue(endKey) ?? 0;
    return {
      isReady: true,
      text: `🎬 ${movieCount === 1 ? '1 movie' : `${movieCount} movies`} from ${formatShareRange(start, end)}`,
    };
  };
  const { isReady, text } = getSummary();

  return (
    <div className='space-y-6'>
      <div className='space-y-3'>
        <p className='font-medium'>🗓️ What do you want to share?</p>
        <PillGroup
          label='Dates to share'
          options={SHARE_RANGE_OPTIONS}
          value={kind}
          onChange={setKind}
        />
        {(kind === 'THIS_WEEK' || kind === 'NEXT_WEEK') && (
          <p className='text-muted-foreground text-sm'>
            Weeks run{' '}
            <strong className='text-foreground'>Friday to Thursday</strong>,
            like AMC&apos;s.
          </p>
        )}
        {isLive && (
          <p className='text-muted-foreground text-sm'>
            Your whole calendar, past and upcoming. Anyone with the link sees
            changes as you make them.
          </p>
        )}
        {kind === 'CUSTOM' && (
          <Calendar
            mode='range'
            size='auto'
            className='mx-auto max-w-sm'
            initialDate={new Date(now)}
            onRangeSelect={({ start, end }) =>
              setCustom({
                startKey: toLocalDateInputValue(start?.getTime()),
                endKey: toLocalDateInputValue(end?.getTime()),
              })
            }
          />
        )}
        {text !== '' && (
          <p
            className={
              isReady ? 'text-sm font-medium' : 'text-muted-foreground text-sm'
            }
            aria-live='polite'
          >
            {text}
          </p>
        )}
      </div>

      <div className='space-y-3'>
        <p className='font-medium'>🔐 Lock it with a PIN?</p>
        <PillGroup
          label='PIN'
          options={PIN_OPTIONS}
          value={hasPin ? 'PIN' : 'OPEN'}
          onChange={(value) => setHasPin(value === 'PIN')}
        />
        <p className='text-muted-foreground text-sm'>
          {hasPin
            ? "We'll make a 4-character PIN for you to send along with the link. You can turn it on or off later."
            : 'Anyone you send the link to can open it.'}
        </p>
      </div>

      <p className='bg-muted/50 text-muted-foreground rounded-2xl p-3 text-sm'>
        <strong className='text-foreground'>
          {isLive ? 'A live view.' : 'A snapshot, not a live view.'}
        </strong>{' '}
        Friends see each movie&apos;s poster, title, time, rating (like PG-13),
        theater, whether you&apos;ve seen it, and its format once a ticket is
        recorded. Never your name, what you paid, or your star ratings. Titles
        and theater names show as you typed them.{' '}
        {isLive
          ? 'Delete the link to stop sharing.'
          : "Changes you make later won't show up."}
      </p>

      <ModalFooterActions
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            rounded='full'
            disabled={isDisabled}
            onClick={requestCancel}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            rounded='full'
            disabled={!isReady || isDisabled}
            onClick={() => void onCreate(isLive ? null : range, hasPin)}
          >
            Create link
          </Button>
        }
      />
    </div>
  );
}

export default ShareCreateForm;
