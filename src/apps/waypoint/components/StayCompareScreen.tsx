import { useMemo, useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import Drawer from '@/components/Drawer';
import ModalFooterActions from '@/components/ModalFooterActions';
import { afterBackLayersClose, useSheetHistory } from '@/hooks/useBackHistory';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import {
  buildComparison,
  valuesDiffer,
  type CompareCellState,
} from '@/lib/compare/compare';
import type { RankContext, RankItem } from '@/lib/compare/rank';
import BookStayIdeaForm from '@apps/waypoint/components/BookStayIdeaForm';
import { MarkView } from '@apps/waypoint/components/StayStandingSection';
import { useStayTimes } from '@apps/waypoint/queries/stayTimeQueries';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';
import { canCreateItem } from '@apps/waypoint/utils/roleGuards';
import {
  formatStayMoney,
  getStayCurrency,
  getStayFactValue,
  getStayPrice,
  getStayPriceMeta,
  STAY_FACT_KEYS,
  STAY_FACT_LABELS,
} from '@apps/waypoint/utils/stayCandidate';
import {
  getCriterionValueText,
  readStayFact,
} from '@apps/waypoint/utils/stayCriteria';

const GAP = '0.75rem';

const MARK_WORDS: Record<CompareCellState, string> = {
  MET: 'Yes',
  NOT_MET: 'No',
  UNKNOWN: 'Not known',
};

interface SpanningProps {
  children: ReactNode;
}

function Spanning({ children }: SpanningProps) {
  return (
    <div className='sticky left-0' style={{ width: '100cqw' }}>
      {children}
    </div>
  );
}

interface CompareRowViewProps {
  label: ReactNode;
  cells: ReactNode[];
  cellWidth: string;
}

function CompareRowView({ label, cells, cellWidth }: CompareRowViewProps) {
  return (
    <div className='w-max space-y-1'>
      <Spanning>
        <p className='text-muted-foreground text-xs font-medium'>{label}</p>
      </Spanning>
      <div className='flex' style={{ gap: GAP }}>
        {cells.map((cell, index) => (
          <div
            key={index}
            className='shrink-0 text-sm'
            style={{ width: cellWidth }}
          >
            {cell}
          </div>
        ))}
      </div>
    </div>
  );
}

interface StayCompareScreenProps {
  trip: TripSpace;
  currentUserId: string;
  ideas: TripIdea[];
  onClose: () => void;
}

function StayCompareScreen({
  trip,
  currentUserId,
  ideas,
  onClose,
}: StayCompareScreenProps) {
  const [isOnlyDiffering, setIsOnlyDiffering] = useState(true);
  const [isChoosing, setIsChoosing] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const chooser = useSheetHistory(isChoosing, () => setIsChoosing(false));
  const criteria = trip.stayCriteria;
  const times = useStayTimes(trip.id, ideas, criteria, true);
  const canBook = canCreateItem(trip, currentUserId);
  const isShared = Object.keys(trip.members).length > 1;

  const rows = useMemo(() => {
    const byId = new Map(ideas.map((idea) => [idea.id, idea]));
    const items = ideas.flatMap((idea): RankItem[] =>
      idea.stay === null
        ? []
        : [
            {
              id: idea.id,
              candidate: idea.stay.candidate,
              votes: idea.voterUids.length,
            },
          ],
    );
    const context: RankContext = {
      readFact: (item, key) => {
        const stay = byId.get(item.id)?.stay;
        return stay == null ? null : readStayFact(trip, stay, key);
      },
      timeTo: times.minutes,
    };
    return buildComparison(items, criteria, context);
  }, [ideas, criteria, times.minutes, trip]);

  const cellWidth =
    ideas.length === 2 ? `calc((100cqw - ${GAP}) / 2)` : '42cqw';
  const isShown = (differs: boolean) => !isOnlyDiffering || differs;

  const factRows = STAY_FACT_KEYS.map((key) => {
    const values = ideas.map((idea) =>
      idea.stay === null ? null : getStayFactValue(idea.stay.candidate, key),
    );
    return { key, values, differs: valuesDiffer(values) };
  }).filter((row) => isShown(row.differs));
  const votes = ideas.map((idea) => idea.voterUids.length);
  const isVotesShown = isShown(valuesDiffer(votes));
  const shownCriteria = rows.filter((row) => isShown(row.differs));
  const isEmpty =
    shownCriteria.length === 0 && factRows.length === 0 && !isVotesShown;
  const bookingIdea = ideas.find((idea) => idea.id === bookingId);

  return (
    <Subview overlay title='Compare' onClose={onClose}>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>{ideas.length} stays</p>
        <p className='text-muted-foreground text-xs'>
          {criteria.length === 0
            ? 'Add what matters to the group, and the stays line up against it here.'
            : 'Lined up against What matters to us, from each stay’s facts and the group’s answers.'}
        </p>
        <label className='flex min-h-10 cursor-pointer items-center justify-between gap-3'>
          <span className='text-sm font-medium'>Only where they differ</span>
          <AppToggle
            checked={isOnlyDiffering}
            onCheckedChange={setIsOnlyDiffering}
          />
        </label>
        <div
          data-no-swipe
          className='-mx-1 space-y-4 overflow-x-auto px-1 pb-2'
          style={{ containerType: 'inline-size' }}
        >
          <div className='flex w-max' style={{ gap: GAP }}>
            {ideas.map((idea) => {
              const price =
                idea.stay === null ? null : getStayPrice(trip, idea.stay);
              return (
                <div
                  key={idea.id}
                  className='shrink-0 space-y-0.5'
                  style={{ width: cellWidth }}
                >
                  <p className='line-clamp-2 text-sm font-semibold'>
                    {idea.title}
                  </p>
                  {price === null || idea.stay === null ? (
                    <p className='text-sm font-medium'>No price yet</p>
                  ) : (
                    <>
                      <p className='text-sm font-medium'>
                        {formatStayMoney(
                          isShared
                            ? price.perUnitEachMinor
                            : price.perUnitMinor,
                          getStayCurrency(trip, idea.stay),
                        )}
                      </p>
                      <p className='text-muted-foreground text-xs'>
                        {isShared ? 'a night each' : 'a night'}
                      </p>
                      <p className='text-muted-foreground text-xs'>
                        {formatStayMoney(
                          price.totalMinor,
                          getStayCurrency(trip, idea.stay),
                        )}{' '}
                        total
                      </p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {isOnlyDiffering && isEmpty && (
            <Spanning>
              <p className='text-muted-foreground text-sm'>
                These stays agree on everything here.
              </p>
            </Spanning>
          )}
          {shownCriteria.map((row) => (
            <CompareRowView
              key={row.criterion.id}
              label={`${row.criterion.text} · ${row.criterion.tier === 'MUST' ? 'Must' : 'Nice'}`}
              cellWidth={cellWidth}
              cells={row.cells.map((cell, index) => {
                const stay = ideas[index]?.stay;
                const state = cell.state === 'UNKNOWN' ? null : cell.state;
                if (
                  row.criterion.kind === 'YES_NO' ||
                  cell.figure === null ||
                  stay == null
                ) {
                  return (
                    <MarkView state={state} words={MARK_WORDS[cell.state]} />
                  );
                }
                return (
                  <MarkView
                    state={state}
                    words={getCriterionValueText(
                      row.criterion,
                      cell.figure,
                      getStayCurrency(trip, stay),
                    )}
                  />
                );
              })}
            />
          ))}
          {(factRows.length > 0 || isVotesShown) && (
            <Spanning>
              <SectionDivider label='The facts' />
            </Spanning>
          )}
          {factRows.map((row) => (
            <CompareRowView
              key={row.key}
              label={STAY_FACT_LABELS[row.key]}
              cellWidth={cellWidth}
              cells={row.values.map((value) =>
                value === null ? (
                  <span className='text-muted-foreground'>Not given</span>
                ) : (
                  value
                ),
              )}
            />
          ))}
          {isVotesShown && (
            <CompareRowView label='Votes' cellWidth={cellWidth} cells={votes} />
          )}
        </div>
        {canBook && (
          <ModalFooterActions
            rightActions={
              <Button type='button' onClick={() => setIsChoosing(true)}>
                We booked one…
              </Button>
            }
          />
        )}
      </div>
      <Drawer
        id={chooser.dialogId}
        isOpen={isChoosing}
        onClose={chooser.onDialogClose}
        title='Which one did you book?'
        showCloseButton
      >
        <ul className='pb-2'>
          {ideas.map((idea) => (
            <li key={idea.id}>
              <Button
                type='button'
                variant='tertiary'
                className='h-14 w-full justify-between gap-3 !px-0 text-left font-normal'
                onClick={() =>
                  afterBackLayersClose(() => {
                    setIsChoosing(false);
                    setBookingId(idea.id);
                  })
                }
              >
                <span className='min-w-0 flex-1'>
                  <span className='line-clamp-1 text-sm font-medium'>
                    {idea.title}
                  </span>
                  <span className='text-muted-foreground block text-xs'>
                    {idea.stay === null
                      ? 'No price yet'
                      : getStayPriceMeta(trip, idea.stay)}
                  </span>
                </span>
                <ChevronRight
                  className='text-muted-foreground h-4 w-4 shrink-0'
                  aria-hidden='true'
                />
              </Button>
            </li>
          ))}
        </ul>
      </Drawer>
      {bookingIdea !== undefined && (
        <BookStayIdeaForm
          key={bookingIdea.id}
          trip={trip}
          idea={bookingIdea}
          currentUserId={currentUserId}
          onClose={() => setBookingId(null)}
        />
      )}
    </Subview>
  );
}

export default StayCompareScreen;
