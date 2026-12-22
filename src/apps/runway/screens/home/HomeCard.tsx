import {
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  CreditCard,
  FilePen,
  Landmark,
  Lightbulb,
  Mail,
  Receipt,
  ShoppingBag,
  Sparkles,
  Tag,
  TriangleAlert,
  X,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import { HOME_CARD_WORDS } from '@apps/runway/constants';
import type {
  HomeCard as HomeCardData,
  HomeCardIcon,
} from '@apps/runway/utils/homeCards';

const ICONS: Record<HomeCardIcon, typeof Banknote> = {
  pay: Banknote,
  bank: Landmark,
  bill: Receipt,
  card: CreditCard,
  move: ArrowLeftRight,
  email: Mail,
  purchase: ShoppingBag,
  warning: TriangleAlert,
  horizon: CalendarClock,
  account: Landmark,
  done: CircleCheck,
  rule: Tag,
  draft: FilePen,
  nudge: Lightbulb,
  new: Sparkles,
};

const hasFigure = (text: string) => text.includes('$');

interface HomeCardProps {
  card: HomeCardData;
  onOpen: () => void;
  /** Only a card that asks for nothing can be put away. */
  onClose: (() => void) | null;
}

/** One thing waiting on the person, the same height whatever it says; the whole card is the door. */
function HomeCard({ card, onOpen, onClose }: HomeCardProps) {
  const Icon = ICONS[card.icon];
  const isWarning = card.tone === 'warning';
  const text = (value: string) =>
    hasFigure(value) ? <SensitiveValue>{value}</SensitiveValue> : value;

  return (
    <div
      className={join(
        'bg-card relative flex h-32 rounded-2xl border',
        isWarning ? 'border-(--runway-warning-edge)' : 'border-border',
      )}
    >
      <Button
        type='button'
        variant='tertiary'
        data-home-card={card.id}
        className='text-foreground! hover:bg-muted/60 h-full w-full min-w-0 items-center justify-start gap-3 rounded-2xl px-3! py-2 text-left font-normal whitespace-normal'
        onClick={onOpen}
      >
        <span
          className={join(
            'grid size-11 shrink-0 place-items-center rounded-xl',
            isWarning
              ? 'bg-(--runway-warning-soft) text-(--runway-warning-ink)'
              : 'bg-accent text-accent-foreground',
          )}
          aria-hidden='true'
        >
          <Icon className='size-5' />
        </span>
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
        <ChevronRight
          className='text-muted-foreground size-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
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
