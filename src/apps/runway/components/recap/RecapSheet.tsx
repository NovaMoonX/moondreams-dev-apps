import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import FormSheet from '@/components/FormSheet';
import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { HOME_WORDS, RECAP_WORDS } from '@apps/runway/constants';
import type { Recap, RecapNumber } from '@apps/runway/recap/types';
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

interface NumberTileProps {
  number: RecapNumber;
  isHero?: boolean;
  onOpen: () => void;
}

function NumberTile({ number, isHero = false, onOpen }: NumberTileProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className={join(
        'border-border text-foreground! h-auto w-full flex-col items-start justify-start gap-0 rounded-2xl border px-3 py-1 text-left font-normal whitespace-normal',
        isHero && 'bg-accent',
      )}
      onClick={onOpen}
    >
      <span className='text-muted-foreground flex w-full items-center justify-between text-xs font-medium'>
        {number.label}
        <ChevronRight className='size-4' aria-hidden='true' />
      </span>
      <span className={join(isHero && 'flex flex-wrap items-baseline gap-x-2')}>
        <span
          className={join(
            'block font-semibold tracking-tight break-words tabular-nums',
            isHero ? 'text-2xl' : 'text-base',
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

interface RecapSheetProps {
  recap: Recap;
  cards: readonly HomeCard[];
  greeting: string;
  date: string;
  asOf: string | null;
  sorted: HomeCard | null;
  onClose: () => void;
  onTurnOff: () => void;
  onOpenCard: (card: HomeCard) => void;
  onOpenHome: () => void;
  onOpenNumber: (id: RecapNumber['id']) => void;
}

function RecapSheet({
  recap,
  cards,
  greeting,
  date,
  asOf,
  sorted,
  onClose,
  onTurnOff,
  onOpenCard,
  onOpenHome,
  onOpenNumber,
}: RecapSheetProps) {
  const hero = recap.numbers.find((number) => number.id === 'free');
  const others = recap.numbers.filter((number) => number.id !== 'free');

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      title={greeting}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-1.5'>
        <p className='text-muted-foreground -mt-3 text-sm'>
          {asOf === null ? date : `${date} · ${asOf}`}
        </p>
        {recap.quiet && <p className='text-pretty'>{recap.quiet}</p>}
        {recap.needsYou.length > 0 && (
          <section className='space-y-1'>
            <SectionDivider
              label={recap.headline}
              trailing={
                recap.more && (
                  <Button
                    type='button'
                    variant='link'
                    className='relative h-auto p-0 text-xs after:absolute after:-inset-x-1 after:-inset-y-3'
                    onClick={onOpenHome}
                  >
                    {recap.more.label}
                  </Button>
                )
              }
            />
            <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
              {recap.needsYou.map((need) => {
                const card = cards.find((entry) => entry.id === need.id);
                const Icon = card ? HOME_CARD_ICONS[card.icon] : TriangleAlert;
                return (
                  <li key={need.id}>
                    <Button
                      type='button'
                      variant='tertiary'
                      className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-none px-3 py-1 text-left font-normal whitespace-normal'
                      onClick={() => (card ? onOpenCard(card) : onOpenHome())}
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
                        <span className='line-clamp-1 text-sm leading-5 font-medium break-all'>
                          <MaskedText>{need.title}</MaskedText>
                        </span>
                        <span className='text-muted-foreground line-clamp-1 text-xs break-all'>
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
            </ul>
          </section>
        )}
        {recap.numbers.length > 0 && (
          <section className='space-y-1'>
            <SectionDivider label={RECAP_WORDS.numbers} />
            {hero && (
              <NumberTile
                number={hero}
                isHero
                onOpen={() => onOpenNumber(hero.id)}
              />
            )}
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
            <SectionDivider label={recap.since ?? RECAP_WORDS.sinceYesterday} />
            <ul className='space-y-1 text-xs leading-4'>
              {recap.changed.map((line) => (
                <li key={line} className='text-pretty break-words'>
                  <MaskedText>{line}</MaskedText>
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
      </div>
      <div className='form-footer space-y-0.5'>
        <Button type='button' className='min-h-11 w-full' onClick={onClose}>
          {RECAP_WORDS.start}
        </Button>
        <Button
          type='button'
          variant='tertiary'
          className='text-muted-foreground! relative h-8 w-full text-xs font-normal after:absolute after:inset-x-0 after:-inset-y-1'
          onClick={onTurnOff}
        >
          {RECAP_WORDS.turnOff}
        </Button>
      </div>
    </FormSheet>
  );
}

export default RecapSheet;
