import { useRef } from 'react';

import {
  DropdownMenu as LibraryDropdownMenu,
  type DropdownMenuItem,
  type DropdownMenuProps,
} from '@moondreamsdev/dreamer-ui/components';

import { usePopoverOpen } from '@/hooks/usePopoverOpen';
import { STEP_TIMEOUT_MS } from '@/hooks/useBackHistory';

/** Dreamer UI's DropdownMenu with a history layer. A pick steps back over the menu's own entry first and runs once it is gone, so a pick that opens a page or a record lands above the page, never on the menu's entry. */
function DropdownMenu({
  items,
  onItemSelect,
  isOpen,
  onOpenChange,
  trigger,
  ...props
}: DropdownMenuProps) {
  const pendingRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);
  const { shown, setShown, withToggle, dialogId } = usePopoverOpen({
    isOpen,
    onOpenChange,
  });

  const runPending = () => {
    const action = pendingRef.current;
    pendingRef.current = null;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setShown(false);
    if (action) window.setTimeout(action, 0);
  };

  const pick = (action: () => void) => {
    if (pendingRef.current !== null) return;
    pendingRef.current = action;
    const onPop = () => runPending();
    window.addEventListener('popstate', onPop, { once: true });
    timerRef.current = window.setTimeout(() => {
      window.removeEventListener('popstate', onPop);
      runPending();
    }, STEP_TIMEOUT_MS);
    window.history.back();
  };

  const wrap = (list: DropdownMenuItem[]): DropdownMenuItem[] =>
    list.map((item) => {
      if (item.__type === 'group') return { ...item, items: wrap(item.items) };
      if (item.__type !== 'option') return item;
      const { onClick, subItems } = item;
      return {
        ...item,
        ...(onClick ? { onClick: () => pick(onClick) } : {}),
        ...(subItems ? { subItems: wrap(subItems) } : {}),
      };
    });

  return (
    <LibraryDropdownMenu
      {...props}
      id={dialogId}
      trigger={withToggle(trigger)}
      items={wrap(items)}
      isOpen={shown}
      onOpenChange={(next) => {
        if (!next && pendingRef.current !== null) return;
        setShown(next);
      }}
      onItemSelect={
        onItemSelect ? (value) => pick(() => onItemSelect(value)) : undefined
      }
    />
  );
}

export default DropdownMenu;
