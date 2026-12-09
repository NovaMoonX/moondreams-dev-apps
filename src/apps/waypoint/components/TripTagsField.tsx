import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { Tag, X } from 'lucide-react';

import SuggestionChips from '@/components/SuggestionChips';
import { useAppSelector } from '@/store';
import { selectTrips } from '@apps/waypoint/store/selectors';
import {
  addTripTag,
  getOtherTripTags,
  TRIP_TAG_LIMIT,
  TRIP_TAG_MAX_LENGTH,
} from '@apps/waypoint/utils/tripTags';

interface TripTagsFieldProps {
  tripId: string | null;
  tags: string[];
  text: string;
  onTagsChange: (tags: string[]) => void;
  onTextChange: (text: string) => void;
  isDisabled?: boolean;
}

/** The tags a trip's Admin gives it: an add field, the tags as removable rows and the ones used on other trips as chips. */
function TripTagsField({
  tripId,
  tags,
  text,
  onTagsChange,
  onTextChange,
  isDisabled = false,
}: TripTagsFieldProps) {
  const trips = useAppSelector(selectTrips);
  const usedElsewhere = getOtherTripTags(trips, tripId, []);
  const offered = getOtherTripTags(trips, tripId, tags);
  const isFull = tags.length >= TRIP_TAG_LIMIT;

  const add = (value: string) => {
    onTagsChange(addTripTag(tags, value, usedElsewhere));
    onTextChange('');
  };

  return (
    <div className='space-y-4'>
      {isFull ? (
        <p className='text-muted-foreground text-xs'>Up to three tags</p>
      ) : (
        <div className='flex gap-2'>
          <Input
            variant='outline'
            aria-label='Add a tag'
            placeholder='Add a tag'
            maxLength={TRIP_TAG_MAX_LENGTH}
            value={text}
            disabled={isDisabled}
            enterKeyHint='done'
            className='min-w-0 flex-1'
            onChange={(event) => onTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || text.trim() === '') return;
              event.preventDefault();
              event.stopPropagation();
              add(text);
            }}
          />
          {text.trim() !== '' && (
            <Button
              type='button'
              variant='secondary'
              disabled={isDisabled}
              onClick={() => add(text)}
            >
              Add
            </Button>
          )}
        </div>
      )}
      {tags.length > 0 && (
        <ul className='border-border divide-border divide-y rounded-2xl border'>
          {tags.map((tag) => (
            <li
              key={tag}
              className='flex min-h-12 items-center gap-3 py-1 pr-1 pl-3'
            >
              <Tag
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 break-words'>{tag}</span>
              <Button
                type='button'
                variant='tertiary'
                size='icon'
                aria-label={`Remove ${tag}`}
                disabled={isDisabled}
                className='size-10 shrink-0'
                onClick={() =>
                  onTagsChange(tags.filter((kept) => kept !== tag))
                }
              >
                <X className='size-4' aria-hidden='true' />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!isFull && offered.length > 0 && (
        <SuggestionChips
          label='Your other trips'
          suggestions={offered}
          onPick={add}
          isDisabled={isDisabled}
        />
      )}
    </div>
  );
}

export default TripTagsField;
