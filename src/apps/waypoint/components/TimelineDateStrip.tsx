import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Archive, EyeOff, SlidersHorizontal, UserCheck } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import Drawer from '@/components/Drawer';
import { useSheetHistory } from '@/hooks/useBackHistory';
import Pill from '@/components/Pill';
import type { DayMarkTone } from '@apps/waypoint/utils/eventTodoBlock';

export interface DateStripTab {
  value: string;
  /** The pill's short words ("Thu 11"). */
  label: string;
  /** The full name of the day, for screen readers. */
  fullLabel: string;
  todoTone?: DayMarkTone;
}

export interface TimelineShowSwitch {
  key: 'mine' | 'travel' | 'archived';
  label: string;
  subtitle: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface TimelineDateStripProps {
  tabs: DateStripTab[];
  selectedTab: string;
  onSelectTab: (value: string) => void;
  switches: TimelineShowSwitch[];
  /** Shown before the options icon, outside the scroll. */
  trailing?: ReactNode;
}

const SWITCH_ICONS = {
  mine: <UserCheck className='size-4' aria-hidden='true' />,
  travel: <EyeOff className='size-4' aria-hidden='true' />,
  archived: <Archive className='size-4' aria-hidden='true' />,
};

function TimelineDateStrip({
  tabs,
  selectedTab,
  onSelectTab,
  switches,
  trailing,
}: TimelineDateStripProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () =>
    setIsOpen(false),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const [allTab, ...dayTabs] = tabs;
  const isAnyOn = switches.some((option) => option.checked);

  useEffect(() => {
    const container = scrollRef.current;
    const picked = container?.querySelector<HTMLElement>(
      '[aria-pressed="true"]',
    );
    if (!container || !picked) return;
    container.scrollTo({
      left:
        picked.offsetLeft - (container.clientWidth - picked.offsetWidth) / 2,
    });
  }, [selectedTab]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    // A plain mouse wheel only scrolls up and down, which would leave the later days out of reach.
    const onWheel = (event: WheelEvent) => {
      const canScroll = container.scrollWidth > container.clientWidth;
      if (
        !canScroll ||
        event.ctrlKey ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      )
        return;
      event.preventDefault();
      container.scrollLeft += event.deltaY;
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  const renderPill = (tab: DateStripTab) => (
    <Pill
      key={tab.value}
      isThin
      isSelected={tab.value === selectedTab}
      ariaLabel={`${tab.label === tab.fullLabel ? tab.label : `${tab.label}, ${tab.fullLabel}`}${tab.todoTone === 'warning' ? ', to-do due soon' : tab.todoTone === 'open' ? ', to-do due' : ''}`}
      onClick={() => onSelectTab(tab.value)}
    >
      {tab.label}
      {tab.todoTone !== undefined && tab.todoTone !== 'none' && (
        <span
          aria-hidden='true'
          className={join(
            'inline-block size-1.5 shrink-0 rounded-full',
            tab.todoTone === 'warning'
              ? 'dark:bg-warning bg-amber-800'
              : 'bg-current opacity-60',
          )}
        />
      )}
    </Pill>
  );

  return (
    <>
      <div className='flex items-center gap-2'>
        {renderPill(allTab)}
        <span aria-hidden='true' className='bg-border h-4 w-px shrink-0' />
        <div
          ref={scrollRef}
          role='group'
          aria-label='Days'
          className='-my-2 flex min-w-0 flex-1 [scrollbar-width:none] gap-2 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] py-2 pr-6 pl-1 [&::-webkit-scrollbar]:hidden'
        >
          {dayTabs.map(renderPill)}
        </div>
        {trailing}
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          aria-label={
            isAnyOn
              ? 'Show on the Timeline (some switches on)'
              : 'Show on the Timeline'
          }
          className="relative size-8 shrink-0 p-0 before:absolute before:-inset-1 before:content-['']"
          onClick={() => setIsOpen(true)}
        >
          <SlidersHorizontal className='size-4' aria-hidden='true' />
          {isAnyOn && (
            <span
              aria-hidden='true'
              className='bg-primary absolute top-1 right-1 size-1.5 rounded-full'
            />
          )}
        </Button>
      </div>
      <Drawer
        id={dialogId}
        isOpen={isOpen}
        onClose={onDialogClose}
        title='Show on the Timeline'
        className='md:mx-auto md:max-w-xl md:rounded-t-2xl'
      >
        <div className='space-y-3'>
          <div className='divide-border divide-y'>
            {switches.map((option) => (
              <label
                key={option.key}
                className='flex min-h-16 cursor-pointer items-center gap-3 py-3'
              >
                <span className='text-muted-foreground shrink-0'>
                  {SWITCH_ICONS[option.key]}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block text-sm font-medium'>
                    {option.label}
                  </span>
                  {option.subtitle && (
                    <span className='text-muted-foreground block text-xs'>
                      {option.subtitle}
                    </span>
                  )}
                </span>
                <AppToggle
                  checked={option.checked}
                  onCheckedChange={option.onChange}
                />
              </label>
            ))}
          </div>
          {isAnyOn && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='w-full'
              onClick={() =>
                switches.forEach(
                  (option) => option.checked && option.onChange(false),
                )
              }
            >
              Reset
            </Button>
          )}
        </div>
      </Drawer>
    </>
  );
}

export default TimelineDateStrip;
