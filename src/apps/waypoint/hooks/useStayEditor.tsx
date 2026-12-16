import { useRef, useState, type ReactNode } from 'react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { getPlaceBiasFromItems } from '@/lib/places/placesApi';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import StayFlow from '@apps/waypoint/components/StayFlow';
import StayFormModal from '@apps/waypoint/components/StayFormModal';
import { useRelatedFlow } from '@apps/waypoint/hooks/useRelatedFlow';
import { createStay, deleteStay, updateStay } from '@apps/waypoint/store/actions/stayActions';
import { selectSortedStays, selectTimelineEvents } from '@apps/waypoint/store/selectors';
import { deferTripRemoval } from '@apps/waypoint/store/actions/undoActions';
import type { Stay, TripSpace } from '@apps/waypoint/types';
import { getStaySubject } from '@apps/waypoint/utils/relatedSubjects';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';
import { isRelativeTrip } from '@apps/waypoint/utils/tripTime';

type StayValues = Omit<Stay, 'id' | 'tripId' | 'createdBy' | 'createdAt' | 'lastEditedAt'>;

/** The stay form with its save and delete, for any screen that opens it (Stays, Overview). */
export function useStayEditor(trip: TripSpace, currentUserId: string) {
  const dispatch = useAppDispatch();
  const stays = useAppSelector(selectSortedStays);
  const events = useAppSelector(selectTimelineEvents);
  const [isOpen, setIsOpen] = useState(false);
  const [editingStay, setEditingStay] = useState<Stay | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The mobile details drawer's own close, threaded through from whichever card opened the edit
  // form — invoked only once that edit actually succeeds, never on cancel.
  const editSuccessRef = useRef<(() => void) | undefined>(undefined);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const { startFollowUp } = useRelatedFlow();
  const placeBias = getPlaceBiasFromItems([...stays, ...events]);
  const isFlow = useIsGateOpen('waypoint', 'easier-planning') && isRelativeTrip(trip);
  const hasOtherZones = [...stays.map((each) => each.checkInTimezone), ...events.map((each) => each.timezone)].some(
    (zone) => Boolean(zone) && zone !== trip.timezone,
  );

  const close = () => {
    setIsOpen(false);
    setEditingStay(undefined);
  };

  const finish = () => {
    close();
    editSuccessRef.current?.();
    editSuccessRef.current = undefined;
  };

  const handleSubmit = async (stay: StayValues) => {
    setIsSubmitting(true);
    try {
      if (editingStay) {
        await dispatch(
          updateStay({ uid: currentUserId, trip, stayId: editingStay.id, stay, previousStay: editingStay }),
        ).unwrap();
      } else {
        const created = await dispatch(createStay({ uid: currentUserId, trip, stay })).unwrap();
        startFollowUp(getStaySubject(trip, created));
      }
      finish();
    } catch (submitError) {
      addToast({
        title: 'Unable to save this stay',
        description: getErrorMessage(submitError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (stay: Stay) => {
    const confirmed = await confirm({
      title: 'Delete stay',
      message: `Delete "${stay.name}"?`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    if (!canEditExistingItem(trip, currentUserId)) {
      addToast({ title: 'Unable to delete stay', description: 'You do not have permission to delete stays.', type: 'error' });
      return;
    }
    finish();
    deferTripRemoval({
      tripId: trip.id,
      message: `Deleted ${stay.name}`,
      removals: [{ kind: 'stays', id: stay.id }],
      commit: async () => {
        await dispatch(deleteStay({ uid: currentUserId, trip, stayId: stay.id })).unwrap();
        return null;
      },
    });
  };

  const openEditor = (stay: Stay, onSuccess?: () => void) => {
    setEditingStay(stay);
    setIsOpen(true);
    editSuccessRef.current = onSuccess;
  };

  const openNew = () => setIsOpen(true);

  const key = `${editingStay?.id ?? 'new'}-${isOpen ? 'open' : 'closed'}`;
  const props = {
    isOpen,
    trip,
    stay: editingStay,
    placeBias,
    isSubmitting,
    onSubmit: handleSubmit,
    onDelete: editingStay ? () => handleDelete(editingStay) : undefined,
    onClose: () => {
      close();
      // Canceling leaves the mobile drawer open, if it's the one that opened this form.
      editSuccessRef.current = undefined;
    },
  };
  const editor: ReactNode = isFlow ? (
    <StayFlow key={key} {...props} hasOtherZones={hasOtherZones} />
  ) : (
    <StayFormModal key={key} {...props} />
  );

  return { openEditor, openNew, editor };
}
