import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Pencil, Plus, ThumbsUp } from 'lucide-react';
import { useStore } from 'react-redux';

import ActionRow from '@/components/ActionRow';
import ActionTiles, { type ActionTile } from '@/components/ActionTiles';
import DeleteIconButton from '@/components/DeleteIconButton';
import DetailSheet from '@/components/DetailSheet';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatTimeAgo } from '@/utils/formatUtils';
import LocationLink from '@apps/waypoint/components/LocationLink';
import OptionFormSheet from '@apps/waypoint/components/OptionFormSheet';
import {
  deleteEventOption,
  swapInOption,
  voteOnOption,
} from '@apps/waypoint/store/actions/eventOptionActions';
import { selectEventOptionViews } from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import { getOptionTimeLabel } from '@apps/waypoint/utils/optionTime';
import {
  canDeleteOption,
  canSwapOption,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';
import {
  getKeepVoterUids,
  getMyVote,
  type OptionView,
} from '@apps/waypoint/utils/suggestionToOption';
import { formatEventTimeRange } from '@apps/waypoint/utils/tripTime';

type VoteTarget = 'keep' | OptionView;

const plural = (count: number) => `${count} ${count === 1 ? 'vote' : 'votes'}`;

function RowText({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <span className='min-w-0 flex-1'>
      <span className='line-clamp-2 text-sm font-medium'>{title}</span>
      {subtitle && (
        <span className='text-muted-foreground line-clamp-2 text-xs break-words'>
          {subtitle}
        </span>
      )}
    </span>
  );
}

interface VoteButtonProps {
  label: string;
  count: number;
  isMine: boolean;
  onVote: () => void;
}

function VoteButton({ label, count, isMine, onVote }: VoteButtonProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      size='stripped'
      aria-pressed={isMine}
      aria-label={`${label}, ${plural(count)}`}
      className="relative flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 px-2 text-sm before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      onClick={onVote}
    >
      <ThumbsUp
        className={join('h-4 w-4', isMine && 'text-primary fill-current')}
        aria-hidden='true'
      />
      <span className='min-w-3 text-left tabular-nums'>{count}</span>
    </Button>
  );
}

interface OptionSheetProps {
  trip: TripSpace;
  event: TimelineEvent;
  view: OptionView;
  currentUserId: string;
  myVote: string | null;
  getName: (uid: string) => string;
  onClose: () => void;
  onVote: (target: VoteTarget) => Promise<void>;
  onChange: (view: OptionView) => void;
}

function OptionSheet({
  trip,
  event,
  view,
  currentUserId,
  myVote,
  getName,
  onClose,
  onVote,
  onChange,
}: OptionSheetProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const now = useNow();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMine = myVote === view.id;
  const canSwap = canSwapOption(trip, currentUserId);
  const canDelete = canDeleteOption(trip, currentUserId, view);
  const voters = Object.keys(view.votes);
  const locationLabel = [view.locationName, view.address]
    .filter(Boolean)
    .join(' · ');
  const run = async (action: () => Promise<void>) => {
    setError(null);
    setIsBusy(true);
    try {
      await action();
    } catch (actionError) {
      setError(
        getErrorMessage(actionError, 'Something went wrong. Please try again.'),
      );
    } finally {
      setIsBusy(false);
    }
  };

  const undoSwap = (swappedOutId: string) => {
    const state = store.getState();
    const option = selectEventOptionViews(event.id)(state).find(
      (candidate) => candidate.id === swappedOutId,
    );
    const latest =
      state.waypoint.events.items.find(
        (candidate) => candidate.id === event.id,
      ) ?? event;
    if (!option) return;
    dispatch(
      swapInOption({
        uid: currentUserId,
        trip,
        event: latest,
        option,
        restored: {
          createdBy: view.createdBy,
          note: view.note,
          ideaId: view.ideaId,
        },
      }),
    )
      .unwrap()
      .catch((undoError) =>
        addToast({
          title: 'Couldn’t undo that',
          description: getErrorMessage(undoError, 'Please try again.'),
          type: 'error',
        }),
      );
  };

  const handleSwap = () =>
    run(async () => {
      const { swappedOutId } = await dispatch(
        swapInOption({ uid: currentUserId, trip, event, option: view }),
      ).unwrap();
      onClose();
      addToast({
        title: `Swapped in ${view.title}`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action:
          swappedOutId === null
            ? undefined
            : { label: 'Undo', onClick: () => undoSwap(swappedOutId) },
      });
    });

  const handleDelete = async () => {
    const isConfirmed = await confirm({
      title: `Delete ${view.title}?`,
      message: 'It comes off the list of other options.',
      destructive: true,
    });
    if (!isConfirmed) return;
    await run(async () => {
      await dispatch(
        deleteEventOption({ uid: currentUserId, trip, option: view }),
      ).unwrap();
      onClose();
    });
  };

  const tiles: ActionTile[] = [
    {
      key: 'vote',
      icon: <ThumbsUp className={join(isMine && 'fill-current')} />,
      label: isMine ? 'Take back my vote' : 'Vote for this',
      onClick: () => {
        setError(null);
        void onVote(view).catch((voteError) =>
          setError(getErrorMessage(voteError, 'Couldn’t save your vote.')),
        );
      },
    },
    ...(view.createdBy === currentUserId
      ? [
          {
            key: 'change',
            icon: <Pencil />,
            label: 'Change this option',
            onClick: () => onChange(view),
          },
        ]
      : []),
  ];
  const swapLine =
    event.isPlaceholder === true
      ? 'Decides this spot'
      : `${view.title} becomes the plan; ${event.title} moves to the options`;

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={view.title}
      footer={
        canSwap || canDelete ? (
          <div className='space-y-2'>
            {canSwap && (
              <p className='text-muted-foreground text-center text-xs'>
                {swapLine}
              </p>
            )}
            <div className='flex items-center gap-2'>
              {canDelete && (
                <DeleteIconButton
                  label={`Delete ${view.title}`}
                  disabled={isBusy}
                  onClick={() => void handleDelete()}
                />
              )}
              {canSwap && (
                <Button
                  type='button'
                  size='lg'
                  className='flex-1'
                  loading={isBusy}
                  onClick={() => void handleSwap()}
                >
                  Swap in
                </Button>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      <div className='space-y-4'>
        <div className='space-y-1.5 text-sm'>
          {locationLabel && (
            <LocationLink
              {...getEventNavigationLocation(view)}
              label={locationLabel}
            />
          )}
          <p>
            {getOptionTimeLabel(trip, event, view) ?? 'Keeps the event’s time'}
          </p>
          {view.note && (
            <p className='text-muted-foreground italic'>{view.note}</p>
          )}
        </div>
        <div className='space-y-0.5 text-sm'>
          <p className='font-medium'>
            {voters.length === 0 ? 'No votes yet' : plural(voters.length)}
          </p>
          {voters.length > 0 && (
            <p className='text-muted-foreground'>
              {voters.map(getName).join(', ')}
            </p>
          )}
          <p className='text-muted-foreground text-xs'>
            Added by {getName(view.createdBy)} ·{' '}
            {formatTimeAgo(view.createdAt, now)}
          </p>
        </div>
        <ActionTiles tiles={tiles} />
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
      </div>
    </DetailSheet>
  );
}

interface OtherOptionsProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  /** Off where a sheet's own title already says it. */
  hasHeading?: boolean;
  /** With no options yet, only a quiet add line: for a list of cards, where a heading on every card is too much. */
  isQuietWhenEmpty?: boolean;
}

/** An event's Other options: the event itself to keep, each option to vote on, and a way to add one. */
function OtherOptions({
  trip,
  event,
  currentUserId,
  hasHeading = true,
  isQuietWhenEmpty = false,
}: OtherOptionsProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const views = useAppSelector(selectEventOptionViews(event.id));
  const memberMap = useUserInfo(Object.keys(trip.members))?.map ?? {};
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ option: OptionView | null } | null>(null);
  const getName = (uid: string) =>
    getMemberFirstName(memberMap[uid]?.displayName, 'Someone');
  const myVote = getMyVote(currentUserId, event, views);
  const keepCount = getKeepVoterUids(event).length;
  const openView = views.find((view) => view.id === openId) ?? null;
  const canAdd = isTripMember(trip, currentUserId) && !event.isArchived;

  if (
    event.isArchived ||
    !isTripMember(trip, currentUserId) ||
    (views.length === 0 && !canAdd)
  )
    return null;

  const vote = (target: VoteTarget) =>
    dispatch(
      voteOnOption({ uid: currentUserId, trip, event, target, views }),
    ).unwrap();
  const voteFromRow = (target: VoteTarget) =>
    void vote(target).catch((voteError) =>
      addToast({
        title: 'Couldn’t save your vote',
        description: getErrorMessage(voteError, 'Please try again.'),
        type: 'error',
      }),
    );
  const keepSubtitle = [formatEventTimeRange(trip, event), event.locationName]
    .filter(Boolean)
    .join(' · ');

  const renderRow = (
    key: string,
    text: ReactNode,
    onOpen: (() => void) | null,
    voteButton: ReactNode,
  ) => (
    <li key={key} className='flex min-h-16 items-center gap-1'>
      {onOpen ? (
        <Button
          type='button'
          variant='tertiary'
          onClick={onOpen}
          className='min-h-16 min-w-0 flex-1 justify-start gap-2 px-0! py-2 text-left'
        >
          {text}
          <ChevronRight
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      ) : (
        <div className='min-w-0 flex-1 py-2'>{text}</div>
      )}
      {voteButton}
    </li>
  );

  const isQuiet = isQuietWhenEmpty && views.length === 0;

  return (
    <section aria-label='Other options' className='space-y-1'>
      {hasHeading && !isQuiet && <SectionHeader title='Other options' />}
      {isQuiet ? (
        <Button
          type='button'
          variant='tertiary'
          size='stripped'
          className="text-muted-foreground relative flex h-8 items-center gap-1.5 text-sm before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
          onClick={() => setForm({ option: null })}
        >
          <Plus className='h-4 w-4' aria-hidden='true' />
          Add another option
        </Button>
      ) : views.length === 0 ? (
        <ActionRow
          isRoomy
          icon={<Plus />}
          label='Add another option'
          onClick={() => setForm({ option: null })}
        />
      ) : (
        <>
          <ul>
            {event.isPlaceholder !== true &&
              renderRow(
                'keep',
                <RowText
                  title={`Keep ${event.title}`}
                  subtitle={keepSubtitle}
                />,
                null,
                <VoteButton
                  label={`Vote to keep ${event.title}`}
                  count={keepCount}
                  isMine={myVote === 'keep'}
                  onVote={() => voteFromRow('keep')}
                />,
              )}
            {views.map((view) =>
              renderRow(
                view.id,
                <RowText
                  title={view.title}
                  subtitle={[
                    getOptionTimeLabel(trip, event, view),
                    view.locationName !== event.locationName && view.locationName,
                    view.note,
                    `added by ${getName(view.createdBy)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />,
                () => setOpenId(view.id),
                <VoteButton
                  label={`Vote for ${view.title}`}
                  count={Object.keys(view.votes).length}
                  isMine={myVote === view.id}
                  onVote={() => voteFromRow(view)}
                />,
              ),
            )}
          </ul>
          {canAdd && (
            <Button
              type='button'
              variant='tertiary'
              className='text-muted-foreground h-10 w-full justify-start gap-2 px-0!'
              onClick={() => setForm({ option: null })}
            >
              <Plus className='h-4 w-4' aria-hidden='true' />
              Add another option
            </Button>
          )}
        </>
      )}
      {openView && (
        <OptionSheet
          key={openView.id}
          trip={trip}
          event={event}
          view={openView}
          currentUserId={currentUserId}
          myVote={myVote}
          getName={getName}
          onClose={() => setOpenId(null)}
          onVote={vote}
          onChange={(view) => {
            setOpenId(null);
            setForm({ option: view });
          }}
        />
      )}
      {form && (
        <OptionFormSheet
          trip={trip}
          event={event}
          currentUserId={currentUserId}
          option={form.option}
          onClose={() => setForm(null)}
        />
      )}
    </section>
  );
}

/** The section in a sheet of its own, for a screen that has the event's name but not its details. */
export function OtherOptionsSheet({
  trip,
  event,
  currentUserId,
  onClose,
}: {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  onClose: () => void;
}) {
  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={`Other options for ${event.title}`}
    >
      <OtherOptions
        trip={trip}
        event={event}
        currentUserId={currentUserId}
        hasHeading={false}
      />
    </DetailSheet>
  );
}

export default OtherOptions;
