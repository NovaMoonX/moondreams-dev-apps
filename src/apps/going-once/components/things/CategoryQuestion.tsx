import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import BackLink from '@/components/BackLink';
import SearchInput from '@/components/SearchInput';
import type { QuestionProps } from '@apps/going-once/components/things/ThingQuestions';
import {
  searchCategories,
  splitCategory,
} from '@apps/going-once/utils/marketplaceCategory';

interface CategorySearchProps {
  onPick: (category: string) => void;
}

/** Searches Facebook's 1,870 categories; the list is its own chunk, fetched only once the search shows. */
function CategorySearch({ onPick }: CategorySearchProps) {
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
    <div className='space-y-3'>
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
          trace={failure.stack ? { label: 'Stack', text: failure.stack } : null}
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
                  <span className='block font-medium break-words'>{name}</span>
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
  );
}

export function CategoryQuestion({ answers, onChange }: QuestionProps) {
  const [isChanging, setIsChanging] = useState(false);
  const chosen =
    answers.category === '' ? null : splitCategory(answers.category);

  if (chosen === null)
    return (
      <div className='space-y-3'>
        <p className='text-muted-foreground text-sm'>
          Used when you list on Facebook Marketplace.
        </p>
        <CategorySearch onPick={(category) => onChange({ category })} />
      </div>
    );

  if (isChanging)
    return (
      <div className='space-y-3'>
        <BackLink onBack={() => setIsChanging(false)} />
        <CategorySearch
          onPick={(category) => {
            onChange({ category });
            setIsChanging(false);
          }}
        />
        <Button
          type='button'
          variant='secondary'
          className='w-full'
          onClick={() => {
            onChange({ category: '' });
            setIsChanging(false);
          }}
        >
          Remove the category
        </Button>
      </div>
    );

  return (
    <div className='space-y-3'>
      <p className='text-muted-foreground text-sm'>
        Used when you list on Facebook Marketplace.
      </p>
      <div className='text-sm'>
        <p className='font-medium break-words'>{chosen.name}</p>
        {chosen.path !== '' && (
          <p className='text-muted-foreground text-xs break-words'>
            {chosen.path}
          </p>
        )}
      </div>
      <Button
        type='button'
        variant='secondary'
        onClick={() => setIsChanging(true)}
      >
        Change category
      </Button>
    </div>
  );
}
