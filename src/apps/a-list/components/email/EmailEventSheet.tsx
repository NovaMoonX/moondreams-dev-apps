import { useState } from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  CalendarX2,
  Clapperboard,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import CodeChip from '@/components/CodeChip';
import EmailMessageSheet from '@/components/emailForwarding/EmailMessageSheet';
import StatTile from '@/components/StatTile';
import { useAuth } from '@/hooks/useAuth';
import { useAppDispatch, useAppSelector } from '@/store';
import DebugDetails from '@/components/DebugDetails';
import { describeThrown } from '@/lib/speech/speechDiagnostics';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import EmailDebugRow from '@apps/a-list/components/email/EmailDebugRow';
import { useAListOverlay } from '@apps/a-list/hooks/useAListOverlay';
import {
  deleteEmailEvent,
  undoEmailEvent,
  type UndoResult,
} from '@apps/a-list/store/actions/emailActions';
import { removeViewing } from '@apps/a-list/store/actions/viewingActions';
import {
  selectViewingById,
  selectViewingItems,
} from '@apps/a-list/store/selectors';
import type { AListEmailEvent } from '@apps/a-list/types';
import {
  canUndoEmailEvent,
  describeEmailOutcome,
  findLikelyShowing,
  needsALook,
  formatShowtimeLine,
  MOVED_ON_MESSAGE,
  UNDO_SUBTITLES,
} from '@apps/a-list/utils/emailEvents';

interface EmailEventSheetProps {
  event: AListEmailEvent;
  onClose: () => void;
}

const UNDO_TOASTS: Record<UndoResult, (title: string) => string> = {
  restored: (title) => `${title} is back on your calendar.`,
  alreadyBack: (title) => `${title} was already back on your calendar.`,
  removed: (title) => `${title} is off your calendar.`,
  cleared: (title) => `The ticket is off ${title}; the showing stays.`,
  gone: (title) => `${title} was already off your calendar.`,
  movedOn: () => MOVED_ON_MESSAGE,
};

/** One forwarded email, what it did to the calendar, and the ways to open, undo or clear it. */
function EmailEventSheet({ event, onClose }: EmailEventSheetProps) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const { openOverlay } = useAListOverlay();
  const viewing = useAppSelector((state) =>
    event.viewingId === null ? null : selectViewingById(state, event.viewingId),
  );
  const viewings = useAppSelector(selectViewingItems);
  const likely = findLikelyShowing(event, viewings);
  const isOtherTheater = (showing: NonNullable<typeof likely>) =>
    event.theatreName !== null &&
    (showing.theatre?.name ?? null) !== null &&
    showing.theatre?.name.toLowerCase() !== event.theatreName.toLowerCase();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [isMovedOn, setIsMovedOn] = useState(false);

  const title =
    event.movieTitle ?? event.removedViewing?.movie.title ?? 'The showing';
  const ticket = viewing?.ticket ?? null;
  const isTicketOrder =
    event.outcome === 'added' || event.outcome === 'attached';
  const canUndo = canUndoEmailEvent(event) && !isMovedOn;

  const undo = async () => {
    if (!user) return;
    setIsBusy(true);
    setError(null);
    try {
      const result = await dispatch(
        undoEmailEvent({ uid: user.uid, event }),
      ).unwrap();
      if (result === 'movedOn') {
        setIsMovedOn(true);
        setIsBusy(false);
        return;
      }
      addToast({ title: 'Undone', description: UNDO_TOASTS[result](title) });
      onClose();
    } catch (undoError) {
      setFailure(describeThrown(undoError));
      setError(getErrorMessage(undoError, 'Unable to undo that.'));
      setIsBusy(false);
    }
  };

  const takeOffLikely = async (showing: NonNullable<typeof likely>) => {
    if (!user) return;
    const when = formatShowtimeLine(
      showing.showtimeAt,
      showing.theatre?.timeZone ?? null,
    );
    const isConfirmed = await confirm({
      title: `Take ${showing.movie.title} off your calendar?`,
      message: `The showing on ${when} comes off, as the cancellation meant.`,
      confirmText: 'Take it off',
      destructive: true,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      await dispatch(removeViewing({ uid: user.uid, id: showing.id })).unwrap();
      addToast({
        title: 'Showing removed',
        description: `${showing.movie.title} is off your calendar.`,
      });
      setIsBusy(false);
    } catch (removeError) {
      setFailure(describeThrown(removeError));
      setError(getErrorMessage(removeError, 'Unable to remove that showing.'));
      setIsBusy(false);
    }
  };

  const shownZone =
    viewing?.theatre?.timeZone ??
    likely?.theatre?.timeZone ??
    event.removedViewing?.theatre?.timeZone ??
    null;
  const readFacts = [
    { label: 'Movie', value: event.movieTitle },
    {
      label: 'Showtime',
      value:
        event.showtimeAt === null
          ? null
          : formatShowtimeLine(event.showtimeAt, shownZone),
    },
    { label: 'Theater', value: event.theatreName },
  ].filter((fact): fact is { label: string; value: string } =>
    Boolean(fact.value),
  );

  const remove = async () => {
    if (!user) return;
    setIsBusy(true);
    setError(null);
    try {
      await deleteEmailEvent(user.uid, event.id);
      onClose();
    } catch (removeError) {
      setFailure(describeThrown(removeError));
      setError(
        getErrorMessage(removeError, 'Unable to remove this from your list.'),
      );
      setIsBusy(false);
    }
  };

  return (
    <EmailMessageSheet
      from={event.from}
      subject={event.subject}
      receivedAt={event.receivedAt}
      text={event.snippet}
      onClose={onClose}
      outcome={
        <div
          className={join(
            'space-y-3 rounded-2xl p-4 text-sm',
            needsALook(event, viewings)
              ? 'border-warning/50 bg-warning/15 border'
              : 'bg-secondary/60',
          )}
        >
          <div className='flex items-start gap-3'>
            <span
              aria-hidden='true'
              className='bg-background grid size-8 shrink-0 place-items-center rounded-full text-base leading-none shadow-sm'
            >
              🍿
            </span>
            <div className='min-w-0 flex-1 space-y-1 pt-1.5'>
              <p className='font-medium'>{describeEmailOutcome(event)}</p>
              {event.readBy === 'ai' && (
                <p className='text-muted-foreground flex items-center gap-1.5'>
                  <Sparkles className='size-3.5' aria-hidden='true' />
                  Read by AI
                </p>
              )}
            </div>
          </div>
          {(readFacts.length > 0 || event.confirmation !== null) && (
            <dl className='bg-background/70 space-y-1.5 rounded-xl px-3 py-2.5'>
              {readFacts.map((fact) => (
                <div key={fact.label} className='sm:flex sm:gap-3'>
                  <dt className='text-muted-foreground text-xs sm:w-24 sm:shrink-0 sm:text-sm'>
                    {fact.label}
                  </dt>
                  <dd className='min-w-0 flex-1 break-words'>{fact.value}</dd>
                </div>
              ))}
              {event.confirmation !== null && (
                <div className='sm:flex sm:items-center sm:gap-3'>
                  <dt className='text-muted-foreground text-xs sm:w-24 sm:shrink-0 sm:text-sm'>
                    Confirmation
                  </dt>
                  <dd className='min-w-0 flex-1'>
                    <CodeChip code={event.confirmation} />
                  </dd>
                </div>
              )}
            </dl>
          )}
          {ticket && (
            <div className='grid grid-cols-3 gap-2'>
              <StatTile
                isStacked
                label='Ticket'
                value={
                  <span className='max-[360px]:text-base'>
                    {formatCents(ticket.priceCents)}
                  </span>
                }
              />
              <StatTile
                isStacked
                label='Fee waived'
                value={
                  <span className='max-[360px]:text-base'>
                    {formatCents(ticket.feeAvoidedCents)}
                  </span>
                }
              />
              <StatTile
                isStacked
                label='Tax'
                value={
                  <span className='max-[360px]:text-base'>
                    {formatCents(ticket.taxCents)}
                  </span>
                }
              />
            </div>
          )}
          {isTicketOrder &&
            event.ticketCount !== null &&
            event.ticketCount > 1 && (
              <p className='text-muted-foreground'>
                This order had {event.ticketCount} tickets; the showing records
                yours.
              </p>
            )}
        </div>
      }
    >
      {error && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
      {error && failure !== null && (
        <DebugDetails
          message={failure}
          facts={[
            `Email: ${event.id}`,
            `Online: ${navigator.onLine ? 'yes' : 'no'}`,
          ]}
        />
      )}
      {isMovedOn && (
        <p className='text-sm' role='status'>
          {MOVED_ON_MESSAGE}
        </p>
      )}
      <ActionGroup>
        {likely !== null && (
          <ActionRow
            isGrouped
            icon={<CalendarX2 />}
            label={`Take ${likely.movie.title} off your calendar`}
            subtitle={`Is it this one? ${formatShowtimeLine(likely.showtimeAt, likely.theatre?.timeZone ?? null)}${likely.theatre ? ` · ${likely.theatre.name}` : ''}${isOtherTheater(likely) ? ', not the theater in the email' : ''}`}
            isDisabled={isBusy}
            onClick={() => void takeOffLikely(likely)}
          />
        )}
        {viewing !== null && (
          <ActionRow
            isGrouped
            hasChevron
            icon={<Clapperboard />}
            label='Open the showing'
            subtitle='See it on your calendar'
            onClick={() => openOverlay({ kind: 'viewing', id: viewing.id })}
          />
        )}
        {canUndo && (
          <ActionRow
            isGrouped
            icon={<Undo2 />}
            label='Undo'
            subtitle={UNDO_SUBTITLES[event.outcome]}
            isDisabled={isBusy}
            onClick={() => void undo()}
          />
        )}
        <ActionRow
          isGrouped
          isDestructive
          icon={<Trash2 />}
          label='Remove from this list'
          subtitle='Only this email; your calendar stays as it is'
          isDisabled={isBusy}
          onClick={() => void remove()}
        />
      </ActionGroup>
      <EmailDebugRow event={event} />
    </EmailMessageSheet>
  );
}

export default EmailEventSheet;
