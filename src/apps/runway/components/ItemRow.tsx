import { Fragment, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Lock,
  TriangleAlert,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import AppCheckbox from '@/components/AppCheckbox';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import { useLongPress } from '@/hooks/useLongPress';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { MaskedText } from '@apps/runway/components/MaskedText';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { PRIORITIES_WORDS, PRIORITY_DIAL_WORDS } from '@apps/runway/constants';

/** A row in the priorities list while it is being reordered: tapped to lift, nudged up or down, or fixed in place. */
export interface ItemRowReorder {
  /** Funded first or last by the engine whatever its rank, so it cannot be lifted. */
  isFixed: boolean;
  /** Why the row is fixed, heard and seen on hover; null falls back to the detail. */
  fixedNote: string | null;
  /** Two words beside the lock that say why the row is fixed. */
  fixedLabel: string;
  /** Just placed: the row is highlighted for a moment. */
  isFlashed: boolean;
  isLifted: boolean;
  onLift: () => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
}

interface ItemRowProps {
  name: string;
  /** What is drawn in place of `name` (its words as nodes); `name` stays for the accessible name and the mark. */
  nameNode?: ReactNode;
  /** A small mark after the name, inside its line clamp (an envelope on an emailed purchase), kept on the last word so it never wraps alone. */
  nameMark?: ReactNode;
  emoji?: string | null;
  nameLines?: 2 | 3;
  /** Replaces the badge (a date chip on an income day). */
  leading?: ReactNode;
  /** The single most useful fact, on one muted line. */
  detail?: string | null;
  /** A picture in the detail's place (two accounts and an arrow); its words belong in `ariaLabel`. */
  detailNode?: ReactNode;
  /** A figure before the detail, set off from it ("$120 left · "); an over one reads in the destructive colour. */
  detailLead?: { text: string; isOver: boolean } | null;
  /** A detail that asks for a decision on this row reads in the normal colour. */
  isDetailStrong?: boolean;
  /** A short phrase after the detail, always in warning ink (a bank that stopped sharing); never masked. */
  detailNote?: string | null;
  /** A one-line warning in the detail's place: warning ink, the icon in its own fixed column and the text cut at the line's end. */
  warningLine?: ReactNode;
  /** The detail says the plan falls short: warning ink and icon. */
  isDetailWarning?: boolean;
  /** With `isDetailWarning`, the detail's words read in warning ink too, not only its icon. */
  isDetailInked?: boolean;
  /** A small dot before the detail: the bank updated this figure a moment ago. */
  isDetailFresh?: boolean;
  figure?: string | null;
  /** A figure is masked while amounts are hidden; a row that shows what the person is typing turns it off. */
  isPrivate?: boolean;
  /** A word under the figure that says what it counts ("left", "over"). */
  figureWord?: string | null;
  /** The word under the figure says the item went over, so it reads in the destructive colour. */
  isFigureWordOver?: boolean;
  /** The figure's column is only as wide as its widest word, so a long figure word (a running total) wraps under the amount instead of squeezing the name. */
  isFigureNarrow?: boolean;
  /** Opens the row's sheet; a row without it has nothing behind it and no chevron. */
  onOpen?: () => void;
  /** Keeps the chevron's space on a row that opens nothing, so its figure lines up with rows that do. */
  hasChevronRoom?: boolean;
  /** A row whose tap does the thing itself (files a purchase) opens nothing, so it draws no chevron. */
  isAction?: boolean;
  ariaLabel?: string;
  /** What a screen reader hears while private amounts are hidden; defaults to the name alone. */
  hiddenAriaLabel?: string;
  /** What the chevron opens, when the name alone (an amount) doesn't say. */
  openLabel?: string;
  /** A row ticked from a checklist: tapping the row ticks it and the chevron opens the sheet. */
  tick?: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** What a screen reader hears for the box; defaults to "{name} done". */
    label?: string;
  };
  /** Replaces the chevron and the sheet with the controls for placing the row. */
  reorder?: ItemRowReorder;
  /** Just moved by a saved reorder: the row is highlighted for a moment. */
  isHighlighted?: boolean;
  isFaded?: boolean;
  /** The figure is a quiet word, not an amount (a balance not given yet). */
  isFigureMuted?: boolean;
  itemId?: string;
  /** A bill or horizon cost whose logo replaces the badge's emoji or letter when it has one and no emoji of its own; `itemId` serves when this is missing. */
  logoItemId?: string | null;
  /** Stands where a ticked row's checkbox does, on a row with nothing to tick; the row's tap opens it. */
  slot?: ReactNode;
  /** Press and hold (right-click on a computer) on a row that opens: starts picking several. */
  onLongPress?: () => void;
  /** Drawn only on a row that opens. */
  footnote?: ReactNode;
}

/** A row is a glance: the badge, the name, one muted line, the figure on the right and a chevron. */
function ItemRow({
  name,
  nameNode,
  nameMark,
  nameLines = 2,
  emoji = null,
  leading,
  detail,
  detailNode,
  detailLead = null,
  isDetailStrong = false,
  isDetailWarning = false,
  isDetailInked = false,
  isDetailFresh = false,
  detailNote = null,
  warningLine,
  figure,
  isPrivate = true,
  figureWord,
  isFigureWordOver = false,
  isFigureNarrow = false,
  onOpen,
  hasChevronRoom = false,
  isAction = false,
  ariaLabel: givenAriaLabel,
  hiddenAriaLabel,
  openLabel,
  tick,
  reorder,
  isHighlighted = false,
  isFaded = false,
  isFigureMuted = false,
  itemId,
  logoItemId = null,
  slot,
  onLongPress,
  footnote,
}: ItemRowProps) {
  const { isHidden } = useValuesHidden();
  const longPress = useLongPress(() => onLongPress?.());
  const baseAriaLabel =
    isPrivate && isHidden && givenAriaLabel
      ? (hiddenAriaLabel ?? `${name}. Amount hidden. Open`)
      : givenAriaLabel;
  const ariaLabel =
    isFaded && baseAriaLabel
      ? `${baseAriaLabel}. ${PRIORITY_DIAL_WORDS.notCounted}`
      : baseAriaLabel;
  const hide = (node: ReactNode, isOn: boolean) =>
    isOn ? <SensitiveValue>{node}</SensitiveValue> : node;
  // A range ("$33.33 to $66.67") breaks at "to", never inside a number.
  const figureNode = figure
    ? figure.split(' to ').map((part, index) => (
        <Fragment key={index}>
          {index > 0 && ' to '}
          <span className='whitespace-nowrap'>{part}</span>
        </Fragment>
      ))
    : null;
  const shownDetail =
    reorder?.isFixed && reorder.fixedNote ? reorder.fixedNote : detail;
  const hasDetail =
    Boolean(detailNode) ||
    Boolean(shownDetail) ||
    Boolean(warningLine) ||
    Boolean(detailNote) ||
    detailLead !== null;
  const shownBadge = leading ?? (
    <ItemBadge
      name={name}
      emoji={emoji}
      itemId={logoItemId ?? itemId ?? null}
    />
  );
  const badge = tick ? null : isFaded ? (
    <span className='contents [&>*]:opacity-45'>{shownBadge}</span>
  ) : (
    shownBadge
  );
  const detailLines = (
    <>
      {warningLine && (
        <span className='flex items-center text-sm text-(--runway-warning-ink)'>
          <span className='flex w-5 shrink-0 justify-center'>
            <TriangleAlert className='h-3.5 w-3.5' aria-hidden='true' />
          </span>
          <span className='min-w-0 flex-1 truncate'>{warningLine}</span>
        </span>
      )}
      {detailNode && !warningLine && (
        <span className='mt-0.5 block'>{detailNode}</span>
      )}
      {hasDetail && !warningLine && !detailNode && (
        <span
          className={join(
            'block text-sm break-words',
            isDetailStrong ? 'text-foreground' : 'text-muted-foreground',
            isDetailWarning && isDetailInked && 'text-(--runway-warning-ink)!',
            isDetailWarning && 'flex items-start gap-1.5',
          )}
        >
          {isDetailWarning && (
            <TriangleAlert
              className='mt-0.5 h-3.5 w-3.5 shrink-0 text-(--runway-warning-ink)'
              aria-hidden='true'
            />
          )}
          <span className='line-clamp-2 text-pretty max-[359px]:line-clamp-3'>
            {isDetailFresh && (
              <span
                className='bg-success mr-1.5 inline-block size-1.5 rounded-full align-middle'
                aria-hidden='true'
              />
            )}
            {detailLead && (
              <>
                <span
                  className={join(
                    detailLead.isOver && 'font-medium',
                    detailLead.isOver &&
                      !(isPrivate && isHidden) &&
                      (isDetailWarning
                        ? 'text-(--runway-warning-ink)'
                        : 'text-destructive'),
                  )}
                >
                  {isPrivate ? (
                    <MaskedText>{detailLead.text}</MaskedText>
                  ) : (
                    detailLead.text
                  )}
                </span>
                {shownDetail ? '\u00a0· ' : null}
              </>
            )}
            {isPrivate && shownDetail ? (
              <MaskedText>{shownDetail}</MaskedText>
            ) : (
              shownDetail
            )}
            {detailNote && (
              <>
                {shownDetail ? '\u00a0· ' : null}
                <span
                  className={join(
                    'inline-block max-w-full truncate align-bottom font-medium',
                    !isDetailInked && 'text-(--runway-warning-ink)',
                  )}
                >
                  {detailNote}
                </span>
              </>
            )}
          </span>
        </span>
      )}
    </>
  );
  const nameLine = (
    <span className='block min-w-0 font-medium break-words'>
      <span className={nameLines === 3 ? 'line-clamp-3' : 'line-clamp-2'}>
        {nameMark ? (
          <>
            {name.slice(0, name.lastIndexOf(' ') + 1)}
            <span className='whitespace-nowrap'>
              {name.slice(name.lastIndexOf(' ') + 1)}
              {nameMark}
            </span>
          </>
        ) : (
          (nameNode ?? name)
        )}
      </span>
    </span>
  );
  // A two-line figure would push the detail down, so the detail sits under the name instead.
  const isStacked = Boolean(figure && figureWord);
  const text = (
    <span className={join('block min-w-0 flex-1', !hasDetail && 'pt-2')}>
      <span className='flex items-start justify-between gap-3 max-[359px]:gap-2'>
        {isStacked ? (
          <span className='block min-w-0 flex-1'>
            {nameLine}
            {detailLines}
          </span>
        ) : (
          nameLine
        )}
        {figure && (
          <span
            className={join(
              'block shrink-0 text-right',
              isFigureNarrow && 'w-min',
            )}
          >
            <span
              className={join(
                'block tabular-nums',
                isFaded || isFigureMuted
                  ? 'text-muted-foreground font-medium'
                  : 'font-semibold',
              )}
            >
              {hide(figureNode, isPrivate)}
            </span>
            {figureWord && (
              <span
                className={join(
                  'block text-xs',
                  isFigureWordOver && !(isPrivate && isHidden)
                    ? 'text-destructive'
                    : 'text-muted-foreground',
                )}
              >
                {isPrivate && isHidden ? '\u00a0' : figureWord}
              </span>
            )}
          </span>
        )}
      </span>
      {!isStacked && detailLines}
    </span>
  );
  const chevron = (
    <ChevronRight
      className={join(
        'text-muted-foreground h-4 w-4 shrink-0',
        hasDetail ? 'mt-0.5' : 'mt-3',
      )}
      aria-hidden='true'
    />
  );
  const rowClass =
    'text-foreground! h-auto min-h-16 w-full items-start justify-start gap-3 rounded-none max-[359px]:gap-2 max-[359px]:px-2! p-3! text-left font-normal whitespace-normal';

  const compactName = (
    <span className='block min-w-0 flex-1 text-sm font-medium break-words'>
      <span className='line-clamp-2'>{name}</span>
    </span>
  );

  if (reorder?.isFixed) {
    return (
      <li
        data-item-id={itemId}
        className='flex min-h-11 items-center gap-2 px-3 py-1'
        title={shownDetail ?? undefined}
      >
        {badge}
        {compactName}
        <span className='text-muted-foreground shrink-0 text-xs'>
          {reorder.fixedLabel}
        </span>
        <Lock
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
        <span className='sr-only'>
          {PRIORITIES_WORDS.fixedHidden}
          {shownDetail ? `. ${shownDetail}` : ''}
        </span>
      </li>
    );
  }

  if (reorder) {
    const nudge = (
      label: string,
      icon: ReactNode,
      onClick: (() => void) | null,
    ) => (
      <Button
        type='button'
        variant='tertiary'
        size='stripped'
        className="text-muted-foreground! relative grid size-8 shrink-0 place-items-center before:absolute before:-inset-1 before:content-['']"
        aria-label={label}
        disabled={onClick === null}
        onClick={onClick ?? undefined}
      >
        {icon}
      </Button>
    );
    return (
      <li
        data-item-id={itemId}
        className={join(
          'flex items-center first:rounded-t-2xl last:rounded-b-2xl',
          (reorder.isLifted || reorder.isFlashed) && 'bg-accent',
        )}
      >
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! h-auto min-h-11 min-w-0 flex-1 items-center justify-start gap-2 rounded-none p-0! px-3! py-1! text-left font-normal whitespace-normal'
          aria-pressed={reorder.isLifted}
          aria-label={`${name}. ${reorder.isLifted ? 'Lifted, choose where to place it' : 'Tap to lift'}`}
          onClick={reorder.onLift}
        >
          {badge}
          {compactName}
        </Button>
        <span className='mr-2 flex shrink-0 items-center gap-2'>
          {nudge(
            `Move ${name} up`,
            <ArrowUp className='h-4 w-4' aria-hidden='true' />,
            reorder.onMoveUp,
          )}
          {nudge(
            `Move ${name} down`,
            <ArrowDown className='h-4 w-4' aria-hidden='true' />,
            reorder.onMoveDown,
          )}
        </span>
      </li>
    );
  }

  if (tick || slot) {
    return (
      <li data-item-id={itemId} className='flex items-start'>
        <span className='flex h-16 shrink-0 items-center pl-3'>
          {tick ? (
            <AppCheckbox
              checked={tick.checked}
              onCheckedChange={(next) => tick.onChange(Boolean(next))}
              aria-label={tick.label ?? `${name} done`}
            />
          ) : (
            slot
          )}
        </span>
        <Button
          type='button'
          variant='tertiary'
          className={join(
            rowClass,
            'min-w-0 flex-1',
            onLongPress && 'select-none [-webkit-touch-callout:none]',
          )}
          aria-label={tick && ariaLabel ? `${ariaLabel}. Tick it` : ariaLabel}
          {...(onLongPress ? longPress : {})}
          onClick={(event) => {
            if (onLongPress) longPress.onClick(event);
            if (event.defaultPrevented) return;
            if (tick) tick.onChange(!tick.checked);
            else onOpen?.();
          }}
        >
          {text}
        </Button>
        {onOpen && (
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            className='text-muted-foreground! mt-3 mr-1 grid size-10 shrink-0 place-items-center'
            aria-label={`Open ${openLabel ?? name}`}
            onClick={onOpen}
          >
            <ChevronRight className='h-4 w-4' aria-hidden='true' />
          </Button>
        )}
      </li>
    );
  }

  if (!onOpen) {
    return (
      <li
        data-item-id={itemId}
        className='flex min-h-16 items-start gap-3 p-3 max-[359px]:gap-2 max-[359px]:px-2'
        aria-label={ariaLabel}
      >
        {badge}
        {text}
        {hasChevronRoom && (
          <span className='size-4 shrink-0' aria-hidden='true' />
        )}
      </li>
    );
  }

  return (
    <li
      data-item-id={itemId}
      className={join(
        'first:[&>button]:rounded-t-2xl last:[&>button]:rounded-b-2xl',
        isHighlighted && 'bg-primary/10',
      )}
    >
      <Button
        type='button'
        variant='tertiary'
        className={join(
          rowClass,
          onLongPress && 'select-none [-webkit-touch-callout:none]',
        )}
        aria-label={ariaLabel}
        {...(onLongPress ? longPress : {})}
        onClick={(event) => {
          if (onLongPress) longPress.onClick(event);
          if (!event.defaultPrevented) onOpen();
        }}
      >
        {badge}
        {text}
        {!isAction && chevron}
      </Button>
      {footnote}
    </li>
  );
}

export default ItemRow;
