import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import SectionHeader from '@/components/SectionHeader';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import IdeaDetailsOverlay from '@apps/waypoint/components/IdeaDetailsOverlay';
import IdeaDropField from '@apps/waypoint/components/IdeaDropField';
import IdeaVoteButton from '@apps/waypoint/components/IdeaVoteButton';
import {
  StartPlanningCard,
  StartPlanningRow,
} from '@apps/waypoint/components/StartPlanningCard';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { IDEA_GROUP_LABELS, IDEA_TYPES } from '@apps/waypoint/constants';
import { toMark } from '@apps/waypoint/marks';
import {
  selectIdeasForMe,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { IdeaType, TripIdea, TripSpace } from '@apps/waypoint/types';
import { getIdeaTimingSummary } from '@apps/waypoint/utils/ideaLabels';

const ROWS_PER_GROUP = 2;
const VOTE_HOLD_MS = 1000;
const FOLD_MS = 240;

type HeldPhase = 'shown' | 'folding';

interface IdeasWaitingBlockProps {
  trip: TripSpace;
  currentUserId: string;
  canAdd: boolean;
  /** An Admin may start planning from here: the card or the quiet row. */
  canStartPlanning: boolean;
  onStartPlanning: () => void;
  onAddByHand: () => void;
  /** Opens Ideas, on one group when the door was a group's. */
  onOpen: (ideaType: IdeaType | null) => void;
}

const hitArea =
  "relative shrink-0 [&_button]:relative [&_button]:before:absolute [&_button]:before:-inset-1.5 [&_button]:before:content-['']";

const quietRowClass =
  'text-muted-foreground! h-auto min-h-10 w-full justify-between! gap-3 px-0! text-left text-sm font-normal';

function IdeaRow({
  trip,
  idea,
  currentUserId,
  phase,
  isAfterVote,
  onVote,
}: {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  phase: HeldPhase | null;
  isAfterVote: boolean;
  onVote: () => void;
}) {
  const [isEntering] = useState(isAfterVote);
  const adderName = useUserInfo(idea.addedByUid)?.displayName || 'Someone';
  const timing = getIdeaTimingSummary(trip, idea);
  const meta = [adderName.split(/\s+/)[0], timing].filter(Boolean).join(' · ');

  return (
    <div
      className={join(
        'grid transition-[grid-template-rows,opacity] duration-[240ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
        phase === 'folding'
          ? 'grid-rows-[0fr] opacity-0'
          : 'grid-rows-[1fr] opacity-100',
        isEntering && 'waypoint-idea-row-in',
      )}
    >
      <div className='min-h-0 overflow-clip'>
        <IdeaDetailsOverlay
          trip={trip}
          idea={idea}
          currentUserId={currentUserId}
          renderTrigger={(openProps, anchor) => (
            <div
              {...openProps}
              className='flex cursor-pointer items-center gap-3 py-1.5'
            >
              <span className='bg-muted text-muted-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-lg'>
                <WaypointMark
                  mark={toMark('idea', idea.ideaType)}
                  className='h-5 w-5'
                />
              </span>
              {anchor(
                <span className='block min-w-0 flex-1'>
                  <span className='block truncate font-medium'>
                    {idea.title}
                  </span>
                  <span className='text-muted-foreground block truncate text-xs'>
                    {meta}
                  </span>
                </span>,
              )}
              <span
                className={join(hitArea, 'ml-auto')}
                onClickCapture={onVote}
                onClick={(clickEvent) => clickEvent.stopPropagation()}
              >
                <IdeaVoteButton
                  trip={trip}
                  idea={idea}
                  currentUserId={currentUserId}
                />
              </span>
            </div>
          )}
        />
      </div>
    </div>
  );
}

function IdeasWaitingBlock({
  trip,
  currentUserId,
  canAdd,
  canStartPlanning,
  onStartPlanning,
  onAddByHand,
  onOpen,
}: IdeasWaitingBlockProps) {
  const forMe = useAppSelector((state) =>
    selectIdeasForMe(state, trip.id, currentUserId),
  );
  const allIdeas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const [held, setHeld] = useState<
    Record<string, { index: number; phase: HeldPhase }>
  >({});
  const [hasVoted, setHasVoted] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
    },
    [],
  );

  const later = (run: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timers.current = timers.current.filter((id) => id !== timer);
      run();
    }, ms);
    timers.current.push(timer);
  };

  const holdVoted = (idea: TripIdea, index: number) => {
    setHasVoted(true);
    setHeld((current) => ({
      ...current,
      [idea.id]: { index, phase: 'shown' },
    }));
    const isReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const release = () =>
      setHeld((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => id !== idea.id),
        ),
      );
    const fold = () => {
      setHeld((current) =>
        idea.id in current
          ? { ...current, [idea.id]: { index, phase: 'folding' } }
          : current,
      );
      later(release, FOLD_MS);
    };
    later(isReduced ? release : fold, VOTE_HOLD_MS);
  };

  const groups = IDEA_TYPES.map((ideaType) => {
    const { waiting, total } = forMe[ideaType];
    const heldIdeas = Object.entries(held)
      .flatMap(([id, { index }]) => {
        const idea = allIdeas.find((candidate) => candidate.id === id);
        return idea !== undefined && idea.ideaType === ideaType
          ? [{ idea, index }]
          : [];
      })
      .sort((a, b) => a.index - b.index);
    const rows = heldIdeas.reduce<TripIdea[]>(
      (list, { idea, index }) => [
        ...list.slice(0, index),
        idea,
        ...list.slice(index),
      ],
      waiting.filter((idea) => !(idea.id in held)),
    );
    return {
      ideaType,
      total,
      waitingCount: rows.length,
      rows: rows.slice(0, ROWS_PER_GROUP),
    };
  });
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const hasAnyRows = groups.some((group) => group.rows.length > 0);

  const renderGroup = ({
    ideaType,
    total: groupTotal,
    waitingCount,
    rows,
  }: (typeof groups)[number]) => {
    if (groupTotal === 0) return null;
    const label = IDEA_GROUP_LABELS[ideaType];
    if (rows.length === 0) {
      return (
        <Button
          key={ideaType}
          type='button'
          variant='tertiary'
          className={quietRowClass}
          onClick={() => onOpen(ideaType)}
        >
          <span>
            {label} · you&apos;ve voted on all {groupTotal}
          </span>
          <ChevronRight className='h-4 w-4 shrink-0' aria-hidden='true' />
        </Button>
      );
    }
    return (
      <div key={ideaType}>
        <div className='flex min-h-10 items-center justify-between gap-3'>
          <p className='text-sm font-medium'>
            {label} · {waitingCount} to vote on of {groupTotal}
          </p>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className="relative shrink-0 before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-['']"
            onClick={() => onOpen(ideaType)}
          >
            See all {groupTotal}
          </Button>
        </div>
        <div>
          {rows.map((idea) => (
            <IdeaRow
              key={idea.id}
              trip={trip}
              idea={idea}
              currentUserId={currentUserId}
              phase={held[idea.id]?.phase ?? null}
              isAfterVote={hasVoted}
              onVote={() =>
                holdVoted(
                  idea,
                  forMe[ideaType].waiting.findIndex(
                    (candidate) => candidate.id === idea.id,
                  ),
                )
              }
            />
          ))}
        </div>
      </div>
    );
  };

  const renderBody = () => {
    if (total === 0) {
      return (
        <p className='text-muted-foreground text-sm'>
          Start with a few ideas, or wait to see what the group adds.
        </p>
      );
    }
    if (!hasAnyRows) {
      return (
        <Button
          type='button'
          variant='tertiary'
          className={quietRowClass}
          onClick={() => onOpen(null)}
        >
          <span>
            You&apos;ve voted on every idea · {total}{' '}
            {total === 1 ? 'idea' : 'ideas'}
          </span>
          <span className='text-primary inline-flex shrink-0 items-center gap-0.5 font-medium'>
            See them all <ChevronRight className='h-4 w-4' aria-hidden='true' />
          </span>
        </Button>
      );
    }
    return <div className='space-y-2'>{groups.map(renderGroup)}</div>;
  };

  return (
    <section className='space-y-3'>
      <SectionHeader
        title={total === 0 ? 'Ideas' : 'Ideas waiting on you'}
        action={
          total > 0 && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='whitespace-nowrap'
              onClick={() => onOpen(null)}
            >
              See all {total}
            </Button>
          )
        }
      />
      {canStartPlanning && (
        <StartPlanningCard
          trip={trip}
          currentUserId={currentUserId}
          onStart={onStartPlanning}
        />
      )}
      {canAdd && (
        <IdeaDropField
          trip={trip}
          currentUserId={currentUserId}
          canAdd={canAdd}
          ideaType={null}
          onAddByHand={onAddByHand}
        />
      )}
      {renderBody()}
      {canStartPlanning && (
        <StartPlanningRow trip={trip} onStart={onStartPlanning} />
      )}
    </section>
  );
}

export default IdeasWaitingBlock;
