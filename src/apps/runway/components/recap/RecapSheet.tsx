import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import FormSheet from '@/components/FormSheet';
import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { HOME_WORDS, RECAP_WORDS } from '@apps/runway/constants';
import type {
  Recap,
  RecapCard,
  RecapChange,
  RecapDoor,
  RecapNumber,
} from '@apps/runway/recap/types';
import { HOME_CARD_ICONS } from '@apps/runway/screens/home/homeCardIcons';
import type { HomeCard } from '@apps/runway/utils/homeCards';

const HIDDEN_AMOUNT = '••••';

/** A figure's words with the recap's mask drawn as the app's own, so the eye knows there is something to show. */
function Figure({ text }: { text: string }) {
  if (!text.includes(HIDDEN_AMOUNT)) return <MaskedText>{text}</MaskedText>;
  const [before, after] = text.split(HIDDEN_AMOUNT);
  return (
    <>
      {before}
      <SensitiveValue>{HIDDEN_AMOUNT}</SensitiveValue>
      {after}
    </>
  );
}

function ChangeLine({
  change,
  onOpen,
}: {
  change: RecapChange;
  onOpen: (action: RecapDoor) => void;
}) {
  const { title, detail, action } = change;
  const words = (
    <span className='min-w-0 flex-1'>
      <span className='block'>
        <MaskedText>{title}</MaskedText>
      </span>
      {detail && (
        <span className='text-muted-foreground block'>
          <MaskedText>{detail}</MaskedText>
        </span>
      )}
    </span>
  );
  if (!action) return words;
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-10 w-full justify-start gap-3 rounded-lg p-0 text-left text-xs leading-4 font-normal whitespace-normal'
      onClick={() => onOpen(action)}
    >
      {words}
      <ChevronRight
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface NumberTileProps {
  number: RecapNumber;
  isHero?: boolean;
  isOneLine?: boolean;
  onOpen: () => void;
}

function NumberTile({
  number,
  isHero = false,
  isOneLine = false,
  onOpen,
}: NumberTileProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className={join(
        'border-border text-foreground! h-auto w-full flex-col items-start justify-start gap-0 rounded-2xl border px-3 py-1 text-left font-normal whitespace-normal',
        isHero && 'bg-accent',
        isOneLine && 'min-h-10 flex-row items-center justify-between gap-3',
      )}
      onClick={onOpen}
    >
      <span
        className={join(
          'text-muted-foreground flex items-center justify-between text-xs font-medium',
          isOneLine ? 'gap-1' : 'w-full',
        )}
      >
        {number.label}
        <ChevronRight className='size-4' aria-hidden='true' />
      </span>
      <span className={join(isHero && 'flex flex-wrap items-baseline gap-x-2')}>
        <span
          className={join(
            'block font-semibold tracking-tight break-words tabular-nums',
            isHero ? 'text-2xl' : 'text-base max-[359px]:text-sm',
          )}
        >
          {number.value === '' ? (
            HOME_WORDS.notSet
          ) : (
            <Figure text={number.value} />
          )}
        </span>
        {number.change && (
          <span className='text-muted-foreground block text-xs'>
            <Figure text={number.change} />
          </span>
        )}
      </span>
    </Button>
  );
}

const findScroller = (element: HTMLElement | null): HTMLElement | null => {
  if (!element) return null;
  return /auto|scroll/.test(getComputedStyle(element).overflowY)
    ? element
    : findScroller(element.parentElement);
};

interface RecapSheetProps {
  recap: Recap;
  cards: readonly HomeCard[];
  greeting: string;
  date: string;
  asOf: string | null;
  sorted: HomeCard | null;
  isExpanded: boolean;
  onExpand: () => void;
  scrollTop: number;
  onScrolled: (scrollTop: number) => void;
  onClose: () => void;
  onTurnOff: () => void;
  isTurningOff: boolean;
  onOpenCard: (card: HomeCard) => void;
  onOpenNeed: (need: RecapCard) => void;
  onOpenChange: (action: RecapDoor) => void;
  onOpenNumber: (id: RecapNumber['id']) => void;
}

function RecapSheet({
  recap,
  cards,
  greeting,
  date,
  asOf,
  sorted,
  isExpanded,
  onExpand,
  scrollTop,
  onScrolled,
  onClose,
  onTurnOff,
  isTurningOff,
  onOpenCard,
  onOpenNeed,
  onOpenChange,
  onOpenNumber,
}: RecapSheetProps) {
  const hero = recap.numbers.find((number) => number.id === 'free');
  const others = recap.numbers.filter((number) => number.id !== 'free');
  const isShort = useIsShortScreen();
  const isVeryShort = useIsShortScreen(430);
  const heroTile = hero && (
    <NumberTile
      number={hero}
      isHero
      isOneLine={isVeryShort}
      onOpen={() => onOpenNumber(hero.id)}
    />
  );
  // One identity for the sheet's life, so a later render never pulls the scroll back.
  const [restore] = useState(() => (element: HTMLDivElement | null) => {
    const scroller = findScroller(element);
    if (scroller) scroller.scrollTop = scrollTop;
  });
  const listRef = useRef<HTMLUListElement>(null);
  const more = isExpanded ? null : recap.more;
  const rows = [
    ...recap.needsYou,
    ...(isExpanded ? (recap.more?.rows ?? []) : []),
  ];
  const expand = () => {
    flushSync(onExpand);
    listRef.current
      ?.querySelectorAll<HTMLButtonElement>('li > button')
      .item(recap.needsYou.length)
      ?.focus();
  };

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      title={greeting}
      actions={<ValuesEyeButton />}
    >
      <div
        ref={restore}
        className='space-y-1.5'
        onClickCapture={(event) =>
          onScrolled(findScroller(event.currentTarget)?.scrollTop ?? 0)
        }
      >
        <p className='text-muted-foreground -mt-3 text-sm'>
          {asOf === null ? date : `${date} · ${asOf}`}
        </p>
        {recap.quiet && <p className='text-pretty'>{recap.quiet}</p>}
        {isShort && heroTile}
        {recap.needsYou.length > 0 && (
          <section className='space-y-1'>
            <SectionDivider label={recap.headline} />
            <ul
              ref={listRef}
              className='border-border divide-border divide-y overflow-hidden rounded-2xl border'
            >
              {rows.map((need) => {
                const card = cards.find((entry) => entry.id === need.id);
                const Icon = card ? HOME_CARD_ICONS[card.icon] : TriangleAlert;
                return (
                  <li key={need.id}>
                    <Button
                      type='button'
                      variant='tertiary'
                      className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-none px-3 py-1 text-left font-normal whitespace-normal focus-visible:outline-offset-[-2px]! focus-visible:ring-inset'
                      onClick={() => onOpenNeed(need)}
                    >
                      <Icon
                        className={join(
                          'size-5 shrink-0',
                          card && card.tone !== 'warning'
                            ? 'text-primary'
                            : 'text-(--runway-warning-ink)',
                        )}
                        aria-hidden='true'
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='line-clamp-2 text-sm leading-5 font-medium break-words'>
                          <MaskedText>{need.title}</MaskedText>
                        </span>
                        <span className='text-muted-foreground line-clamp-2 text-xs break-words'>
                          <MaskedText>{need.line}</MaskedText>
                        </span>
                      </span>
                      <ChevronRight
                        className='text-muted-foreground size-4 shrink-0'
                        aria-hidden='true'
                      />
                    </Button>
                  </li>
                );
              })}
              {more && (
                <li>
                  <Button
                    type='button'
                    variant='tertiary'
                    className='text-foreground! h-auto min-h-11 w-full justify-between rounded-none px-3 py-1 text-sm font-normal focus-visible:outline-offset-[-2px]! focus-visible:ring-inset'
                    onClick={expand}
                  >
                    {more.label}
                    <ChevronDown
                      className='text-muted-foreground size-4 shrink-0'
                      aria-hidden='true'
                    />
                  </Button>
                </li>
              )}
            </ul>
          </section>
        )}
        {recap.numbers.length > 0 && (
          <section className='space-y-1'>
            <SectionDivider label={RECAP_WORDS.numbers} />
            {!isShort && heroTile}
            <div
              className={join(
                'grid items-stretch gap-2',
                others.length > 1 && 'grid-cols-2',
              )}
            >
              {others.map((number) => (
                <NumberTile
                  key={number.id}
                  number={number}
                  onOpen={() => onOpenNumber(number.id)}
                />
              ))}
            </div>
          </section>
        )}
        {(recap.changed.length > 0 || sorted) && (
          <section className='space-y-1'>
            {recap.changed.length > 0 && (
              <SectionDivider
                label={recap.since ?? RECAP_WORDS.sinceYesterday}
              />
            )}
            <ul className='space-y-1 text-xs leading-4'>
              {recap.changed.map((change) => (
                <li
                  key={`${change.title}${change.detail}`}
                  className='text-pretty break-words'
                >
                  <ChangeLine change={change} onOpen={onOpenChange} />
                </li>
              ))}
            </ul>
            {sorted && (
              <Button
                type='button'
                variant='link'
                className='relative h-8 gap-1 p-0 text-sm after:absolute after:inset-x-0 after:-inset-y-1'
                onClick={() => onOpenCard(sorted)}
              >
                {sorted.title} while you were away
                <ChevronRight className='size-4' aria-hidden='true' />
              </Button>
            )}
          </section>
        )}
        <div className='py-4'>
          <Button
            type='button'
            variant='tertiary'
            className='text-muted-foreground! h-10 w-full text-xs font-normal'
            onClick={onTurnOff}
          >
            {isTurningOff ? RECAP_WORDS.turningOff : RECAP_WORDS.turnOff}
          </Button>
        </div>
      </div>
      <div className='form-footer'>
        <Button type='button' className='min-h-11 w-full' onClick={onClose}>
          {RECAP_WORDS.start}
        </Button>
      </div>
    </FormSheet>
  );
}

export default RecapSheet;
