import {
  DropdownMenu as LibraryDropdownMenu,
  type DropdownMenuItem,
  type DropdownMenuProps,
} from '@moondreamsdev/dreamer-ui/components';

import { usePopoverOpen } from '@/hooks/usePopoverOpen';
import { keepPushOffClosedLayer } from '@/hooks/useBackHistory';

/** Dreamer UI's DropdownMenu with a history layer. A pick runs in the tap and the menu closes; an address it pushes on top of the menu's entry is cleared of the menu's mark, so Back from the new page steps over the menu's closed entry to the page. */
function DropdownMenu({
  items,
  onItemSelect,
  isOpen,
  onOpenChange,
  trigger,
  ...props
}: DropdownMenuProps) {
  const { shown, setShown, withToggle, dialogId } = usePopoverOpen({
    isOpen,
    onOpenChange,
  });

  // Runs inside the tap, so a pick that opens a file picker or copies keeps the browser's go-ahead.
  const pick = (action: () => void) => {
    const before = {
      key: (window.history.state as { backLayerKey?: unknown } | null)
        ?.backLayerKey,
      length: window.history.length,
    };
    action();
    setShown(false);
    keepPushOffClosedLayer(before.key, before.length);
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
      onOpenChange={setShown}
      onItemSelect={
        onItemSelect ? (value) => pick(() => onItemSelect(value)) : undefined
      }
    />
  );
}

export default DropdownMenu;
