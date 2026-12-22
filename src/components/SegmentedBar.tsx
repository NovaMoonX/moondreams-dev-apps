import { useCallback, useRef, useState, type FocusEvent } from 'react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { DOUGHNUT_SLOT_FILL_CLASSES } from '@/components/doughnutPalette';
import ShowMoreButton from '@/components/ShowMoreButton';

export interface SegmentedBarPart {
  id: string;
  label: string;
  value: number;
  /** A slot in the shared palette; `null` is the muted colour of "the rest". */
  colourIndex: number | null;
  /** A part the whole can't account for: fainter than "the rest", so the two never look alike. */
  isFaint?: boolean;
  /** Not in the bar yet (money that has not arrived): a chip with no segment, listed after the parts that are drawn, with a hollow dot. */
  isOffBar?: boolean;
}

interface SegmentedBarProps {
  parts: SegmentedBarPart[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Sizes are private: no bar is drawn to scale, only equal name chips in the order given. */
  isHidden?: boolean;
  ariaLabel: string;
  /** A thin bar with no legend and no taps, for the preview on a door. */
  isCompact?: boolean;
}

const getFill = (colourIndex: number | null, isFaint = false) =>
  isFaint
    ? 'bg-muted-foreground/15 ring-muted-foreground/40 ring-1 ring-inset'
    : colourIndex === null
      ? 'bg-muted-foreground/40'
      : DOUGHNUT_SLOT_FILL_CLASSES[
          colourIndex % DOUGHNUT_SLOT_FILL_CLASSES.length
        ];

const SHOW_ALL = 'Show all';
const SHOW_FEWER = 'Show fewer';

const isBelowFold = (chip: Element, list: HTMLElement) =>
  chip.getBoundingClientRect().bottom -
    list.getBoundingClientRect().top +
    list.scrollTop >
  list.clientHeight + 1;

const useChipFold = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const stopWatching = useRef<(() => void) | null>(null);
  const listRef = useCallback((list: HTMLUListElement | null) => {
    stopWatching.current?.();
    stopWatching.current = null;
    if (list === null) return;
    const measure = () =>
      setIsOverflowing(
        Array.from(list.children).some((chip) => isBelowFold(chip, list)),
      );
    // A folded list is the same height whether a third line exists or not, so chip changes are watched too.
    const resizes = new ResizeObserver(measure);
    const edits = new MutationObserver(measure);
    measure();
    resizes.observe(list);
    edits.observe(list, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    stopWatching.current = () => {
      resizes.disconnect();
      edits.disconnect();
    };
  }, []);
  const openOnHiddenFocus = (event: FocusEvent<HTMLUListElement>) => {
    const chip = (event.target as HTMLElement).closest('li');
    if (chip !== null && isBelowFold(chip, event.currentTarget))
      setIsOpen(true);
  };
  return { isOpen, setIsOpen, isOverflowing, listRef, openOnHiddenFocus };
};

/** Parts of a whole as one tappable bar the width of the whole, with a chip per part under it, held to two lines with a Show all row when they would wrap further; a part below zero is not drawn in the bar and keeps an outlined chip of its own after the rest, so the bar never hides that the parts above zero add up to more than the whole. */
function SegmentedBar({
  parts,
  selectedId = null,
  onSelect,
  isHidden = false,
  ariaLabel,
  isCompact = false,
}: SegmentedBarProps) {
  const drawn = parts.filter((part) => part.value > 0);
  const offBar = parts.filter((part) => part.value === 0 && part.isOffBar);
  const below = parts.filter((part) => part.value < 0);
  const toggle = (id: string) => onSelect?.(selectedId === id ? null : id);
  const fold = useChipFold();

  if (isCompact) {
    return (
      <span
        className='flex h-1.5 w-full gap-0.5'
        role='img'
        aria-label={ariaLabel}
      >
        {drawn.map((part) => (
          <span
            key={part.id}
            className={join(
              'min-w-1 rounded-full',
              getFill(part.colourIndex, part.isFaint),
            )}
            style={{ flexGrow: part.value, flexBasis: 0 }}
          />
        ))}
      </span>
    );
  }

  const chips = (isEqual: boolean) => (
    <div className='space-y-1'>
      <ul
        ref={fold.listRef}
        onFocus={fold.openOnHiddenFocus}
        className={join(
          isEqual ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap gap-1.5',
          '-my-[5px] py-[5px]',
          !fold.isOpen &&
            (isEqual
              ? 'max-h-[5.125rem] overflow-hidden'
              : 'max-h-20 overflow-hidden'),
        )}
      >
        {(isEqual ? parts : [...drawn, ...offBar, ...below]).map((part) => {
          const isSelected = selectedId === part.id;
          const isBelow = !isEqual && part.value < 0;
          const isOff = !isEqual && part.value === 0 && part.isOffBar === true;
          return (
            <li key={part.id} className='min-w-0'>
              <Button
                type='button'
                variant='tertiary'
                size='stripped'
                rounded='full'
                aria-pressed={isSelected}
                onClick={() => toggle(part.id)}
                className={join(
                  'text-foreground! relative flex min-h-8 max-w-full items-center gap-1.5 border px-2.5 py-1 text-left text-[13px] font-normal after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-[""]',
                  isEqual && 'w-full',
                  isSelected
                    ? 'bg-accent border-foreground/30'
                    : 'border-border bg-card',
                )}
              >
                <span
                  className={join(
                    'size-2.5 shrink-0 rounded-full',
                    isBelow && 'border-destructive border-[1.5px]',
                    isOff && 'border-muted-foreground border-[1.5px]',
                    !isBelow &&
                      !isOff &&
                      getFill(part.colourIndex, part.isFaint),
                  )}
                  aria-hidden='true'
                />
                <span className='min-w-0 truncate'>{part.label}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      {(fold.isOverflowing || fold.isOpen) && (
        <ShowMoreButton
          isOpen={fold.isOpen}
          onClick={() => fold.setIsOpen(!fold.isOpen)}
        >
          {fold.isOpen ? SHOW_FEWER : SHOW_ALL}
        </ShowMoreButton>
      )}
    </div>
  );

  if (isHidden) {
    return (
      <div role='group' aria-label={ariaLabel}>
        {chips(true)}
      </div>
    );
  }

  return (
    <div className='space-y-3' role='group' aria-label={ariaLabel}>
      {drawn.length > 0 && (
        <div className='flex h-3.5 w-full gap-0.5'>
          {drawn.map((part) => (
            <Button
              key={part.id}
              type='button'
              variant='tertiary'
              size='stripped'
              rounded='full'
              aria-label={part.label}
              aria-pressed={selectedId === part.id}
              onClick={() => toggle(part.id)}
              className={join(
                'relative h-3.5 min-w-1 p-0 after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-[""]',
                getFill(part.colourIndex, part.isFaint),
                selectedId !== null && selectedId !== part.id && 'opacity-40',
              )}
              style={{ flexGrow: part.value, flexBasis: 0 }}
            />
          ))}
        </div>
      )}
      {chips(false)}
    </div>
  );
}

export default SegmentedBar;
