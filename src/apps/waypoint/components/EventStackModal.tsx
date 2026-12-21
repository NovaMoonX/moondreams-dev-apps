import { useState } from 'react';

import {
  Button,
  Input,
  Label,
  Modal,
} from '@moondreamsdev/dreamer-ui/components';

import { getStackKey, normalizeLabel } from '@apps/waypoint/utils/eventGroups';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import ModalFooterActions from '@/components/ModalFooterActions';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { formatEventStartTime } from '@apps/waypoint/utils/tripTime';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

interface EventStackModalProps {
  trip: TripSpace;
  isOpen: boolean;
  event: TimelineEvent;
  /** Every other event in the trip, to offer stacks of the same type and size the current one. */
  events: TimelineEvent[];
  isSubmitting?: boolean;
  /** Taking one trip out only makes sense from that trip's own card, not the stack header. */
  canRemoveTrip?: boolean;
  /** The event's group, when it has other legs: stacking moves all of them together. */
  group?: { label: string; size: number } | null;
  /** An old stack opens as a list: nothing in it can be changed, and no new one starts. */
  isReadOnly?: boolean;
  onStack: (stackName: string) => void;
  onRename: (stackName: string) => void;
  onRemove: () => void;
  onUnstackAll: () => void;
  onClose: () => void;
}

function EventStackModal({
  trip,
  isOpen,
  event,
  events,
  isSubmitting = false,
  canRemoveTrip = true,
  group = null,
  isReadOnly = false,
  onStack,
  onRename,
  onRemove,
  onUnstackAll,
  onClose,
}: EventStackModalProps) {
  const currentName = event.stackLabel ?? null;
  const sameTypeStacks = events
    .filter(
      (other) =>
        other.eventType === event.eventType &&
        other.stackLabel &&
        other.id !== event.id,
    )
    .map((other) => other.stackLabel as string)
    .filter(
      (label, index, all) =>
        all.findIndex(
          (candidate) => normalizeLabel(candidate) === normalizeLabel(label),
        ) === index,
    );
  const [choice, setChoice] = useState('');
  const [name, setName] = useState(currentName ?? '');
  const [newName, setNewName] = useState('');
  const requestClose = useDiscardGuard({
    isDirty: currentName
      ? name !== currentName
      : choice !== '' || newName.trim() !== '',
    onClose,
    isBusy: isSubmitting,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  const isNewStack = choice === NEW_CHOICE;
  const stackToJoin = isNewStack ? newName.trim() : choice;
  const stackedCount = currentName
    ? events.filter((other) => getStackKey(other) === getStackKey(event)).length
    : 0;
  const trimmedName = name.trim();
  const groupNote = group && group.size > 1 && (
    <p className='bg-muted/50 rounded-lg p-3 text-sm'>
      <WaypointMark mark={toMark('misc', 'LUGGAGE')}>
        This event is part of <span className='font-medium'>{group.label}</span>
        , so the whole group of {group.size} events stacks together.
      </WaypointMark>
    </p>
  );

  if (isReadOnly) {
    const stacked = events.filter(
      (other) =>
        currentName !== null && getStackKey(other) === getStackKey(event),
    );
    return (
      <Modal
        id={dialogId}
        isOpen={isOpen}
        onClose={onDialogClose}
        title={currentName ?? 'Earlier grouping'}
      >
        <div className='space-y-4'>
          <ul className='divide-border divide-y text-sm'>
            {stacked.map((other) => (
              <li
                key={other.id}
                className='flex items-baseline justify-between gap-3 py-2'
              >
                <span className='min-w-0 truncate font-medium'>
                  {other.title}
                </span>
                <span className='text-muted-foreground shrink-0 text-xs'>
                  {formatEventStartTime(trip, other)}
                </span>
              </li>
            ))}
          </ul>
          <p className='text-muted-foreground text-sm'>
            These show as separate events now.
          </p>
          <ModalFooterActions
            rightActions={
              <Button type='button' onClick={onClose}>
                Done
              </Button>
            }
          />
        </div>
      </Modal>
    );
  }

  return (
    <Modal id={dialogId} isOpen={isOpen} onClose={onDialogClose} title='Stack'>
      {currentName ? (
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            {stackedCount > 1
              ? `Stacked with ${stackedCount - 1} other event${stackedCount - 1 === 1 ? '' : 's'}.`
              : 'The only itinerary in this stack so far. Stack another trip with the same name to compare them.'}
          </p>
          {groupNote}
          <div className='space-y-1.5'>
            <Label>Stack name</Label>
            <Input
              value={name}
              onChange={(changeEvent) => setName(changeEvent.target.value)}
            />
          </div>
          <div className='flex flex-wrap gap-2'>
            {canRemoveTrip && (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                disabled={isSubmitting}
                onClick={onRemove}
              >
                Take this trip out
              </Button>
            )}
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              disabled={isSubmitting}
              onClick={onUnstackAll}
            >
              Unstack all
            </Button>
          </div>
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={requestClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                disabled={
                  isSubmitting || !trimmedName || trimmedName === currentName
                }
                onClick={() => onRename(trimmedName)}
              >
                Rename
              </Button>
            }
          />
        </div>
      ) : (
        <div className='space-y-4'>
          <p className='text-muted-foreground text-sm'>
            Stack the trips of everyone heading to the same place, so the whole
            itinerary sits together and each person can flip to their own.
          </p>
          {groupNote}
          <div className='space-y-1.5'>
            <Label>{sameTypeStacks.length > 0 ? 'Add to' : 'Stack name'}</Label>
            <PickOrCreate
              label='Stack'
              options={sameTypeStacks.map((stack) => ({
                value: stack,
                label: stack,
              }))}
              choice={choice}
              newText={newName}
              newPillLabel='New stack'
              newPlaceholder='Name this stack'
              onChange={(nextChoice, nextName) => {
                setChoice(nextChoice);
                setNewName(nextName);
              }}
            />
          </div>
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={requestClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                disabled={isSubmitting || stackToJoin === ''}
                onClick={() => onStack(stackToJoin)}
              >
                Stack
              </Button>
            }
          />
        </div>
      )}
    </Modal>
  );
}

export default EventStackModal;
