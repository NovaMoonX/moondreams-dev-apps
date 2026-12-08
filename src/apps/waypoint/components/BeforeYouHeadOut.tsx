import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Backpack, CloudLightning, CloudRain, Sun, ThermometerSnowflake, Umbrella, type LucideIcon } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DetailSheet from '@/components/DetailSheet';
import HelpTip from '@/components/HelpTip';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';

import type { HeadsUp } from '@apps/waypoint/hooks/useHeadsUp';
import { toggleChecklistItem } from '@apps/waypoint/store/actions/checklistActions';
import type { TripSpace } from '@apps/waypoint/types';
import { canEditExistingItem } from '@apps/waypoint/utils/roleGuards';
import { getHeadsUpMoreLabel, HEADS_UP_SHOWN, type HeadsUpKind, type HeadsUpLine } from '@apps/waypoint/utils/headsUp';

const STRUCK_MS = 900;
const WARNING_INK = 'dark:text-warning text-amber-800';

const KIND_ICONS: Record<Exclude<HeadsUpKind, 'TODO_BEFORE_EVENT'>, LucideIcon> = {
  STORM: CloudLightning,
  RAIN: Umbrella,
  SHOWER: CloudRain,
  COLD: ThermometerSnowflake,
  HOT: Sun,
};

interface BeforeYouHeadOutProps {
  trip: TripSpace;
  currentUserId: string;
  headsUp: Pick<HeadsUp, 'lines' | 'weight' | 'window' | 'dueRows'>;
  onOpenToDo: (itemId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onOpenWeather: () => void;
}

/** What not to forget before leaving for the next thing: the viewer's to-dos due before an event, rain and temperature, toned by how much can't wait. */
function BeforeYouHeadOut({ trip, currentUserId, headsUp, onOpenToDo, onOpenEvent, onOpenWeather }: BeforeYouHeadOutProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [held, setHeld] = useState<HeadsUpLine[]>([]);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const { lines, weight, window } = headsUp;

  if (weight === null || window === null) {
    return null;
  }

  const shown = [...held.filter((line) => !lines.some((live) => live.key === line.key)), ...lines];
  const heldKeys = new Set(held.map((line) => line.key));
  const toDoCount = lines.filter((line) => line.kind === 'TODO_BEFORE_EVENT').length;
  const isWarning = weight.tone === 'WARNING';
  const isMuted = weight.tone === 'MUTED';
  const moreLabel = getHeadsUpMoreLabel(shown);
  const canEditAll = canEditExistingItem(trip, currentUserId);
  const mayTick = (line: HeadsUpLine) => {
    const row = headsUp.dueRows.find(({ item }) => item.id === line.todoId);
    return canEditAll || (row?.item.assignedToUids.includes(currentUserId) ?? false);
  };

  const setDone = (itemId: string, isCompleted: boolean) =>
    dispatch(toggleChecklistItem({ tripId: trip.id, itemId, uid: currentUserId, isCompleted, isPrivate: false })).unwrap();

  const release = (key: string) => setHeld((current) => current.filter((line) => line.key !== key));

  const handleTick = (line: HeadsUpLine) => {
    const itemId = line.todoId;
    if (itemId === null) {
      return;
    }
    setHeld((current) => [...current, line]);
    void setDone(itemId, true)
      .then(() => {
        setTimeout(() => release(line.key), STRUCK_MS);
        addToast({
          title: 'Done',
          description: line.title,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () =>
              void setDone(itemId, false).catch((error) =>
                addToast({ title: 'Unable to undo that', description: getErrorMessage(error, 'Please try again.'), type: 'error' }),
              ),
          },
        });
      })
      .catch((error) => {
        release(line.key);
        addToast({ title: 'Unable to update this to-do', description: getErrorMessage(error, 'Please try again.'), type: 'error' });
      });
  };

  const openLine = (line: HeadsUpLine) => {
    if (line.todoId !== null) {
      onOpenToDo(line.todoId);
      return;
    }
    if (line.kind === 'COLD' || line.kind === 'HOT') {
      if (line.eventId !== null) {
        onOpenEvent(line.eventId);
      }
      return;
    }
    onOpenWeather();
  };

  const renderLine = (line: HeadsUpLine, fromSheet = false) => {
    const isStruck = heldKeys.has(line.key);
    const open = () => {
      setIsMoreOpen(false);
      openLine(line);
    };
    if (line.kind === 'TODO_BEFORE_EVENT') {
      return (
        <li key={line.key} className='flex min-h-14 items-center gap-1'>
          <AppCheckbox
            checked={isStruck}
            disabled={isStruck || !mayTick(line)}
            tone='warning'
            aria-label={`Mark ${line.title} done`}
            onCheckedChange={(checked) => checked && handleTick(line)}
          />
          <Button
            type='button'
            variant='tertiary'
            onClick={open}
            className='h-auto min-w-0 flex-1 justify-start rounded-lg px-2 py-2 text-left'
          >
            <span className='min-w-0'>
              <span className={join('line-clamp-2 text-sm font-medium', isStruck && 'text-muted-foreground line-through')}>
                {line.title}
              </span>
              {line.detail && (
                <span className={join('block truncate text-xs', isStruck ? 'text-muted-foreground' : WARNING_INK)}>
                  {line.detail}
                </span>
              )}
            </span>
          </Button>
        </li>
      );
    }
    const Icon = KIND_ICONS[line.kind];
    return (
      <li key={line.key}>
        <Button
          type='button'
          variant='tertiary'
          onClick={open}
          className='h-auto min-h-14 w-full justify-start gap-1 rounded-lg px-0 py-2 text-left'
        >
          <span aria-hidden className='flex w-10 shrink-0 justify-center'>
            <span
              className={join(
                'flex h-7 w-7 items-center justify-center rounded-lg',
                fromSheet ? 'bg-muted' : 'bg-background',
                line.isUrgent ? WARNING_INK : 'text-muted-foreground',
              )}
            >
              <Icon className='h-4 w-4' />
            </span>
          </span>
          <span className='min-w-0 px-2'>
            <span className={join('line-clamp-2 text-sm font-medium', line.isUrgent && WARNING_INK)}>{line.title}</span>
            {line.detail && <span className='text-muted-foreground block truncate text-xs'>{line.detail}</span>}
          </span>
        </Button>
      </li>
    );
  };

  const title = window.isTomorrow ? 'For tomorrow' : 'Before you head out';
  const meta = toDoCount > 0 ? `${toDoCount} to do first` : 'Nothing left to do';
  const help = (
    <HelpTip title={title}>
      From the hourly forecast and the to-dos due before your events. Worked out on your phone, no AI.
    </HelpTip>
  );

  return (
    <section
      aria-label={title}
      className={join(
        'transition-colors duration-[240ms]',
        isMuted ? 'bg-muted rounded-2xl p-4' : 'rounded-[20px] p-5',
        isWarning && 'bg-(--waypoint-warning-tint) ring-1 ring-(--waypoint-warning-edge) ring-inset',
        weight.tone === 'SECONDARY' && 'bg-secondary text-secondary-foreground',
      )}
    >
      <div className='flex items-center gap-3'>
        {!isMuted && (
          <span
            aria-hidden
            className={join(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
              isWarning ? `bg-amber-500/15 ${WARNING_INK}` : 'bg-background/70',
            )}
          >
            <Backpack className='h-5 w-5' />
          </span>
        )}
        <div className='min-w-0 flex-1'>
          <h3 className={join('font-semibold', isMuted ? 'text-base' : 'text-lg leading-6')}>{title}</h3>
          <p
            className={join(
              'text-sm font-medium',
              toDoCount > 0 && !isMuted ? WARNING_INK : isMuted ? 'text-muted-foreground' : 'text-secondary-foreground',
            )}
          >
            {meta}
          </p>
        </div>
        {help}
      </div>
      <ul className='mt-2'>{shown.slice(0, HEADS_UP_SHOWN).map((line) => renderLine(line))}</ul>
      {moreLabel && (
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          onClick={() => setIsMoreOpen(true)}
          className='mt-1 h-10 px-2 text-sm font-medium'
        >
          {moreLabel}
        </Button>
      )}
      <DetailSheet isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} title={title}>
        <ul>{shown.map((line) => renderLine(line, true))}</ul>
      </DetailSheet>
    </section>
  );
}

export default BeforeYouHeadOut;
