import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import Popover from '@/components/Popover';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Eye } from 'lucide-react';

import Drawer from '@/components/Drawer';
import AppToggle from '@/components/AppToggle';
import HeaderIconButton from '@/components/HeaderIconButton';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const SHORT_SCREEN_MAX_HEIGHT = 599;

interface ViewOptionSwitchProps {
  label: string;
  /** One quiet line under the label, for what the switch leaves out or why it can't be used. */
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  isDisabled?: boolean;
}

/** One show/hide row of a `ViewOptions` panel: the label and its switch, which takes effect at once. */
export function ViewOptionSwitch({
  label,
  description,
  checked,
  onCheckedChange,
  isDisabled = false,
}: ViewOptionSwitchProps) {
  return (
    <label className='flex items-start justify-between gap-4 py-3'>
      <span className='min-w-0'>
        <span
          className={join(
            'block text-sm font-medium',
            isDisabled && 'opacity-60',
          )}
        >
          {label}
        </span>
        {description && (
          <span className='text-muted-foreground block text-xs'>
            {description}
          </span>
        )}
      </span>
      <AppToggle
        aria-label={label}
        checked={checked}
        disabled={isDisabled}
        onCheckedChange={onCheckedChange}
        className={join('mt-0.5 shrink-0', isDisabled && 'opacity-60')}
      />
    </label>
  );
}

interface ViewOptionsProps {
  /** Names the button and the sheet it opens. */
  label?: string;
  /** Options that differ from their defaults: tints the button and offers "Reset". */
  customizedCount?: number;
  onReset?: () => void;
  className?: string;
  /** The shared 28px header icon (`HeaderIconButton`, a 40px tap area) for a header's action cluster, instead of the round button that sits beside a search field. */
  isQuiet?: boolean;
  /** The options: `ViewOptionSwitch` rows and the like. */
  children: ReactNode;
}

/** An icon button beside a list's search field that opens how the list's rows look: a drawer on phones and on a short landscape screen, a popover from `sm` up. */
function ViewOptions({
  label = 'View options',
  customizedCount = 0,
  onReset,
  className,
  isQuiet = false,
  children,
}: ViewOptionsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { isBelow } = useMediaQuery();
  const isShort = useIsShortScreen(SHORT_SCREEN_MAX_HEIGHT);
  const isDrawer = isBelow('sm') || (isShort && isBelow('lg'));
  const isCustomized = customizedCount > 0;
  const { dialogId, onDialogClose } = useSheetHistory(isOpen && isDrawer, () =>
    setIsOpen(false),
  );

  const trigger = isQuiet ? (
    <HeaderIconButton
      icon={<Eye className='h-4 w-4' aria-hidden='true' />}
      label={label}
      isHighlighted={isCustomized}
      isExpanded={isOpen}
      onClick={() => setIsOpen((open) => !open)}
    />
  ) : (
    <Button
      type='button'
      variant='secondary'
      rounded='full'
      aria-label={label}
      aria-expanded={isOpen}
      className={join(
        'h-12 w-12 shrink-0 p-0 max-[359px]:h-10 max-[359px]:w-10',
        isCustomized && 'bg-accent!',
        className,
      )}
      onClick={() => setIsOpen((open) => !open)}
    >
      <Eye className='h-5 w-5' aria-hidden='true' />
    </Button>
  );

  const resetButton = isCustomized && onReset && (
    <Button
      type='button'
      variant='secondary'
      className='h-11'
      onClick={onReset}
    >
      Reset
    </Button>
  );

  if (isDrawer) {
    return (
      <>
        {trigger}
        <Drawer
          id={dialogId}
          isOpen={isOpen}
          onClose={onDialogClose}
          title={label}
          showCloseButton
          footer={
            <div className='flex items-center gap-2 px-4 pb-4'>
              {resetButton}
              <Button
                type='button'
                className='h-11 min-w-0 flex-1'
                onClick={() => setIsOpen(false)}
              >
                Done
              </Button>
            </div>
          }
        >
          <div
            className={join(
              'pb-4',
              isBelow('sm')
                ? 'space-y-4'
                : 'grid grid-cols-2 items-start gap-x-8 gap-y-4',
            )}
          >
            {children}
          </div>
        </Drawer>
      </>
    );
  }

  return (
    <Popover
      trigger={trigger}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      placement='bottom'
      alignment='end'
      className='w-80 p-4'
    >
      {isOpen && (
        <div className='space-y-4'>
          {children}
          {resetButton && (
            <div className='border-border border-t pt-3'>{resetButton}</div>
          )}
        </div>
      )}
    </Popover>
  );
}

export default ViewOptions;
