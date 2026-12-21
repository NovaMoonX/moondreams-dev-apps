import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import FallbackImage from '@/components/FallbackImage';
import { getDefaultEventMark, getEventMarkView, type EventMarkView, type MarkableEvent } from '@apps/waypoint/utils/eventMark';

interface EventMarkProps {
  event: MarkableEvent;
  size?: 28 | 40;
  /** Makes the tile a button that opens "Choose a mark". */
  onClick?: () => void;
  className?: string;
}

const SIZES = {
  40: { box: 'size-10 rounded-xl', emoji: 'text-[22px]', icon: 'size-5' },
  28: { box: 'size-7 rounded-[9px]', emoji: 'text-base', icon: 'size-4' },
} as const;

/** The square mark an event wears: its photo, else the emoji chosen for it, else a line icon picked from its words and kind. */
function EventMark({ event, size = 40, onClick, className }: EventMarkProps) {
  const sizes = SIZES[size];
  const view = getEventMarkView(event);
  const renderContent = (shown: EventMarkView): ReactNode => {
    if (shown.kind === 'emoji') {
      return (
        <span aria-hidden='true' className={join('leading-none', sizes.emoji)}>
          {shown.emoji}
        </span>
      );
    }
    if (shown.kind === 'icon') {
      return <shown.Icon aria-hidden='true' className={join('text-secondary-foreground', sizes.icon)} />;
    }
    return null;
  };
  const withoutPhoto = (): EventMarkView => {
    const emoji = event.markEmoji ?? null;
    const chosen = getEventMarkView({ ...event, links: [], linkPreview: null, place: null });
    return emoji !== null && chosen.kind === 'emoji'
      ? chosen
      : { kind: 'icon', Icon: getDefaultEventMark(event) };
  };
  const tile = (
    <span
      aria-hidden={onClick ? undefined : 'true'}
      className={join(
        'bg-secondary relative flex shrink-0 items-center justify-center overflow-hidden',
        sizes.box,
        view.kind === 'dashed' && 'border-muted-foreground/60 border border-dashed bg-transparent',
        className,
      )}
    >
      {view.kind === 'photo' ? (
        <FallbackImage
          src={view.url}
          alt=''
          className='size-full object-cover'
          fallback={renderContent(withoutPhoto())}
        />
      ) : (
        renderContent(view)
      )}
    </span>
  );

  if (!onClick) return tile;
  return (
    <Button
      type='button'
      variant='base'
      size='stripped'
      aria-label={`Choose a mark for ${event.title}`}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation();
        onClick();
      }}
      className='hover:ring-border shrink-0 rounded-xl hover:ring-2'
    >
      {tile}
    </Button>
  );
}

export default EventMark;
