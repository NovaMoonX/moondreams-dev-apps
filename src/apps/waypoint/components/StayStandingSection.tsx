import { useMemo, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, ChevronRight, CircleHelp, X } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import SectionDivider from '@/components/SectionDivider';
import { PillGroup } from '@/components/PillGroup';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useUserInfo } from '@/hooks/useUserInfo';
import {
  describeStanding,
  type CompareMarkState,
  type RankItem,
} from '@/lib/compare/rank';
import type { CompareCriterion } from '@/lib/compare/types';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateShort } from '@/utils/formatUtils';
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
  const [failure, setFailure] = useState<{
    message: string;
    detail: string;
  } | null>(null);
  const mark = idea.stay?.candidate.marks[criterion.id] ?? null;
  const marker = useUserInfo(mark?.source.byUid ?? null);
  const current: MarkChoice = mark === null ? 'UNKNOWN' : mark.state;

  const choose = async (choice: MarkChoice) => {
    setFailure(null);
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
      setFailure({
        message: getErrorMessage(markError, "That didn't save. Try again."),
        detail:
          markError instanceof Error ? markError.message : String(markError),
      });
    }
  };

  return (
    <FormSheet isOpen onClose={onClose} title={criterion.text}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {criterion.tier === 'MUST' ? 'A must' : 'Nice to have'}
        </p>
        {mark !== null && (
          <p className='text-muted-foreground text-sm'>
            Marked by {getMemberFirstName(marker?.displayName, 'Someone')} ·{' '}
            {formatDateShort(mark.source.at)}
          </p>
        )}
        <div className='space-y-2'>
          <p className='text-sm font-medium'>Does this stay have it?</p>
          <PillGroup
            label='Does this stay have it'
            options={MARK_OPTIONS}
            value={current}
            onChange={(choice) => void choose(choice)}
          />
        </div>
        {failure && (
          <div className='space-y-2'>
            <p className='text-destructive text-sm' role='alert'>
              {failure.message}
            </p>
            <DebugDetails message={failure.detail} />
          </div>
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
    <span className={join('flex shrink-0 items-center gap-1.5 text-sm', tone)}>
      <Icon className='h-4 w-4' aria-hidden='true' />
      {words}
    </span>
  );
}

interface StayStandingSectionProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  onModify: (() => void) | null;
}

function StayStandingSection({
  trip,
  idea,
  currentUserId,
  onModify,
}: StayStandingSectionProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const criteria = useMemo(
    () => [...trip.stayCriteria].sort(byTierThenOrder),
    [trip.stayCriteria],
  );
  const { stay } = idea;
  const sortedIdeas = useAppSelector((state) =>
    selectSortedIdeas(state, trip.id),
  );
  const stayIdeas = useMemo(
    () => filterIdeasByType(sortedIdeas, 'STAY'),
    [sortedIdeas],
  );
  const times = useStayTimes(
    trip.id,
    stayIdeas,
    criteria,
    isEasierPlanning && stay !== null,
  );
  if (!isEasierPlanning || stay === null || criteria.length === 0) return null;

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

  const chevronSlot = <span className='h-4 w-4 shrink-0' aria-hidden='true' />;
  const chevron = (
    <ChevronRight
      className='text-muted-foreground h-4 w-4 shrink-0'
      aria-hidden='true'
    />
  );
  const rowClass =
    'h-14 w-full justify-between gap-3 !px-0 text-left font-normal';

  const renderRow = (criterion: CompareCriterion) => {
    const state = standing.marks[criterion.id] ?? null;
    if (criterion.kind !== 'YES_NO') {
      const value = getValue(criterion);
      const words =
        value === null
          ? 'Not known'
          : getCriterionValueText(criterion, value, currency);
      if (value === null && onModify !== null) {
        return (
          <li key={criterion.id}>
            <Button
              type='button'
              variant='tertiary'
              className={rowClass}
              onClick={onModify}
            >
              <span className='min-w-0 flex-1'>{criterion.text}</span>
              <MarkView state={null} words={words} />
              {chevron}
            </Button>
          </li>
        );
      }
      return (
        <li
          key={criterion.id}
          className='flex min-h-14 items-center justify-between gap-3'
        >
          <span className='min-w-0 flex-1'>{criterion.text}</span>
          <MarkView state={value === null ? null : state} words={words} />
          {chevronSlot}
        </li>
      );
    }
    return (
      <li key={criterion.id}>
        <Button
          type='button'
          variant='tertiary'
          className={rowClass}
          onClick={() => setOpenId(criterion.id)}
        >
          <span className='min-w-0 flex-1'>{criterion.text}</span>
          <MarkView
            state={state}
            words={
              state === 'MET' ? 'Yes' : state === 'NOT_MET' ? 'No' : 'Not known'
            }
          />
          {chevron}
        </Button>
      </li>
    );
  };

  const renderGroup = (label: string, group: CompareCriterion[]) =>
    group.length > 0 && (
      <div className='space-y-1'>
        <SectionDivider label={label} />
        <ul>{group.map(renderRow)}</ul>
      </div>
    );

  const hasMissingFact =
    onModify === null &&
    criteria.some(
      (criterion) =>
        criterion.kind !== 'YES_NO' && getValue(criterion) === null,
    );

  return (
    <section className='space-y-2'>
      <h3 className='text-lg leading-6 font-semibold'>
        Against what matters to us
      </h3>
      {renderGroup(
        'Must',
        criteria.filter((criterion) => criterion.tier === 'MUST'),
      )}
      {renderGroup(
        'Nice',
        criteria.filter((criterion) => criterion.tier === 'NICE'),
      )}
      {hasMissingFact && (
        <p className='text-muted-foreground text-sm'>
          Add the missing facts in Modify.
        </p>
      )}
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
