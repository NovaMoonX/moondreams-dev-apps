import {
  Popover as LibraryPopover,
  type PopoverProps,
} from '@moondreamsdev/dreamer-ui/components';

import { usePopoverOpen } from '@/hooks/usePopoverOpen';

/** Dreamer UI's Popover with a history layer: Back closes it before the page under it. */
function Popover({
  isOpen,
  onOpenChange,
  hoverable,
  trigger,
  ...props
}: PopoverProps) {
  const { shown, setShown, withToggle, dialogId } = usePopoverOpen({
    isOpen,
    onOpenChange,
    hoverable,
    closeOnTriggerClick: props.closeOnTriggerClick,
  });
  return (
    <LibraryPopover
      {...props}
      id={dialogId}
      trigger={withToggle(trigger)}
      hoverable={hoverable}
      isOpen={shown}
      onOpenChange={setShown}
    />
  );
}

export default Popover;
