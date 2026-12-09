import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Check, ChevronRight, CircleHelp, X } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import { PillGroup } from '@/components/PillGroup';
import { useUserInfo } from '@/hooks/useUserInfo';
import {
  describeStanding,
  type CompareMarkState,
  type RankItem,
} from '@/lib/compare/rank';
import type { CompareCriterion } from '@/lib/compare/types';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { useStayTimes } from '@apps/waypoint/queries/stayTimeQueries';
import { setStayMark } from '@apps/waypoint/store/actions/stayCriteriaActions';
import {
  filterIdeasByType,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { getStayCurrency } from '@apps/waypoint/utils/stayCandidate';
import {
  getCriterionValueText,
  getStandingLine,
  readStayFact,
} from '@apps/waypoint/utils/stayCriteria';

const WARNING_INK = 'dark:text-warning text-amber-800';

type MarkChoice = 'MET' | 'NOT_MET' | 'UNKNOWN';

const MARK_OPTIONS = [
  { value: 'MET', label: 'Yes' },
  { value: 'NOT_MET', label: 'No' },
  { value: 'UNKNOWN', label: 'Not known' },
] as const;

const byTierThenOrder = (a: CompareCriterion, b: CompareCriterion) =>
  (a.tier === b.tier ? 0 : a.tier === 'MUST' ? -1 : 1) || a.order - b.order;

const dayOf = (at: number) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

interface MarkSheetProps {
  trip: TripSpace;
  idea: TripIdea;
  criterion: CompareCriterion;
  currentUserId: string;
  onClose: () => void;
}

function MarkSheet({
  trip,
  idea,
  criterion,
  currentUserId,
  onClose,
}: MarkSheetProps) {
  const dispatch = useAppDispatch();
  const [error, setError] = useState<string | null>(null);
  const mark = idea.stay?.candidate.marks[criterion.id] ?? null;
  const marker = useUserInfo(mark?.source.byUid ?? null);
  const current: MarkChoice = mark === null ? 'UNKNOWN' : mark.state;

  const choose = async (choice: MarkChoice) => {
    setError(null);
    try {
      await dispatch(
        setStayMark({
          uid: currentUserId,
          trip,
          ideaId: idea.id,
          criterionId: criterion.id,
          state: choice === 'UNKNOWN' ? null : choice,
        }),
      ).unwrap();
      onClose();
    } catch (markError) {
      setError(getErrorMessage(markError, "That didn't save. Try again."));
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title={criterion.text}>
      <div className='space-y-4'>
        {mark !== null && (
          <p className='text-muted-foreground text-sm'>
            Marked by {getMemberFirstName(marker?.displayName, 'Someone')} ·{' '}
            {dayOf(mark.source.at)}
          </p>
        )}
        <PillGroup
          label='Does this stay meet it'
          options={MARK_OPTIONS}
          value={current}
          onChange={(choice) => void choose(choice)}
        />
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
      </div>
    </FormSheet>
  );
}

interface MarkViewProps {
  state: CompareMarkState;
  words: string;
}

function MarkView({ state, words }: MarkViewProps) {
  const Icon = state === 'MET' ? Check : state === 'NOT_MET' ? X : CircleHelp;
  const tone =
    state === 'NOT_MET'
      ? WARNING_INK
      : state === null
        ? 'text-muted-foreground'
        : '';
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-sm ${tone}`}>
      <Icon className='h-4 w-4' aria-hidden='true' />
      {words}
    </span>
  );
}

interface StayStandingSectionProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
}

/** A stay's standing against what matters to the group, one row per criterion, with the yes-or-no ones markable by anyone on the trip. */
function StayStandingSection({
  trip,
  idea,
  currentUserId,
}: StayStandingSectionProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const criteria = [...trip.stayCriteria].sort(byTierThenOrder);
  const { stay } = idea;
  const stayIdeas = useAppSelector((state) =>
    filterIdeasByType(selectSortedIdeas(state, trip.id), 'STAY'),
  );
  const times = useStayTimes(trip.id, stayIdeas, criteria, stay !== null);
  if (stay === null || criteria.length === 0) return null;

  const currency = getStayCurrency(trip, stay);
  const item: RankItem = {
    id: idea.id,
    candidate: stay.candidate,
    votes: idea.voterUids.length,
  };
  const standing = describeStanding(item, criteria, {
    readFact: (_, key) => readStayFact(trip, stay, key),
    timeTo: times.minutes,
  });
  const openCriterion = criteria.find((criterion) => criterion.id === openId);

  const getValue = (criterion: CompareCriterion) =>
    criterion.kind === 'TIME_TO'
      ? (times.minutes[idea.id]?.[criterion.id] ?? null)
      : criterion.factKey === null
        ? null
        : readStayFact(trip, stay, criterion.factKey);

  const renderRow = (criterion: CompareCriterion) => {
    const state = standing.marks[criterion.id] ?? null;
    if (criterion.kind !== 'YES_NO') {
      const value = getValue(criterion);
      return (
        <li
          key={criterion.id}
          className='flex min-h-14 items-center justify-between gap-3'
        >
          <span className='min-w-0 flex-1'>{criterion.text}</span>
          {value === null ? (
            <span className='text-muted-foreground flex shrink-0 items-center gap-1.5 text-right text-sm'>
              <CircleHelp className='h-4 w-4' aria-hidden='true' />
              Not known · add it in Modify
            </span>
          ) : (
            <MarkView
              state={state}
              words={getCriterionValueText(criterion, value, currency)}
            />
          )}
        </li>
      );
    }
    return (
      <li key={criterion.id}>
        <Button
          type='button'
          variant='tertiary'
          className='h-14 w-full justify-between gap-3 !px-0 text-left font-normal'
          onClick={() => setOpenId(criterion.id)}
        >
          <span className='min-w-0 flex-1'>{criterion.text}</span>
          <MarkView
            state={state}
            words={
              state === 'MET' ? 'Yes' : state === 'NOT_MET' ? 'No' : 'Not known'
            }
          />
          <ChevronRight
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      </li>
    );
  };

  return (
    <section className='space-y-2'>
      <h3 className='text-lg leading-6 font-semibold'>
        Against what matters to us
      </h3>
      <p className='text-muted-foreground text-sm'>
        {getStandingLine(standing, criteria, null)}
      </p>
      <ul>{criteria.map(renderRow)}</ul>
      {openCriterion !== undefined && (
        <MarkSheet
          trip={trip}
          idea={idea}
          criterion={openCriterion}
          currentUserId={currentUserId}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}

export default StayStandingSection;
