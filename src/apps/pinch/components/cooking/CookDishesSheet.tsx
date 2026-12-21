import {
  Button,
  DropdownMenuFactories,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CheckCheck, Plus, X } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import EllipsisDropdown from '@/components/EllipsisDropdown';
import LockedButton from '@/components/LockedButton';
import TickMark from '@/components/TickMark';
import { useNow } from '@/hooks/useNow';
import { formatClock } from '@/utils/durationUtils';
import { COOK_DISH_CAP_LINE } from '@apps/pinch/constants';
import {
  getRemainingMs,
  type CookTimer,
} from '@apps/pinch/hooks/useCookTimers';

export interface CookSheetDish {
  id: string;
  title: string;
  status: string;
  isFinished: boolean;
  isGathering: boolean;
}

interface CookDishesSheetProps {
  dishes: CookSheetDish[];
  /** The dish on screen, marked in its row. */
  shownId: string;
  timers: CookTimer[];
  onClose: () => void;
  onShow: (id: string) => void;
  onTakeOff: ((id: string) => void) | null;
  onAdd: () => void;
  isAtCap: boolean;
  onFinishAll: (() => void) | null;
  onEnd: () => void;
}

const { option } = DropdownMenuFactories;

/** The soonest of a dish's timers that is ringing or running, as the line under its name; null when it has none. */
const getTimerLine = (timers: CookTimer[], now: number) => {
  if (timers.some((timer) => timer.status === 'done')) return "Time's up";
  const left = timers.flatMap((timer) =>
    timer.status === 'running' ? [getRemainingMs(timer, now)] : [],
  );
  return left.length === 0 ? null : `${formatClock(Math.min(...left))} left`;
};

function CookDishesSheet({
  dishes,
  shownId,
  timers,
  onClose,
  onShow,
  onTakeOff,
  onAdd,
  isAtCap,
  onFinishAll,
  onEnd,
}: CookDishesSheetProps) {
  const now = useNow(1000);

  return (
    <DetailSheet isOpen onClose={onClose} title="What's cooking">
      <div className='space-y-4'>
        <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
          {dishes.map((dish) => {
            const timerLine = getTimerLine(
              timers.filter((timer) => timer.recipeId === dish.id),
              now,
            );
            return (
              <li key={dish.id} className='flex items-center'>
                <Button
                  type='button'
                  variant='tertiary'
                  size='stripped'
                  rounded='none'
                  className='text-foreground! hover:bg-muted flex min-h-14 min-w-0 flex-1 items-center justify-start gap-3 px-4 py-2 text-left font-normal whitespace-normal'
                  aria-current={dish.id === shownId ? 'true' : undefined}
                  onClick={() => onShow(dish.id)}
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-base font-medium'>
                      {dish.title}
                    </span>
                    <span className='text-muted-foreground flex items-center gap-1.5 text-xs'>
                      {dish.isFinished && <TickMark variant='soft' />}
                      <span>
                        {dish.isFinished
                          ? 'Cooked'
                          : dish.isGathering
                            ? 'Getting ingredients out'
                            : dish.status}
                        {dish.id === shownId && ' · On screen'}
                      </span>
                    </span>
                  </span>
                  {timerLine !== null && !dish.isFinished && (
                    <span
                      className={join(
                        'shrink-0 text-xs font-medium whitespace-nowrap',
                        timerLine === "Time's up"
                          ? 'text-primary'
                          : 'text-muted-foreground',
                      )}
                    >
                      {timerLine}
                    </span>
                  )}
                </Button>
                {onTakeOff !== null && !dish.isFinished && (
                  <EllipsisDropdown
                    variant='tertiary'
                    className='mr-2 size-10 shrink-0'
                    ariaLabel={`Actions for ${dish.title}`}
                    items={[
                      option({
                        label: `Take ${dish.title} off`,
                        value: 'take-off',
                      }),
                    ]}
                    onItemSelect={() => onTakeOff(dish.id)}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {isAtCap ? (
          <LockedButton
            label='Add a dish'
            title='Six dishes at once'
            className='h-10 w-full rounded-xl border border-dashed text-sm font-normal'
          >
            <p>{COOK_DISH_CAP_LINE} Finish one to add another.</p>
          </LockedButton>
        ) : (
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Plus />}
              label='Add a dish'
              subtitle='Cook another one alongside.'
              onClick={onAdd}
            />
          </ActionGroup>
        )}
        {onFinishAll !== null && (
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              icon={<CheckCheck />}
              label='Finish all'
              subtitle='Every dish is on its last step.'
              onClick={onFinishAll}
            />
          </ActionGroup>
        )}
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            isDestructive
            icon={<X />}
            label='End this cook'
            subtitle='Stops every timer. Nothing is marked as cooked.'
            onClick={onEnd}
          />
        </ActionGroup>
      </div>
    </DetailSheet>
  );
}

export default CookDishesSheet;
