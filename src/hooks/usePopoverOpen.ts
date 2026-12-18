import {
  cloneElement,
  useState,
  type MouseEvent,
  type ReactElement,
} from 'react';

import type { PopoverProps } from '@moondreamsdev/dreamer-ui/components';

import { useSheetHistory } from '@/hooks/useBackHistory';

/** Open state that Back closes, kept by the caller (`isOpen`) or here. A hover preview takes no history entry, since hovering would pile them up; on a phone a preview is drawn as a sheet with its own layer. */
export function usePopoverOpen({
  isOpen,
  onOpenChange,
  hoverable = false,
  closeOnTriggerClick = true,
}: Pick<
  PopoverProps,
  'isOpen' | 'onOpenChange' | 'hoverable' | 'closeOnTriggerClick'
>) {
  const [ownOpen, setOwnOpen] = useState(false);
  const isControlled = isOpen !== undefined;
  const shown = isControlled ? isOpen : ownOpen;
  const setShown = (next: boolean) => {
    if (!isControlled) setOwnOpen(next);
    onOpenChange?.(next);
  };
  // A hover preview and a popover held open with no way to close it (a tooltip) take no entry: Back could not close them.
  const canClose = !isControlled || onOpenChange !== undefined;
  const { dialogId } = useSheetHistory(shown && canClose && !hoverable, () =>
    setShown(false),
  );
  // Dreamer UI leaves a held-open popover's trigger to its caller, so a trigger this wrapper owns toggles it here.
  const withToggle = (trigger: ReactElement) => {
    if (isControlled || hoverable) return trigger;
    const own = trigger.props as { onClick?: (event: MouseEvent) => void };
    const result = cloneElement(trigger as ReactElement<typeof own>, {
      onClick: (event: MouseEvent) => {
        own.onClick?.(event);
        if (event.defaultPrevented) return;
        if (shown && !closeOnTriggerClick) return;
        setShown(!shown);
      },
    });
    return result;
  };
  const result = { shown, setShown, withToggle, dialogId };
  return result;
}
