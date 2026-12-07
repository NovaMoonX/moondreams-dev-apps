import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Loader2 } from 'lucide-react';

import BackLink from '@/components/BackLink';
import CantFindItButton from '@/components/CantFindItButton';
import DebugDetails from '@/components/DebugDetails';
import SearchInput from '@/components/SearchInput';
import { DEBOUNCE_MS, useDebouncedValue } from '@/hooks/useDebounce';
import {
  foodSearchQueryOptions,
  type FoodMatch,
} from '@apps/pinch/queries/foodNutritionQueries';

interface UsdaFoodPickerProps {
  /** Fills the search box when it opens. */
  name: string;
  onPick: (match: FoodMatch) => void;
  /** Clears the source and leaves the numbers for the person to type. */
  onOwn: () => void;
  onBack: () => void;
}

const describeFood = (match: FoodMatch) =>
  [
    match.per100g.calories !== null &&
      `${Math.round(match.per100g.calories)} kcal`,
    match.per100g.protein !== null &&
      `${Math.round(match.per100g.protein * 10) / 10} g protein`,
  ]
    .filter((part) => part !== false)
    .join(' · ');

/** Another USDA food for an ingredient, or the way out to typing the numbers: the body of a view swapped into a sheet. */
function UsdaFoodPicker({ name, onPick, onOwn, onBack }: UsdaFoodPickerProps) {
  const [text, setText] = useState(name);
  const settled = useDebouncedValue(text.trim(), DEBOUNCE_MS.autocomplete);
  const isSearching = settled.length >= 2;
  const { data, isFetching, isError, error } = useQuery({
    ...foodSearchQueryOptions(settled),
    enabled: isSearching,
  });
  const results = isSearching ? (data ?? []) : [];

  return (
    <div className='space-y-3'>
      <BackLink onBack={onBack} label='Back' />
      <SearchInput
        value={text}
        onChange={setText}
        placeholder='Search USDA foods'
        autoFocus={false}
      />
      <div className='scroll-cue h-72 space-y-3 overflow-y-auto overscroll-contain max-sm:h-60'>
        {isFetching && (
          <p className='text-muted-foreground flex items-center gap-2 text-sm'>
            <Loader2
              className='size-4 motion-safe:animate-spin'
              aria-hidden='true'
            />
            Searching USDA foods
          </p>
        )}
        {isError && (
          <p className='text-muted-foreground text-sm'>
            Couldn't reach the USDA list just now. You can still type the
            numbers in yourself.
          </p>
        )}
        {isError && error && (
          <DebugDetails
            message={`${error.name}: ${error.message}`}
            facts={[`Online: ${navigator.onLine ? 'yes' : 'no'}`]}
            trace={error.stack ? { label: 'Stack', text: error.stack } : null}
          />
        )}
        {!isFetching && !isError && isSearching && results.length === 0 && (
          <p className='text-muted-foreground text-sm'>
            No match. Try a simpler word, or type the numbers in yourself.
          </p>
        )}
        {results.length > 0 && (
          <ul className='divide-border divide-y'>
            {results.map((match) => (
              <li key={match.fdcId}>
                <Button
                  type='button'
                  variant='tertiary'
                  className='h-auto min-h-12 w-full justify-start px-0! py-2 text-left'
                  onClick={() => onPick(match)}
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium wrap-break-word whitespace-normal'>
                      {match.description}
                    </span>
                    <span className='text-muted-foreground block text-xs font-normal'>
                      {describeFood(match)} per 100 g
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CantFindItButton onClick={onOwn}>
        Not the right food? Type it in myself
      </CantFindItButton>
      <p className='text-muted-foreground text-center text-xs'>
        From USDA FoodData Central
      </p>
    </div>
  );
}

export default UsdaFoodPicker;
