import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Check, Luggage, X } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DetailSheet from '@/components/DetailSheet';
import SectionDivider from '@/components/SectionDivider';
import SectionEntryRow from '@apps/waypoint/components/SectionEntryRow';
import {
  usePackingSuggestions,
  type PackingState,
} from '@apps/waypoint/hooks/usePackingSuggestions';
import type { TripSpace } from '@apps/waypoint/types';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

interface PackingSuggestionsEntryProps {
  trip: TripSpace;
  currentUserId: string;
}

interface ListedItem {
  id: string;
  title: string;
  who: string;
  isDisabled: boolean;
}

interface PackingSuggestionsSheetProps {
  packing: PackingState;
  title?: string;
  /** The person's own open packing to-dos, shown first when the sheet is opened from Needs you. */
  listed?: ListedItem[];
  onToggleListed?: (id: string, isCompleted: boolean) => void;
}

export function PackingSuggestionsSheet({
  packing,
  title: sheetTitle = 'Pack for the weather',
  listed = [],
  onToggleListed,
}: PackingSuggestionsSheetProps) {
  const {
    choices,
    updateChoices,
    isOpen,
    setIsOpen,
    showSkipped,
    setShowSkipped,
    groups,
    missing,
    skippedAll,
    activeTotal,
    isListed,
    isPending,
    add,
    skip,
    bringBack,
  } = packing;

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      title={sheetTitle}
      footer={
        <div className='flex items-center gap-2'>
          {missing.length > 0 ? (
            <Button
              type='button'
              size='lg'
              className='flex-1'
              onClick={() => void add(missing)}
            >
              Add {missing.length === activeTotal ? 'all' : missing.length} to
              my list
            </Button>
          ) : (
            <Button
              type='button'
              size='lg'
              className='flex-1'
              onClick={() => setIsOpen(false)}
            >
              Done
            </Button>
          )}
        </div>
      }
    >
      <div className='space-y-4'>
        {listed.length > 0 && (
          <div className='space-y-1'>
            <SectionDivider label='On your list' />
            <ul className='divide-border divide-y'>
              {listed.map((item) => (
                <li key={item.id} className='flex min-h-11 items-center gap-3'>
                  <AppCheckbox
                    checked={false}
                    disabled={item.isDisabled}
                    aria-label={`Mark ${item.title} done`}
                    onCheckedChange={(checked) =>
                      onToggleListed?.(item.id, checked)
                    }
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-sm font-medium'>
                      {item.title}
                    </span>
                    <span className='text-muted-foreground block truncate text-xs'>
                      {item.who}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className='text-muted-foreground text-sm'>
          Based on the forecast for the days ahead. Added items go on your own
          packing list; only you see them. Tap the ✕ on anything you don&apos;t
          need.
        </p>
        {groups
          .filter(({ active }) => active.length > 0)
          .map(({ id, title, reason, active }) => (
            <div key={id} className='space-y-1'>
              <SectionDivider
                label={
                  <WaypointMark mark={toMark('packing', id)}>
                    {title}
                  </WaypointMark>
                }
              />
              <p className='text-muted-foreground text-xs'>{reason}</p>
              <ul className='divide-border divide-y'>
                {active.map((item) => (
                  <li key={item} className='flex min-h-11 items-center gap-2'>
                    <span className='min-w-0 flex-1 text-sm font-medium'>
                      {item}
                    </span>
                    {isListed(item) ? (
                      <span className='text-muted-foreground flex shrink-0 items-center gap-1 text-xs whitespace-nowrap'>
                        <Check className='h-3.5 w-3.5' aria-hidden='true' /> On
                        your list
                      </span>
                    ) : (
                      <>
                        <Button
                          type='button'
                          variant='secondary'
                          size='sm'
                          className='relative shrink-0 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[""]'
                          disabled={isPending(item)}
                          onClick={() =>
                            void add([{ title: item, kind: title }])
                          }
                        >
                          {isPending(item) ? 'Adding…' : 'Add'}
                        </Button>
                        <Button
                          type='button'
                          variant='tertiary'
                          size='sm'
                          className='relative shrink-0 px-2 before:absolute before:-inset-1.5 before:content-[""]'
                          aria-label={`I don't need ${item}`}
                          title="I don't need this"
                          disabled={isPending(item)}
                          onClick={() => skip(item)}
                        >
                          <X className='h-4 w-4' aria-hidden='true' />
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        {skippedAll.length > 0 && (
          <div className='space-y-1'>
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='relative h-auto px-0! before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[""]'
              onClick={() => setShowSkipped((current) => !current)}
            >
              {skippedAll.length} you skipped · {showSkipped ? 'Hide' : 'Show'}
            </Button>
            {showSkipped && (
              <ul className='divide-border divide-y'>
                {skippedAll.map((item) => (
                  <li key={item} className='flex min-h-11 items-center gap-2'>
                    <span className='text-muted-foreground min-w-0 flex-1 text-sm'>
                      {item}
                    </span>
                    <Button
                      type='button'
                      variant='secondary'
                      size='sm'
                      className='relative shrink-0 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[""]'
                      onClick={() => bringBack(item)}
                    >
                      Bring back
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {choices.isDismissed && (
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className='relative h-auto px-0! before:absolute before:inset-x-0 before:-inset-y-2 before:content-[""]'
            onClick={() =>
              updateChoices((current) => ({ ...current, isDismissed: false }))
            }
          >
            Show this as a card on Overview again
          </Button>
        )}
      </div>
    </DetailSheet>
  );
}

function PackingSuggestionsEntry({
  trip,
  currentUserId,
}: PackingSuggestionsEntryProps) {
  const packing = usePackingSuggestions(trip, currentUserId);
  const {
    missing,
    skippedAll,
    choices,
    updateChoices,
    setIsOpen,
    setShowSkipped,
    firstReason,
    kinds,
    isHidden,
  } = packing;

  if (isHidden) {
    return null;
  }

  return (
    <div className='mt-5'>
      {missing.length === 0 ? (
        skippedAll.length > 0 && (
          <SectionEntryRow
            heading='Pack for the weather'
            icon={<Luggage className='h-5 w-5' />}
            title={`${skippedAll.length} you skipped`}
            summary='Bring any of them back'
            onOpen={() => {
              setShowSkipped(true);
              setIsOpen(true);
            }}
          />
        )
      ) : choices.isDismissed ? (
        <SectionEntryRow
          heading='Pack for the weather'
          icon={<Luggage className='h-5 w-5' />}
          title={`${missing.length} ${missing.length === 1 ? 'thing' : 'things'} left to wear or bring`}
          summary={kinds}
          onOpen={() => setIsOpen(true)}
        />
      ) : (
        <section className='bg-accent/40 border-accent space-y-3 rounded-2xl border p-4'>
          <div className='flex items-start gap-3'>
            <span className='bg-accent text-accent-foreground flex h-8 w-8 shrink-0 items-center justify-center rounded-full'>
              <Luggage className='h-4 w-4' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <h3 className='font-semibold'>Pack for the weather</h3>
              <p className='text-sm'>{firstReason}</p>
              <p className='text-muted-foreground mt-0.5 text-xs'>
                {missing.length} {missing.length === 1 ? 'thing' : 'things'} to
                wear or bring · {kinds}
              </p>
            </div>
          </div>
          <div className='flex items-center gap-2'>
            <Button
              type='button'
              className='flex-1 whitespace-nowrap'
              onClick={() => setIsOpen(true)}
            >
              Choose items
            </Button>
            <Button
              type='button'
              variant='tertiary'
              className='whitespace-nowrap'
              onClick={() =>
                updateChoices((current) => ({ ...current, isDismissed: true }))
              }
            >
              Not for me
            </Button>
          </div>
        </section>
      )}
      <PackingSuggestionsSheet packing={packing} />
    </div>
  );
}

export default PackingSuggestionsEntry;
