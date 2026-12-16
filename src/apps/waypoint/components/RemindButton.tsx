import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Bell, Check } from 'lucide-react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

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
  const isSending = busyUid === targetUid;
  const Icon = isDone ? Check : Bell;

  return (
    <Button
      type='button'
      size='lg'
      variant={isDone ? 'tertiary' : isPrimary ? 'primary' : 'outline'}
      className={join(
        'w-full gap-2',
        isDone && 'text-muted-foreground! hover:text-muted-foreground!',
      )}
      aria-disabled={isDone || isSending}
      aria-busy={isSending}
      onClick={() => {
        if (!isDone && busyUid === null) {
          void remind(targetUid, firstName, from, itemId);
        }
      }}
    >
      <Icon className='h-4 w-4' aria-hidden='true' />
      {isDone
        ? `Reminded ${firstName} today`
        : isSending
          ? 'Sending…'
          : `Remind ${firstName}`}
    </Button>
  );
}

export default RemindButton;
