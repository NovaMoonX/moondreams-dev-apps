import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useRemind } from '@apps/waypoint/hooks/useRemind';
import type { RemindFrom } from '@apps/waypoint/store/actions/remindActions';
import type { TripSpace } from '@apps/waypoint/types';

interface RemindButtonProps {
  trip: TripSpace;
  currentUserId: string;
  targetUid: string;
  firstName: string;
  from: RemindFrom;
  itemId?: string | null;
  isPrimary?: boolean;
}

/** "Remind Jordan", which reads "Reminded today" once the viewer has sent one to that person today, from any place. */
function RemindButton({
  trip,
  currentUserId,
  targetUid,
  firstName,
  from,
  itemId = null,
  isPrimary = false,
}: RemindButtonProps) {
  const { isReminded, busyUid, remind } = useRemind(trip, currentUserId, true);
  const isDone = isReminded(targetUid);

  return (
    <Button
      type='button'
      size='lg'
      variant={isPrimary && !isDone ? 'primary' : 'tertiary'}
      className='w-full'
      aria-disabled={isDone || busyUid === targetUid}
      onClick={() => {
        if (!isDone && busyUid === null) {
          void remind(targetUid, firstName, from, itemId);
        }
      }}
    >
      {isDone ? 'Reminded today' : `Remind ${firstName}`}
    </Button>
  );
}

export default RemindButton;
