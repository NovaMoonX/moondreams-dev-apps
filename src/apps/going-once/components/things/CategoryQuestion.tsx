import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import SearchInput from '@/components/SearchInput';
import type { QuestionProps } from '@apps/going-once/components/things/ThingQuestions';
import {
  searchCategories,
  splitCategory,
} from '@apps/going-once/utils/marketplaceCategory';

interface CategorySheetProps {
  onPick: (category: string) => void;
  onClose: () => void;
}

/** Searches Facebook's 1,870 categories; the list is its own chunk, fetched only once this sheet opens. */
function CategorySheet({ onPick, onClose }: CategorySheetProps) {
  const [categories, setCategories] = useState<string[] | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let isCurrent = true;
    import('@apps/going-once/data/marketplaceCategories.json').then(
      (module) => {
        if (isCurrent) setCategories(module.default);
      },
      (reason: unknown) => {
        if (isCurrent)
          setFailure(
            reason instanceof Error ? reason : new Error(String(reason)),
          );
      },
    );
    return () => {
      isCurrent = false;
    };
  }, []);

  const { results, total } =
    categories === null
      ? { results: [], total: 0 }
      : searchCategories(categories, query);
  const getStatus = () => {
    if (failure !== null)
      return "The categories didn't load. Check your connection and try again.";
    if (categories === null) return 'Loading categories…';
    if (query.trim() === '') return 'Type what it is, like “sofa” or “bike”.';
    if (results.length === 0)
      return 'No category matches that. Try another word.';
    if (total > results.length)
      return `Showing ${results.length} of ${total}. Add a word to narrow it.`;
    return null;
  };
  const status = getStatus();

  return (
    <FormSheet isOpen onClose={onClose} title='Category'>
      <div className='space-y-3 pb-4'>
        <SearchInput
          autoFocus
          value={query}
          onChange={setQuery}
          placeholder='Search categories'
        />
        {status !== null && (
          <p className='text-muted-foreground text-sm'>{status}</p>
        )}
        {failure !== null && (
          <DebugDetails
            message={`${failure.name}: ${failure.message}`}
            facts={[`Online: ${navigator.onLine ? 'yes' : 'no'}`]}
            trace={
              failure.stack ? { label: 'Stack', text: failure.stack } : null
            }
          />
        )}
        <ul className='divide-border divide-y'>
          {results.map((category) => {
            const { name, path } = splitCategory(category);
            return (
              <li key={category}>
                <Button
                  type='button'
                  variant='tertiary'
                  className='h-auto w-full justify-start py-2 text-left'
                  onClick={() => onPick(category)}
                >
                  <span className='min-w-0'>
                    <span className='block font-medium break-words'>
                      {name}
                    </span>
                    {path !== '' && (
                      <span className='text-muted-foreground block text-xs font-normal break-words'>
                        {path}
                      </span>
                    )}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </FormSheet>
  );
}

export function CategoryQuestion({ answers, onChange }: QuestionProps) {
  const [isPicking, setIsPicking] = useState(false);
  const chosen =
    answers.category === '' ? null : splitCategory(answers.category);
  return (
    <div className='space-y-3'>
      <p className='text-muted-foreground text-sm'>
        Used when you list on Facebook Marketplace.
      </p>
      {chosen !== null && (
        <div className='text-sm'>
          <p className='font-medium break-words'>{chosen.name}</p>
          {chosen.path !== '' && (
            <p className='text-muted-foreground text-xs break-words'>
              {chosen.path}
            </p>
          )}
        </div>
      )}
      <div className='flex flex-wrap gap-2'>
        <Button
          type='button'
          variant='secondary'
          onClick={() => setIsPicking(true)}
        >
          {chosen === null ? 'Choose a category' : 'Change category'}
        </Button>
        {chosen !== null && (
          <Button
            type='button'
            variant='tertiary'
            onClick={() => onChange({ category: '' })}
          >
            Clear
          </Button>
        )}
      </div>
      {isPicking && (
        <CategorySheet
          onPick={(category) => {
            onChange({ category });
            setIsPicking(false);
          }}
          onClose={() => setIsPicking(false)}
        />
      )}
    </div>
  );
}
