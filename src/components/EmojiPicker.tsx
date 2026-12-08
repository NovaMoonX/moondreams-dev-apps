import { useLayoutEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import Pill from '@/components/Pill';
import { PillRow } from '@/components/PillGroup';
import SectionDivider from '@/components/SectionDivider';

export interface EmojiCategory {
  id: string;
  label: string;
  emojis: readonly string[];
}

interface EmojiPickerProps {
  categories: readonly EmojiCategory[];
  /** Offered first, with no heading; the row is left out when empty. */
  suggested: readonly string[];
  value: string | null;
  /** The section the list opens on. */
  initialCategoryId: string;
  onPick: (emoji: string) => void;
}

/** A curated set of emoji to choose from: thin pills that jump to each category, an optional suggested row first, and a grid of 44px cells under each heading. */
function EmojiPicker({
  categories,
  suggested,
  value,
  initialCategoryId,
  onPick,
}: EmojiPickerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState(initialCategoryId);

  const jumpTo = (id: string, behavior: ScrollBehavior) => {
    const scroller = scrollerRef.current;
    const section = scroller?.querySelector<HTMLElement>(
      `[data-category="${id}"]`,
    );
    if (!scroller || !section) return;
    if (scroller.scrollHeight > scroller.clientHeight) {
      scroller.scrollTo({ top: section.offsetTop, behavior });
    } else if (behavior !== 'instant') {
      section.scrollIntoView({ block: 'start', behavior });
    }
  };

  useLayoutEffect(() => {
    jumpTo(initialCategoryId, 'instant');
  }, [initialCategoryId]);

  const renderGrid = (emojis: readonly string[]) => (
    <div className='grid grid-cols-[repeat(auto-fill,44px)] justify-between gap-1'>
      {emojis.map((emoji) => (
        <Button
          key={emoji}
          type='button'
          variant='tertiary'
          aria-label={emoji}
          aria-pressed={emoji === value}
          onClick={() => onPick(emoji)}
          className={join(
            'h-11! w-11! min-w-0! rounded-xl! p-0!',
            emoji === value && 'ring-primary ring-2 ring-inset',
          )}
        >
          <span aria-hidden='true' className='text-[22px] leading-none'>
            {emoji}
          </span>
        </Button>
      ))}
    </div>
  );

  return (
    <div className='flex flex-col gap-3'>
      <PillRow label='Jump to a category' isThin isScrolling>
        {categories.map(({ id, label }) => (
          <Pill
            key={id}
            isThin
            isSelected={id === activeId}
            onClick={() => {
              setActiveId(id);
              jumpTo(id, 'smooth');
            }}
          >
            {label}
          </Pill>
        ))}
      </PillRow>
      <div
        ref={scrollerRef}
        className='relative flex flex-col gap-4 overflow-y-auto [@media(min-height:600px)]:max-h-[min(22rem,45dvh)]'
      >
        {suggested.length > 0 && renderGrid(suggested)}
        {categories.map(({ id, label, emojis }) => (
          <div key={id} data-category={id} className='flex flex-col gap-2'>
            <SectionDivider label={label} />
            {renderGrid(emojis)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default EmojiPicker;
