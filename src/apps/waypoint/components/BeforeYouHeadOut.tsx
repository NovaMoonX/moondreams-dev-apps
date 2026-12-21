import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Backpack,
  CloudLightning,
  CloudRain,
  House,
  Shirt,
  Sun,
  ThermometerSnowflake,
  Umbrella,
  type LucideIcon,
} from 'lucide-react';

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
import {
  getHeadsUpMoreLabel,
  HEADS_UP_SHOWN,
  type HeadsUpKind,
  type HeadsUpLine,
} from '@apps/waypoint/utils/headsUp';

const STRUCK_MS = 900;
const WARNING_INK = 'dark:text-warning text-amber-800';

const KIND_ICONS: Record<
  Exclude<HeadsUpKind, 'TODO_BEFORE_EVENT'>,
  LucideIcon
> = {
  NOT_BACK_AT_STAY: House,
  STORM: CloudLightning,
  RAIN: Umbrella,
  SHOWER: CloudRain,
  COLD: ThermometerSnowflake,
  HOT: Sun,
  ATTIRE: Shirt,
};

interface BeforeYouHeadOutProps {
  trip: TripSpace;
  currentUserId: string;
  headsUp: Pick<HeadsUp, 'lines' | 'weight' | 'window' | 'dueRows'>;
  held: HeadsUpLine[];
  onHeldChange: Dispatch<SetStateAction<HeadsUpLine[]>>;
  onOpenToDo: (itemId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onOpenWeather: (line: HeadsUpLine) => void;
}

function BeforeYouHeadOut({
  trip,
  currentUserId,
  headsUp,
  held,
  onHeldChange: setHeld,
  onOpenToDo,
  onOpenEvent,
  onOpenWeather,
}: BeforeYouHeadOutProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const timers = useRef(new Map<string, number>());
  const { lines, weight, window: span } = headsUp;

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  if (weight === null || span === null) {
    return null;
  }

  const shown = [
    ...held.filter((line) => !lines.some((live) => live.key === line.key)),
    ...lines,
  ];
  const heldKeys = new Set(held.map((line) => line.key));
  const toDoCount = lines.filter(
    (line) => line.kind === 'TODO_BEFORE_EVENT',
  ).length;
  const isWarning = weight.tone === 'WARNING';
  const isMuted = weight.tone === 'MUTED';
  const moreLabel = getHeadsUpMoreLabel(shown);
  const canEditAll = canEditExistingItem(trip, currentUserId);
  const mayTick = (line: HeadsUpLine) => {
    const row = headsUp.dueRows.find(({ item }) => item.id === line.todoId);
    return (
      canEditAll || (row?.item.assignedToUids.includes(currentUserId) ?? false)
    );
  };

  const setDone = (itemId: string, isCompleted: boolean) =>
    dispatch(
      toggleChecklistItem({
        tripId: trip.id,
        itemId,
        uid: currentUserId,
        isCompleted,
        isPrivate: false,
      }),
    ).unwrap();

  const release = (key: string) => {
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    setHeld((current) => current.filter((line) => line.key !== key));
  };

  const handleTick = (line: HeadsUpLine) => {
    const itemId = line.todoId;
    if (itemId === null) {
      return;
    }
    setHeld((current) => [...current, line]);
    timers.current.set(
      line.key,
      window.setTimeout(() => release(line.key), STRUCK_MS),
    );
    addToast({
      title: 'Done',
      description: line.title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () =>
          void setDone(itemId, false).catch((error) =>
            addToast({
              title: 'Unable to undo that',
              description: getErrorMessage(error, 'Please try again.'),
              type: 'error',
            }),
          ),
      },
    });
    void setDone(itemId, true).catch((error) => {
      release(line.key);
      addToast({
        title: 'Unable to update this to-do',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    });
  };

  const openLine = (line: HeadsUpLine) => {
    if (line.todoId !== null) {
      onOpenToDo(line.todoId);
      return;
    }
    if (
      line.kind === 'COLD' ||
      line.kind === 'HOT' ||
      line.kind === 'ATTIRE' ||
      line.kind === 'NOT_BACK_AT_STAY'
    ) {
      if (line.eventId !== null) {
        onOpenEvent(line.eventId);
      }
      return;
    }
    onOpenWeather(line);
  };

  const isToned = !isMuted;
  const detailInk = isToned ? 'text-foreground/70' : 'text-muted-foreground';

  const renderLine = (line: HeadsUpLine, fromSheet = false) => {
    const isStruck = heldKeys.has(line.key);
    const isSlim = isMuted && !fromSheet;
    const lead = join('flex shrink-0 justify-center', isSlim ? 'w-5' : 'w-10');
    const open = () => {
      setIsMoreOpen(false);
      openLine(line);
    };
    if (line.kind === 'TODO_BEFORE_EVENT') {
      return (
        <li key={line.key} className='flex min-h-14 items-center gap-3'>
          <span className={lead}>
            <AppCheckbox
              checked={isStruck}
              disabled={isStruck || !mayTick(line)}
              tone='warning'
              aria-label={`Mark ${line.title} done`}
              onCheckedChange={(checked) => checked && handleTick(line)}
            />
          </span>
          <Button
            type='button'
            variant='tertiary'
            onClick={open}
            className='h-auto min-w-0 flex-1 justify-start rounded-lg px-0! py-2 text-left'
          >
            <span className='min-w-0'>
              <span
                className={join(
                  'line-clamp-2 text-sm font-medium text-pretty',
                  isStruck && 'text-muted-foreground line-through',
                )}
              >
                {line.title}
              </span>
              {line.detail && (
                <span
                  className={join(
                    'block truncate text-xs',
                    isStruck ? 'text-muted-foreground' : WARNING_INK,
                  )}
                >
                  {line.detail}
                </span>
              )}
            </span>
          </Button>
        </li>
      );
    }
    const Icon = KIND_ICONS[line.kind];
    const ink = line.isUrgent ? WARNING_INK : 'text-muted-foreground';
    return (
      <li key={line.key}>
        <Button
          type='button'
          variant='tertiary'
          onClick={open}
          className='h-auto min-h-14 w-full justify-start gap-3 rounded-lg px-0! py-2 text-left'
        >
          <span aria-hidden className={lead}>
            {isSlim ? (
              <Icon className={join('h-4 w-4', ink)} />
            ) : (
              <span
                className={join(
                  'flex h-7 w-7 items-center justify-center rounded-lg',
                  fromSheet ? 'bg-muted' : 'bg-background',
                  ink,
                )}
              >
                <Icon className='h-4 w-4' />
              </span>
            )}
          </span>
          <span className='min-w-0'>
            <span
              className={join(
                'line-clamp-2 text-sm font-medium text-pretty',
                line.isUrgent && WARNING_INK,
              )}
            >
              {line.title}
            </span>
            {line.detail && (
              <span
                className={join(
                  'block truncate text-xs',
                  fromSheet ? 'text-muted-foreground' : detailInk,
                )}
              >
                {line.detail}
              </span>
            )}
          </span>
        </Button>
      </li>
    );
  };

  const title = span.isTomorrow ? 'For tomorrow' : 'Before you head out';
  const help = (
    <HelpTip title={title}>
      Your own plans, the to-dos due before them, what to wear to them and the
      hourly forecast while you&apos;re out. Other to-dos stay in For you.
      Worked out on your phone, no AI.
    </HelpTip>
  );

  return (
    <section
      aria-label={title}
      className={join(
        'transition-colors duration-[240ms]',
        isMuted ? 'bg-muted rounded-2xl p-4' : 'rounded-[20px] p-5',
        isWarning &&
          'bg-(--waypoint-warning-tint) ring-1 ring-(--waypoint-warning-edge) ring-inset',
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
          <h3
            className={join(
              'font-semibold',
              isMuted ? 'text-base' : 'text-base leading-6 min-[360px]:text-lg',
            )}
          >
            {title}
          </h3>
          {toDoCount > 0 && (
            <p
              className={join(
                'text-sm font-medium',
                isMuted ? 'text-muted-foreground' : WARNING_INK,
              )}
            >
              {toDoCount} to do first
            </p>
          )}
        </div>
        {help}
      </div>
      <ul className='mt-2'>
        {shown.slice(0, HEADS_UP_SHOWN).map((line) => renderLine(line))}
      </ul>
      {moreLabel && (
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          onClick={() => setIsMoreOpen(true)}
          className={join(
            'mt-1 h-10 px-0! text-sm font-medium',
            isMuted ? 'ml-8' : 'ml-13',
          )}
        >
          {moreLabel}
        </Button>
      )}
      <DetailSheet
        isOpen={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        title={title}
      >
        <ul>{shown.map((line) => renderLine(line, true))}</ul>
      </DetailSheet>
    </section>
  );
}

export default BeforeYouHeadOut;
