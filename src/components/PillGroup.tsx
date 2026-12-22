import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import Pill from '@/components/Pill';
import SearchInput from '@/components/SearchInput';
import ShowMoreButton from '@/components/ShowMoreButton';

const SEARCH_THRESHOLD = 12;
/** Two rows of pills: keep in step with `max-h-22` below. */
const COLLAPSED_ROWS_REM = 5.5;
/** The gap between rows of thin pills (`gap-y-4`); two rows of them end at twice a pill's height plus this, whatever height a theme gives the pill. */
const THIN_ROW_GAP_PX = 16;
/** Up to this many pills may sit below the two rows without a "Show all": a toggle that hides one to three options costs more than it saves. */
const MAX_QUIET_HIDDEN = 3;

export interface PillOption<T extends string> {
  value: T;
  label: string;
  /** A count or note after the label ("10 servings"); below 360px it moves to a second line inside the pill, so the row stays on one line with every word kept. */
  detail?: string;
  /** The word after a count in `detail` ("servings"). A thin row drops it and the emoji below 360px so its counts fit one line. */
  detailUnit?: string;
  /** The full phrase for screen readers when the visible words are a short form of it. */
  ariaLabel?: string;
  emoji?: string;
  /** A small image or icon in place of an emoji (a store's logo). */
  icon?: ReactNode;
}

interface Fit {
  key: string;
  width: number;
  /** How many options sit inside the two rows when the list is in its own order. */
  visible: number;
  overflows: boolean;
  /** Where the second row ends, in pixels, for a thin row; 0 otherwise. */
  limit: number;
}

/** The chosen options that lead a folded pick-several list, kept from before the person's taps so a tap moves nothing. */
interface Held<T extends string> {
  key: string;
  values: readonly T[];
  tapped: readonly T[];
}

interface Trim {
  key: string;
  count: number;
}

const moveTo = <T,>(list: readonly T[], from: number, to: number) => {
  const rest = list.filter((_, index) => index !== from);
  const result = [...rest.slice(0, to), list[from], ...rest.slice(to)];
  return result;
};

// Wider than the edge fade, so the chosen pill is never drawn under it.
const SCROLL_PEEK_PX = 32;
// A side hiding no more than a pill's edge shows whole: a fade there washes out a pill that is all but in view.
const SCROLL_FADE_MIN_PX = 8;
const SCROLL_FADE_CLASS = join(
  'data-[fade=end]:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]',
  'data-[fade=start]:[mask-image:linear-gradient(to_left,black_calc(100%-1.5rem),transparent)]',
  'data-[fade=both]:[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]',
);

/** A row of wrapping pills — the container every pick-one or pick-several option row shares. A scrolling row stays one line at any width and keeps the chosen pill in view. */
export function PillRow({
  label,
  children,
  isThin = false,
  isScrolling = false,
  wrapsNarrow = false,
  scrollKey,
}: {
  label: string;
  children: ReactNode;
  isThin?: boolean;
  isScrolling?: boolean;
  /** Below 390px a scrolling row wraps onto a second line when its pills don't fit, instead of scrolling sideways. */
  wrapsNarrow?: boolean;
  /** Changes when the chosen pill does, so a scrolling row brings it into view then and not on every render. */
  scrollKey?: string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const chosen = row?.querySelector('[aria-pressed="true"]');
    if (!isScrolling || !row || !chosen) {
      return;
    }
    const rowBox = row.getBoundingClientRect();
    const chosenBox = chosen.getBoundingClientRect();
    const isMoreLeft = row.scrollLeft > 1;
    const isMoreRight = row.scrollWidth - row.clientWidth - row.scrollLeft > 1;
    if (isMoreLeft && chosenBox.left < rowBox.left + SCROLL_PEEK_PX) {
      row.scrollLeft -= rowBox.left - chosenBox.left + SCROLL_PEEK_PX;
    } else if (isMoreRight && chosenBox.right > rowBox.right - SCROLL_PEEK_PX) {
      row.scrollLeft += chosenBox.right - rowBox.right + SCROLL_PEEK_PX;
    }
  }, [isScrolling, scrollKey]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!isScrolling || !row) {
      return;
    }
    const markEdges = () => {
      const hidden = row.scrollWidth - row.clientWidth;
      const isScroller = getComputedStyle(row).overflowX !== 'visible';
      const isStartHidden = isScroller && row.scrollLeft > SCROLL_FADE_MIN_PX;
      const isEndHidden =
        isScroller && hidden - row.scrollLeft > SCROLL_FADE_MIN_PX;
      const fades = {
        both: isStartHidden && isEndHidden,
        start: isStartHidden,
        end: isEndHidden,
      };
      row.dataset.fade =
        (Object.keys(fades) as (keyof typeof fades)[]).find(
          (key) => fades[key],
        ) ?? 'none';
    };
    markEdges();
    const observer = new ResizeObserver(markEdges);
    observer.observe(row);
    row.addEventListener('scroll', markEdges, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener('scroll', markEdges);
    };
  }, [isScrolling]);

  return (
    <div
      ref={rowRef}
      role='group'
      aria-label={label}
      className={join(
        'flex',
        isScrolling
          ? join(
              '-my-2 [scrollbar-width:none] gap-x-2 overflow-x-auto py-2 max-[359px]:gap-x-1 [&::-webkit-scrollbar]:hidden',
              SCROLL_FADE_CLASS,
              wrapsNarrow &&
                'max-[389px]:my-0 max-[389px]:flex-wrap max-[389px]:gap-y-4 max-[389px]:overflow-visible max-[389px]:py-0',
            )
          : join('flex-wrap', isThin ? 'gap-x-2 gap-y-4' : 'gap-2'),
      )}
    >
      {children}
    </div>
  );
}

interface PillOptionsProps<T extends string> {
  label: string;
  options: readonly PillOption<T>[];
  isSelected: (value: T) => boolean;
  onToggle: (value: T) => void;
  /** A pill that always comes first and is never filtered out, like "New group". */
  leading?: ReactNode;
  selectedCount?: number;
  isThin?: boolean;
  /** One answer: picking collapses the list and clears its search; a chosen option that is hidden behind "Show all" takes the last visible slot, and one already visible keeps its place. */
  isSingle?: boolean;
  /** A thin row of counts wraps below 390px when it doesn't fit, instead of scrolling sideways, for counts that can outgrow the row. */
  wrapsNarrow?: boolean;
  /** A short list keeps every option visible in its given order: no two-row collapse, no "Show all", no floating the chosen one. Past the search threshold it collapses like any other. */
  showAll?: boolean;
  /** False when the caller searches several groups at once with its own box. */
  isSearchable?: boolean;
  /** Options carry a round mark (a brand's logo on a disc): every pill grows to 40px, and a mark sits as far from the pill's edge as from its top and bottom. */
  hasRoundIcons?: boolean;
}

/** The pills of a pick-one or pick-several row that can grow: a search once there are many, and on a phone two rows until "Show all", but only when more than three pills would be hidden. */
export function PillOptions<T extends string>({
  label,
  options,
  isSelected,
  onToggle,
  leading,
  selectedCount = 0,
  isThin = false,
  isSingle = false,
  wrapsNarrow = false,
  showAll: wantsAll = false,
  isSearchable = true,
  hasRoundIcons = false,
}: PillOptionsProps<T>) {
  const showAll = wantsAll && options.length <= SEARCH_THRESHOLD;
  const isScrolling = isThin && options.some((option) => option.detail);
  const [query, setQuery] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [held, setHeld] = useState<Held<T> | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [trim, setTrim] = useState<Trim | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<() => void>(() => undefined);
  const hasSearch = isSearchable && options.length > SEARCH_THRESHOLD;
  const trimmedQuery = hasSearch ? query.trim().toLowerCase() : '';
  const filtered =
    trimmedQuery === ''
      ? options
      : options.filter((option) =>
          option.label.toLowerCase().includes(trimmedQuery),
        );
  const optionsKey = options
    .map(
      (option) =>
        `${option.value}\u0001${option.label}\u0001${option.detail ?? ''}`,
    )
    .join('\u0000');
  const isFitCurrent = fit !== null && fit.key === optionsKey;
  const isHidingRows = isFitCurrent && fit.overflows;
  const isClamped =
    !showAll && trimmedQuery === '' && !isExpanded && isHidingRows;

  // A chosen option behind "Show all" takes the last visible slot (one slot earlier while it wraps past the second row); one already visible, or a fully open list, keeps its own order.
  const selectedIndex = isSingle
    ? filtered.findIndex((option) => isSelected(option.value))
    : -1;
  const trimKey = `${optionsKey}:${selectedIndex}:${fit?.width}`;
  const slot = Math.max(
    0,
    (isFitCurrent ? fit.visible : 0) -
      1 -
      (trim?.key === trimKey ? trim.count : 0),
  );
  const floats =
    isClamped && isSingle && selectedIndex >= (isFitCurrent ? fit.visible : 0);
  // Several answers: the ones chosen when the list opened, and any chosen elsewhere since, lead it while one would sit behind "Show all"; a pill the person tapped stays put until the list folds again.
  const chosen = options
    .filter((option) => isSelected(option.value))
    .map((option) => option.value);
  const heldNow = held?.key === optionsKey ? held : null;
  const leadingChoices = heldNow
    ? [
        ...heldNow.values,
        ...chosen.filter(
          (value) =>
            !heldNow.values.includes(value) && !heldNow.tapped.includes(value),
        ),
      ]
    : chosen;
  const leadsWithChoices =
    isClamped &&
    !isSingle &&
    filtered.some(
      (option, index) =>
        index >= fit.visible && leadingChoices.includes(option.value),
    );
  const getVisible = () => {
    if (floats) return moveTo(filtered, selectedIndex, slot);
    if (!leadsWithChoices) return filtered;
    return [
      ...filtered.filter((option) => leadingChoices.includes(option.value)),
      ...filtered.filter((option) => !leadingChoices.includes(option.value)),
    ];
  };
  const visible = getVisible();

  // Measured after every render, before paint. The natural order is what tells how many pills fit; a floated order is only checked for the chosen pill wrapping out of view.
  const measure = () => {
    const content = contentRef.current;
    if (!content) {
      return;
    }
    const top = content.getBoundingClientRect().top;
    const pills = [...(content.firstElementChild?.children ?? [])];
    const pillHeight = pills[0]?.getBoundingClientRect().height ?? 0;
    const limit = isThin
      ? 2 * pillHeight + THIN_ROW_GAP_PX
      : COLLAPSED_ROWS_REM *
        parseFloat(getComputedStyle(document.documentElement).fontSize);
    const isClipped = (pill: Element) =>
      pill.getBoundingClientRect().bottom - top > limit + 1;
    const width = Math.round(content.offsetWidth);
    const leadingCount = pills.length - visible.length;

    if (visible !== filtered) {
      if (fit && fit.width !== width) {
        setFit(null);
        return;
      }
      const chosen = pills[leadingCount + slot];
      if (floats && chosen && slot > 0 && isClipped(chosen)) {
        setTrim({
          key: trimKey,
          count: (trim?.key === trimKey ? trim.count : 0) + 1,
        });
      }
      return;
    }

    const hiddenCount = pills.filter(isClipped).length;
    const next = {
      key: optionsKey,
      width,
      visible: pills.length - leadingCount - hiddenCount,
      overflows: hiddenCount > MAX_QUIET_HIDDEN,
      limit: isThin ? Math.round(limit) : 0,
    };
    setFit((current) =>
      current &&
      current.key === next.key &&
      current.width === next.width &&
      current.visible === next.visible &&
      current.overflows === next.overflows &&
      current.limit === next.limit
        ? current
        : next,
    );
  };
  useLayoutEffect(() => {
    measureRef.current = measure;
    measure();
  });
  useEffect(() => {
    const content = contentRef.current;
    if (!content) {
      return;
    }
    const observer = new ResizeObserver(() => measureRef.current());
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const showToggle =
    !showAll && trimmedQuery === '' && (isHidingRows || isExpanded);

  return (
    <div className='space-y-2'>
      {hasSearch && (
        <div
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        >
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={`Search ${label.toLowerCase()}`}
          />
        </div>
      )}
      <div
        className={join(
          isClamped && !isThin && 'max-h-22',
          isClamped && 'overflow-hidden',
        )}
        style={isClamped && isThin ? { maxHeight: fit.limit } : undefined}
        // A focus or a script's scroll-into-view can scroll a clamped box, leaving pills cut in half.
        onScroll={(event) => {
          if (isClamped) event.currentTarget.scrollTop = 0;
        }}
        onFocusCapture={(event) =>
          isClamped &&
          event.target.matches(':focus-visible') &&
          setIsExpanded(true)
        }
      >
        <div ref={contentRef}>
          <PillRow
            label={label}
            isThin={isThin}
            isScrolling={isScrolling}
            wrapsNarrow={wrapsNarrow}
            scrollKey={
              visible.find((option) => isSelected(option.value))?.value
            }
          >
            {leading}
            {visible.map((option) => (
              <Pill
                key={option.value}
                emoji={option.emoji}
                icon={option.icon}
                ariaLabel={option.ariaLabel}
                isThin={isThin}
                isSelected={isSelected(option.value)}
                className={join(
                  hasRoundIcons && !isThin && 'min-h-10! px-4!',
                  hasRoundIcons &&
                    !isThin &&
                    Boolean(option.icon) &&
                    'gap-2 pl-2!',
                  option.detail &&
                    !isScrolling &&
                    'max-[359px]:h-auto! max-[359px]:min-h-10! max-[359px]:py-1.5!',
                  isScrolling && 'max-[359px]:px-2',
                  isScrolling &&
                    option.detailUnit &&
                    'max-[359px]:[&_[data-pill-emoji]]:hidden',
                )}
                onClick={() => {
                  if (!isSingle && trimmedQuery === '') {
                    setHeld({
                      key: optionsKey,
                      values: heldNow?.values ?? leadingChoices,
                      tapped: [...(heldNow?.tapped ?? []), option.value],
                    });
                  }
                  onToggle(option.value);
                  if (isSingle) {
                    setIsExpanded(false);
                    setQuery('');
                  }
                }}
              >
                {option.detail ? (
                  <span
                    className={join(
                      'flex min-w-0 items-center gap-x-1',
                      !isScrolling &&
                        'max-[359px]:flex-col max-[359px]:items-start max-[359px]:gap-y-0 max-[359px]:leading-tight',
                    )}
                  >
                    <span className='truncate'>{option.label}</span>
                    <span
                      aria-hidden='true'
                      className={join(!isScrolling && 'max-[359px]:hidden')}
                    >
                      ·
                    </span>
                    <span
                      className={join(
                        'truncate',
                        !isScrolling &&
                          'max-[359px]:text-[11px] max-[359px]:opacity-80',
                      )}
                    >
                      {option.detail}
                      {option.detailUnit && (
                        <span
                          className={join(isScrolling && 'max-[359px]:hidden')}
                        >
                          {` ${option.detailUnit}`}
                        </span>
                      )}
                    </span>
                  </span>
                ) : (
                  option.label
                )}
              </Pill>
            ))}
          </PillRow>
        </div>
      </div>
      {trimmedQuery !== '' && visible.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          Nothing matches &ldquo;{query.trim()}&rdquo;.
        </p>
      )}
      {showToggle && (
        <div className='flex items-center justify-between gap-3'>
          <ShowMoreButton
            isOpen={isExpanded}
            onClick={() => {
              if (isExpanded) setHeld(null);
              setIsExpanded((current) => !current);
            }}
          >
            {isExpanded ? 'Show fewer' : `Show all ${options.length}`}
          </ShowMoreButton>
          {selectedCount > 0 && (
            <span className='text-muted-foreground text-xs whitespace-nowrap'>
              {selectedCount} selected
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface PillGroupProps<T extends string> {
  label: string;
  options: readonly PillOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  leading?: ReactNode;
  isThin?: boolean;
  wrapsNarrow?: boolean;
  isSearchable?: boolean;
  hasRoundIcons?: boolean;
}

/** Pick exactly one of a few options. */
export function PillGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  leading,
  isThin,
  wrapsNarrow,
  isSearchable,
  hasRoundIcons,
}: PillGroupProps<T>) {
  return (
    <PillOptions
      label={label}
      options={options}
      leading={leading}
      isThin={isThin}
      wrapsNarrow={wrapsNarrow}
      isSearchable={isSearchable}
      hasRoundIcons={hasRoundIcons}
      isSingle
      isSelected={(optionValue) => value === optionValue}
      onToggle={onChange}
    />
  );
}

interface MultiPillGroupProps<T extends string> {
  label: string;
  options: readonly PillOption<T>[];
  values: readonly T[];
  onChange: (values: T[]) => void;
  /** A short fixed list keeps every option visible, with no "Show all". */
  showAll?: boolean;
}

/** Pick any number of a few options. */
export function MultiPillGroup<T extends string>({
  label,
  options,
  values,
  onChange,
  showAll,
}: MultiPillGroupProps<T>) {
  return (
    <PillOptions
      label={label}
      options={options}
      showAll={showAll}
      selectedCount={values.length}
      isSelected={(optionValue) => values.includes(optionValue)}
      onToggle={(optionValue) =>
        onChange(
          values.includes(optionValue)
            ? values.filter((value) => value !== optionValue)
            : [...values, optionValue],
        )
      }
    />
  );
}
