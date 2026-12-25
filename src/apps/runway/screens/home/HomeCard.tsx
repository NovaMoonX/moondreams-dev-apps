import { ChevronRight, X } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import WorkingRing from '@/components/WorkingRing';
import AskFace from '@apps/runway/components/ask/AskFace';
import { HOME_CARD_WORDS } from '@apps/runway/constants';
import { HOME_CARD_ICONS } from '@apps/runway/screens/home/homeCardIcons';
import type { HomeCard as HomeCardData } from '@apps/runway/utils/homeCards';

const TONES: Record<HomeCardData['tone'], { card: string; icon: string }> = {
  plain: {
    card: 'bg-card border-border',
    icon: 'bg-accent text-accent-foreground',
  },
  warning: {
    card: 'bg-card border-(--runway-warning-edge)',
    icon: 'bg-(--runway-warning-soft) text-(--runway-warning-ink)',
  },
  pay: {
    card: 'bg-[color-mix(in_oklab,var(--runway-free-tint)_45%,var(--color-card))] border-(--runway-free-ink)/35',
    icon: 'bg-(--runway-free-tint) text-(--runway-free-ink)',
  },
};

const ACT_WORDS = {
  moveDone: HOME_CARD_WORDS.done,
  cardPaid: HOME_CARD_WORDS.paid,
};

const hasFigure = (text: string) => text.includes('$');

interface HomeCardProps {
  card: HomeCardData;
  isBusy?: boolean;
  onOpen: () => void;
  onAct?: () => void;
  /** Only a card that asks for nothing can be put away. */
  onClose: (() => void) | null;
}

function HomeCard({
  card,
  isBusy = false,
  onOpen,
  onAct,
  onClose,
}: HomeCardProps) {
  const Icon = HOME_CARD_ICONS[card.icon];
  const look = TONES[card.tone];
  const text = (value: string) =>
    hasFigure(value) ? <SensitiveValue>{value}</SensitiveValue> : value;

  return (
    <div className={join('relative flex h-32 rounded-2xl border', look.card)}>
      <Button
        type='button'
        variant='tertiary'
        data-home-card={card.id}
        className={join(
          'text-foreground! hover:bg-muted/60 h-full min-w-0 flex-1 items-center justify-start gap-3 rounded-2xl px-3! py-2 text-left font-normal whitespace-normal',
          card.act && 'pr-2!',
        )}
        onClick={onOpen}
      >
        <WorkingRing
          isWorking={isBusy}
          className={join('rounded-xl', card.act && 'max-[359px]:hidden')}
        >
          <span
            className={join(
              'grid size-11 shrink-0 place-items-center rounded-xl',
              card.kind !== 'askRunway' && look.icon,
            )}
            aria-hidden='true'
          >
            {card.kind === 'askRunway' ? (
              <AskFace size='md' />
            ) : (
              <Icon className='size-5' />
            )}
          </span>
        </WorkingRing>
        <span className='min-w-0 flex-1'>
          <span
            className={join(
              'text-muted-foreground line-clamp-1 text-xs font-semibold',
              onClose && 'pr-6',
            )}
          >
            {card.eyebrow}
          </span>
          <span
            className={join(
              'line-clamp-2 text-base leading-5 font-semibold wrap-break-word',
              onClose && 'pr-2',
            )}
          >
            {text(card.title)}
          </span>
          {card.line !== '' && (
            <span className='text-muted-foreground mt-0.5 line-clamp-2 text-sm leading-[1.125rem] wrap-break-word'>
              {text(card.line)}
            </span>
          )}
        </span>
        {!card.act && (
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        )}
      </Button>
      {card.act && (
        <Button
          type='button'
          className='mr-3 h-10 shrink-0 self-center px-3'
          aria-label={`${ACT_WORDS[card.act.kind]}: ${card.eyebrow}, ${card.title}`}
          onClick={onAct}
        >
          {ACT_WORDS[card.act.kind]}
        </Button>
      )}
      {onClose && (
        <Button
          type='button'
          variant='tertiary'
          size='icon'
          className='text-muted-foreground! absolute top-0 right-0 size-10 min-w-10 rounded-full p-0'
          aria-label={`${HOME_CARD_WORDS.close} ${card.title}`}
          onClick={onClose}
        >
          <X className='size-4' aria-hidden='true' />
        </Button>
      )}
    </div>
  );
}

export default HomeCard;
