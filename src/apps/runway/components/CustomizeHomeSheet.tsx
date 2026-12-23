import { Button } from '@moondreamsdev/dreamer-ui/components';

import NewBadge from '@/components/NewBadge';
import ReorderList from '@/components/ReorderList';
import AppToggle from '@/components/AppToggle';
import FormSheet from '@/components/FormSheet';
import { useAppSelector } from '@/store';
import { HOME_SECTIONS_WORDS } from '@apps/runway/constants';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { useHomeSections } from '@apps/runway/hooks/useHomeSections';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { HomeSectionId } from '@apps/runway/types';

interface CustomizeHomeSheetProps {
  newIds?: readonly HomeSectionId[];
  onClose: () => void;
}

interface SectionRow {
  id: HomeSectionId;
  name: string;
  isShown: boolean;
}

/** Where the person turns Home's sections on or off and drags them into the order they want. */
function CustomizeHomeSheet({ newIds = [], onClose }: CustomizeHomeSheetProps) {
  const { sections, setShown, move } = useHomeSections();
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const rows = sections
    .filter((entry) => isTrack || entry.id !== 'cards')
    .map((entry): SectionRow => ({
      id: entry.id,
      name: HOME_SECTIONS_WORDS.names[entry.id],
      isShown: entry.isShown,
    }));

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      title={HOME_SECTIONS_WORDS.title}
      onClose={onClose}
    >
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>
          {HOME_SECTIONS_WORDS.subtitle}
        </p>
        <ReorderList
          className='border-border bg-card [&_[data-reorder-row]]:border-border rounded-2xl border px-1 [&_[data-reorder-row]]:border-b [&_[data-reorder-row]:last-child]:border-b-0'
          groups={[
            { id: 'sections', label: null, items: rows, isOrdered: true },
          ]}
          isPlain
          handleSide='start'
          handleLabel={HOME_SECTIONS_WORDS.dragHandle}
          getItemLabel={(row) => row.name}
          onMove={({ itemId, toIndex }) =>
            void move(
              rows.map((row) => row.id),
              itemId as HomeSectionId,
              toIndex,
            )
          }
          renderRow={(row) => (
            <span className='flex min-h-14 items-center gap-3 pr-3'>
              <span className='min-w-0 flex-1 py-2 break-words'>
                <span className='flex flex-wrap items-center gap-x-2 font-medium'>
                  {row.name}
                  {newIds.includes(row.id) && <NewBadge />}
                </span>
                <span className='text-muted-foreground block text-sm'>
                  {row.id === 'envelopes' && !isTrack
                    ? HOME_SECTIONS_WORDS.envelopesAtPlan
                    : HOME_SECTIONS_WORDS.about[row.id]}
                </span>
              </span>
              <span data-no-swipe>
                <AppToggle
                  checked={row.isShown}
                  aria-label={HOME_SECTIONS_WORDS.showOne(row.name)}
                  onCheckedChange={(isShown) => void setShown(row.id, isShown)}
                />
              </span>
            </span>
          )}
        />
        <p className='text-muted-foreground text-sm'>
          {HOME_SECTIONS_WORDS.dotNote}
        </p>
        <Button type='button' className='w-full' onClick={onClose}>
          {HOME_SECTIONS_WORDS.done}
        </Button>
      </div>
    </FormSheet>
  );
}

export default CustomizeHomeSheet;
