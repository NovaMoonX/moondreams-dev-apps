import { useImperativeHandle, useState, type Ref } from 'react';

import OptionFormSheet from '@apps/waypoint/components/OptionFormSheet';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { OptionView } from '@apps/waypoint/utils/suggestionToOption';

export interface EventSuggestionHandle {
  open: (event: TimelineEvent, option?: OptionView) => void;
}

interface EventSuggestionHostProps {
  trip: TripSpace;
  currentUserId: string;
  handleRef: Ref<EventSuggestionHandle>;
}

// Owns the option form so it can open from a details sheet that has already closed, or from a row on the page.
function EventSuggestionHost({
  trip,
  currentUserId,
  handleRef,
}: EventSuggestionHostProps) {
  const [target, setTarget] = useState<{
    event: TimelineEvent;
    option?: OptionView;
  } | null>(null);
  useImperativeHandle(
    handleRef,
    () => ({ open: (event, option) => setTarget({ event, option }) }),
    [],
  );

  return target ? (
    <OptionFormSheet
      key={`${target.event.id}-${target.option?.id ?? 'new'}`}
      trip={trip}
      event={target.event}
      currentUserId={currentUserId}
      option={target.option ?? null}
      onClose={() => setTarget(null)}
    />
  ) : null;
}

export default EventSuggestionHost;
