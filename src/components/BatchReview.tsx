import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronDown, ChevronUp } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SelectionBar, {
  type SelectionBarAction,
} from '@/components/SelectionBar';
import { useLongPress } from '@/hooks/useLongPress';
import { useSelection, type Selection } from '@/hooks/useSelection';

const FOLD_PAST_ROWS = 8;
const SEARCH_FROM_ROWS = 8;
const ESTIMATED_ROW_HEIGHT = 64;

export interface BatchReviewRow {
  /** Unique across every section of the page. */
  key: string;
  /** `isSelecting` is true while the page is picking several: the row drops its own ticks, since the page draws one. */
  render: (isSelecting: boolean) => ReactNode;
  searchText?: string;
  group?: { key: string; label: string };
}

export interface BatchReviewSection {
  key: string;
  title: string;
  /** A small line under the title; left out once the section folds, since its verdict says the same. */
  meta?: string;
  /** The section's batch value and its picker, under the title. */
  header?: ReactNode;
  rows: BatchReviewRow[];
  /** What a section past eight rows says while it is folded ("55 with an exact amount · $8,000"). */
  verdict?: string;
  /** A small muted line just above the footer. */
  footerNote?: string;
  footer?: ReactNode;
  /** On by default; off for a section the person may only read. */
  isSelectable?: boolean;
}

export interface BatchReviewPicked {
  ids: string[];
  exit: () => void;
}

interface BatchReviewProps {
  /** `text` is the caller's own line over the track ("12 of 77 answered"). */
  progress: { answered: number; total: number; text: string };
  sections: BatchReviewSection[];
  /** The pinned bar's actions for the rows ticked now; the caller owns what they do. */
  getSelectionBar: (picked: BatchReviewPicked) => {
    actions: SelectionBarAction[];
    primary: SelectionBarAction;
    note?: string;
  };
  /** Shown instead of the sections once none has rows left. */
  done?: ReactNode;
  /** The "leave the rest" slot under the last section. */
  end?: ReactNode;
}

function ReviewRow({
  row,
  selection,
  isSelectable,
}: {
  row: BatchReviewRow;
  selection: Selection;
  isSelectable: boolean;
}) {
  const longPress = useLongPress(() => {
    selection.start();
    selection.toggle([row.key]);
  });
  const isSelecting = selection.isActive && isSelectable;
  if (!isSelecting) {
    return (
      <li className='py-3' {...(isSelectable ? longPress : {})}>
        {row.render(false)}
      </li>
    );
  }
  return (
    <li
      className='flex cursor-pointer items-center gap-2 py-3'
      onClick={() => selection.toggle([row.key])}
    >
      <AppCheckbox
        checked={selection.ids.has(row.key)}
        aria-label='Select this row'
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={() => selection.toggle([row.key])}
      />
      <div className='min-w-0 flex-1' inert>
        {row.render(true)}
      </div>
    </li>
  );
}

function ReviewRows({
  section,
  selection,
}: {
  section: BatchReviewSection;
  selection: Selection;
}) {
  const [query, setQuery] = useState('');
  const isSelectable = section.isSelectable ?? true;
  const hasSearch =
    section.rows.length >= SEARCH_FROM_ROWS &&
    section.rows.some((row) => row.searchText !== undefined);
  const needle = query.trim().toLowerCase();
  const shown =
    hasSearch && needle !== ''
      ? section.rows.filter((row) =>
          (row.searchText ?? '').toLowerCase().includes(needle),
        )
      : section.rows;
  const groups = shown.reduce<
    Array<{ key: string | null; label: string | null; rows: BatchReviewRow[] }>
  >((found, row) => {
    const key = row.group?.key ?? null;
    const last = found[found.length - 1];
    return last && last.key === key
      ? [...found.slice(0, -1), { ...last, rows: [...last.rows, row] }]
      : [...found, { key, label: row.group?.label ?? null, rows: [row] }];
  }, []);

  return (
    <div className='space-y-3'>
      {hasSearch && (
        <SearchInput value={query} onChange={setQuery} placeholder='Search' />
      )}
      {shown.length === 0 && (
        <p className='text-muted-foreground text-sm'>Nothing matches that.</p>
      )}
      {groups.map((group) => (
        <div key={group.key ?? 'none'} className='space-y-1'>
          {group.label !== null && (
            <SectionDivider label={group.label} className='pt-2' />
          )}
          <ul className='divide-border divide-y'>
            {group.rows.map((row) => (
              <ReviewRow
                key={row.key}
                row={row}
                selection={selection}
                isSelectable={isSelectable}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ReviewSection({
  section,
  selection,
  isOpen,
  onToggleOpen,
}: {
  section: BatchReviewSection;
  selection: Selection;
  isOpen: boolean;
  onToggleOpen: () => void;
}) {
  const isSelectable = section.isSelectable ?? true;
  const keys = section.rows.map((row) => row.key);
  const isFolded = keys.length > FOLD_PAST_ROWS && !isOpen;
  const isAllTicked = keys.every((key) => selection.ids.has(key));
  const count = keys.length;

  return (
    <section className='space-y-3' aria-label={section.title}>
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='text-lg leading-6 font-semibold text-pretty'>
            {section.title}
          </h2>
          {section.meta && count <= FOLD_PAST_ROWS && (
            <p className='text-muted-foreground text-sm text-pretty'>
              {section.meta}
            </p>
          )}
        </div>
        {isSelectable && (
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className="relative shrink-0 after:absolute after:-inset-2 after:content-['']"
            onClick={() =>
              selection.isActive ? selection.toggle(keys) : selection.start()
            }
          >
            {selection.isActive
              ? isAllTicked
                ? 'Clear'
                : 'Select all'
              : 'Select'}
          </Button>
        )}
      </div>
      {section.header}
      <div className='border-border bg-card rounded-2xl border px-3'>
        {isFolded ? (
          <div className='flex min-h-16 items-center justify-between gap-3 py-3'>
            <p className='min-w-0 font-medium text-pretty'>
              {section.verdict ?? `${count} to answer`}
            </p>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className="relative shrink-0 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
              aria-expanded={false}
              onClick={onToggleOpen}
            >
              Show the {count}
              <ChevronDown className='h-4 w-4' aria-hidden='true' />
            </Button>
          </div>
        ) : (
          <div className='py-1'>
            {count > FOLD_PAST_ROWS && (
              <div className='flex min-h-12 items-center justify-between gap-3 pt-2'>
                <p className='text-muted-foreground min-w-0 text-sm text-pretty'>
                  {section.verdict}
                </p>
                <Button
                  type='button'
                  variant='tertiary'
                  size='sm'
                  className="relative shrink-0 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
                  aria-expanded
                  onClick={onToggleOpen}
                >
                  Hide
                  <ChevronUp className='h-4 w-4' aria-hidden='true' />
                </Button>
              </div>
            )}
            <LazyMount
              estimatedHeight={Math.min(count, 10) * ESTIMATED_ROW_HEIGHT}
              eager={count <= FOLD_PAST_ROWS}
            >
              <ReviewRows section={section} selection={selection} />
            </LazyMount>
          </div>
        )}
      </div>
      {(section.footer || section.footerNote) && (
        <div className={join('space-y-2', selection.isActive && 'hidden')}>
          {section.footerNote && (
            <p
              className='text-muted-foreground text-sm font-medium text-pretty'
              aria-live='polite'
            >
              {section.footerNote}
            </p>
          )}
          {section.footer}
        </div>
      )}
    </section>
  );
}

/** A page of titled sections that are each answered in one go: a progress line, an optional fold past eight rows, press-and-hold selection with a pinned bar, and a "leave the rest" end. */
function BatchReview({
  progress,
  sections,
  getSelectionBar,
  done,
  end,
}: BatchReviewProps) {
  const selection = useSelection();
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(new Set());
  const standing = sections.filter((section) => section.rows.length > 0);
  const standingKeys = new Set(
    standing.flatMap((section) => section.rows.map((row) => row.key)),
  );
  const pickedIds = [...selection.ids].filter((id) => standingKeys.has(id));
  const share =
    progress.total === 0
      ? 0
      : Math.min(100, (progress.answered / progress.total) * 100);
  const bar = selection.isActive
    ? getSelectionBar({ ids: pickedIds, exit: selection.exit })
    : null;

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <p className='text-muted-foreground text-right text-xs font-medium tabular-nums'>
          {progress.text}
        </p>
        <div
          className='bg-muted h-1 w-full overflow-hidden rounded-full'
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.answered}
        >
          <div
            className='bg-primary h-full rounded-full transition-[width] duration-300'
            style={{ width: `${share}%` }}
          />
        </div>
      </div>
      {standing.length === 0
        ? done
        : standing.map((section) => (
            <ReviewSection
              key={section.key}
              section={section}
              selection={selection}
              isOpen={openKeys.has(section.key)}
              onToggleOpen={() =>
                setOpenKeys((current) =>
                  current.has(section.key)
                    ? new Set([...current].filter((key) => key !== section.key))
                    : new Set([...current, section.key]),
                )
              }
            />
          ))}
      {standing.length > 0 && end}
      {bar && (
        <SelectionBar
          actions={[
            { key: 'cancel', label: 'Cancel', onClick: selection.exit },
            ...bar.actions,
          ]}
          primary={bar.primary}
          note={bar.note}
        />
      )}
    </div>
  );
}

export default BatchReview;
