import { PinOff } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ReorderList from '@/components/ReorderList';
import { useAppSelector } from '@/store';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { HOME_PIN_WORDS } from '@apps/runway/constants';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import {
  selectEnvelopes,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { moveToIndex } from '@apps/runway/utils/homePins';

interface HomePinsListProps {
  today: DateOnly;
}

interface PinRow {
  id: string;
  name: string;
  emoji: string | null;
}

/** The envelopes pinned to Home in their order, dragged by a handle to rearrange, each with Unpin. */
function HomePinsList({ today }: HomePinsListProps) {
  const { pins, setPin, reorder } = useHomePins(today);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const looks = useAppSelector(selectItemLooks);
  const byId = new Map(envelopes.map((entry) => [entry.item.id, entry]));
  const rows = pins.flatMap((id): PinRow[] => {
    const entry = byId.get(id);
    if (!entry) return [];
    return [
      {
        id,
        name: entry.version.payload.name,
        emoji: looks.get(id)?.emoji ?? null,
      },
    ];
  });

  return (
    <ReorderList
      className='border-border bg-card [&_[data-reorder-row]]:border-border rounded-2xl border px-1 [&_[data-reorder-row]]:border-b [&_[data-reorder-row]:last-child]:border-b-0'
      groups={[
        {
          id: 'pins',
          label: null,
          items: rows,
          isOrdered: rows.length > 1,
        },
      ]}
      isPlain
      handleSide='end'
      handleLabel={HOME_PIN_WORDS.dragHandle}
      getItemLabel={(row) => row.name}
      onMove={({ itemId, toIndex }) =>
        void reorder(
          moveToIndex(
            rows.map((row) => row.id),
            itemId,
            toIndex,
          ),
        )
      }
      renderRow={(row) => (
        <span className='flex min-h-14 items-center gap-3 pl-2'>
          <ItemBadge name={row.name} emoji={row.emoji} itemId={row.id} />
          <span className='line-clamp-2 min-w-0 flex-1 font-medium break-words'>
            {row.name}
          </span>
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            data-no-swipe
            className="text-muted-foreground! relative mr-3 grid size-8 shrink-0 place-items-center before:absolute before:-inset-1 before:content-['']"
            aria-label={HOME_PIN_WORDS.unpinOne(row.name)}
            onClick={() => void setPin(row.id, row.name, false)}
          >
            <PinOff className='h-4 w-4' aria-hidden='true' />
          </Button>
        </span>
      )}
    />
  );
}

export default HomePinsList;
