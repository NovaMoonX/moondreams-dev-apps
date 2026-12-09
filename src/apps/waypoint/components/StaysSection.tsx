import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import StayCard from '@apps/waypoint/components/StayCard';
import { useStayEditor } from '@apps/waypoint/hooks/useStayEditor';
import SectionHeader from '@/components/SectionHeader';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { updateStayNotes } from '@apps/waypoint/store/actions/stayActions';
import { selectSortedIdeas, selectSortedStays } from '@apps/waypoint/store/selectors';
import { useAppDispatch, useAppSelector } from '@/store';
import type { TripSpace } from '@apps/waypoint/types';
import { canCreateItem, canEditExistingItem } from '@apps/waypoint/utils/roleGuards';

interface StaysSectionProps {
  trip: TripSpace;
  currentUserId: string;
  /** Opens Ideas on the Stays tab; the row that offers it shows only under the easier-planning gate. */
  onOpenStayIdeas?: () => void;
}

export function StaysSection({ trip, currentUserId, onOpenStayIdeas }: StaysSectionProps) {
  const dispatch = useAppDispatch();
  const stays = useAppSelector(selectSortedStays);
  const stayIdeaCount = useAppSelector(
    (state) => selectSortedIdeas(state, trip.id).filter((idea) => idea.ideaType === 'STAY').length,
  );
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const canAddStays = canCreateItem(trip, currentUserId);
  const canEditExisting = canEditExistingItem(trip, currentUserId);
  const { openEditor, openNew, editor } = useStayEditor(trip, currentUserId);

  return (
    <section className='space-y-4 pt-4'>
      <SectionHeader
        title='Stays'
        subtitle={`${stays.length} ${stays.length === 1 ? 'stay' : 'stays'}`}
        action={canAddStays && <Button onClick={openNew}>Add</Button>}
      />
      {isEasierPlanning && stayIdeaCount > 0 && onOpenStayIdeas && (
        <Button
          type='button'
          variant='tertiary'
          className='text-muted-foreground! h-auto min-h-10 w-full justify-between! gap-3 px-0! text-left text-sm font-normal'
          onClick={onOpenStayIdeas}
        >
          <span>Stay ideas to compare · {stayIdeaCount}</span>
          <ChevronRight className='h-4 w-4 shrink-0' aria-hidden='true' />
        </Button>
      )}
      {stays.length === 0 ? (
        <p className='text-muted-foreground text-sm'>No stays planned yet.</p>
      ) : (
        <div className='space-y-3'>
          {stays.map((stay) => (
            <StayCard
              key={stay.id}
              trip={trip}
              stay={stay}
              canEdit={canEditExisting}
              onEdit={openEditor}
              onSaveNotes={async (selectedStay, notes) => {
                await dispatch(
                  updateStayNotes({ uid: currentUserId, trip, stay: selectedStay, notes }),
                ).unwrap();
              }}
            />
          ))}
        </div>
      )}
      {editor}
    </section>
  );
}

export default StaysSection;
