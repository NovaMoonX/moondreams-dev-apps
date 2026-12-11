import { useMemo, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronDown, ChevronUp, Mail } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DebugDetails from '@/components/DebugDetails';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useUserInfo } from '@/hooks/useUserInfo';
import UserAvatar from '@/ui/UserAvatar';
import type { PeoplePicks } from '@apps/waypoint/hooks/usePeoplePicks';
import type { PickerEntry } from '@apps/waypoint/hooks/usePickerEntries';

const SEARCH_FROM = 12;
const SHOWN_AT_FIRST = 8;
const ROWS_PER_CHUNK = 20;
const ROW_HEIGHT = 64;

interface PeoplePickerProps {
  /** Null while the lists are still loading; `failure` is the raw error when they could not be read. */
  entries: PickerEntry[] | null;
  failure: string | null;
  picks: PeoplePicks;
}

const toChunks = <T,>(items: T[]) =>
  items.reduce<T[][]>((chunks, item, index) => {
    if (index % ROWS_PER_CHUNK === 0) return [...chunks, [item]];
    return [...chunks.slice(0, -1), [...chunks[chunks.length - 1], item]];
  }, []);

/** People from earlier trips, picked by name: an invitation goes by uid, so no email is ever drawn for them. */
function PeoplePicker({ entries, failure, picks }: PeoplePickerProps) {
  const [query, setQuery] = useState('');
  const [isShowingAll, setIsShowingAll] = useState(false);
  const shownEntries = entries ?? [];
  const uids = useMemo(
    () => (entries ?? []).flatMap((entry) => (entry.uid ? [entry.uid] : [])),
    [entries],
  );
  const people = useUserInfo(uids)?.map ?? {};

  const getName = (entry: PickerEntry) => {
    if (entry.email) return entry.email;
    const name = entry.uid ? people[entry.uid]?.displayName?.trim() : undefined;
    if (name && !name.includes('@')) return name;
    return entry.trips[0]
      ? `Someone from ${entry.trips[0].title}`
      : 'Someone you invited';
  };
  const getMeta = (entry: PickerEntry) => {
    if (entry.email) return 'Invited by email';
    if (entry.trips.length === 0) return 'Invited before';
    if (entry.trips.length <= 2)
      return entry.trips.map((trip) => trip.title).join(', ');
    return `${entry.trips[0].title} and ${entry.trips.length - 1} more`;
  };
  const isPicked = (entry: PickerEntry) =>
    entry.uid
      ? picks.uids.includes(entry.uid)
      : picks.emails.includes(entry.email ?? '');

  const renderRow = (entry: PickerEntry) => {
    const picked = isPicked(entry);
    const name = getName(entry);
    return (
      <li key={entry.key}>
        <Button
          type='button'
          variant='tertiary'
          aria-pressed={picked}
          className='h-16 w-full justify-start gap-3 px-0! text-left'
          onClick={() =>
            entry.uid
              ? picks.toggleUid(entry.uid)
              : picks.toggleEmail(entry.email ?? '')
          }
        >
          <AppCheckbox checked={picked} isDisplayOnly />
          {entry.uid ? (
            <UserAvatar
              user={{
                uid: entry.uid,
                displayName: name,
                photoURL: people[entry.uid]?.photoURL ?? null,
              }}
              size='md'
            />
          ) : (
            <span
              aria-hidden
              className='bg-secondary text-secondary-foreground flex size-10 shrink-0 items-center justify-center rounded-full'
            >
              <Mail className='size-4' />
            </span>
          )}
          <span className='min-w-0 flex-1'>
            <span className='block truncate font-medium'>{name}</span>
            <span className='text-muted-foreground block truncate text-xs font-normal'>
              {getMeta(entry)}
            </span>
          </span>
        </Button>
      </li>
    );
  };

  if (failure !== null) {
    return (
      <div className='space-y-1'>
        <p className='text-muted-foreground text-sm'>
          Couldn&apos;t load people from your trips. You can still type
          addresses above.
        </p>
        <DebugDetails message={failure} />
      </div>
    );
  }
  if (shownEntries.length === 0) return null;

  const needle =
    shownEntries.length > SEARCH_FROM ? query.trim().toLowerCase() : '';
  const matches = shownEntries.filter(
    (entry) => needle === '' || getName(entry).toLowerCase().includes(needle),
  );
  const isCapped =
    needle === '' && !isShowingAll && matches.length > SHOWN_AT_FIRST;
  const shown = isCapped
    ? matches.filter(
        (entry, index) => index < SHOWN_AT_FIRST || isPicked(entry),
      )
    : matches;

  return (
    <section className='space-y-1'>
      <SectionDivider label='From your trips' />
      {shownEntries.length > SEARCH_FROM && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder='Search your trips’ people'
          className='my-2'
        />
      )}
      {needle !== '' && shown.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          No one matches &ldquo;{query.trim()}&rdquo;.
        </p>
      )}
      {toChunks(shown).map((chunk, index) => (
        <LazyMount
          key={chunk[0].key}
          eager={index === 0}
          estimatedHeight={chunk.length * ROW_HEIGHT}
        >
          <ul>{chunk.map(renderRow)}</ul>
        </LazyMount>
      ))}
      {needle === '' && matches.length > SHOWN_AT_FIRST && (
        <Button
          type='button'
          variant='secondary'
          className='mt-2 w-full gap-1'
          onClick={() => setIsShowingAll(!isShowingAll)}
        >
          {isCapped ? `Show all ${matches.length}` : 'Show fewer'}
          {isCapped ? (
            <ChevronDown className='size-4' aria-hidden />
          ) : (
            <ChevronUp className='size-4' aria-hidden />
          )}
        </Button>
      )}
    </section>
  );
}

export default PeoplePicker;
