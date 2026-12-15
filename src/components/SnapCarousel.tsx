import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

/** Page shows between two slides while they move, so their edges never touch. */
const SLIDE_GAP_PX = 24;
const ARROW_CLASS =
  "absolute top-1/2 size-10 -translate-y-1/2 before:absolute before:-inset-1 before:content-['']";

const isReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const nearIds = (ids: readonly string[], at: number) =>
  ids.slice(Math.max(0, at - 1), at + 2);

interface SnapCarouselProps {
  /** The items in order; each id names one slide. */
  ids: readonly string[];
  currentId: string;
  /** Called with the slide that now fills the row, from a swipe or an arrow. */
  onMove: (id: string) => void;
  /** Draws one slide. `isNear` is false until the person comes within one slide of it, so its content can wait to load. */
  renderSlide: (id: string, isNear: boolean) => ReactNode;
  /** The box every slide fills: one fixed height, so nothing around the row moves between slides. */
  slideClassName: string;
  previousLabel: string;
  nextLabel: string;
  /** The "2 of 5" over the slide's corner. */
  positionLabel: (at: number, total: number) => string;
  /** While true the row neither swipes nor steps (an action on the open slide is running). */
  isLocked?: boolean;
}

/** A sideways row of slides that follows the finger and snaps one at a time like a photo carousel, with arrows over its sides and its position over a corner. Every slide has the same box, each is drawn once the person is one slide away, and the open one is never remounted, so stepping never blanks or moves what is around it. */
function SnapCarousel({
  ids,
  currentId,
  onMove,
  renderSlide,
  slideClassName,
  previousLabel,
  nextLabel,
  positionLabel,
  isLocked = false,
}: SnapCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const index = ids.indexOf(currentId);
  const [reached, setReached] = useState<ReadonlySet<string>>(
    () => new Set(nearIds(ids, index)),
  );

  const getStep = (track: HTMLElement) => track.clientWidth + SLIDE_GAP_PX;

  const step = (direction: 1 | -1) => {
    const track = trackRef.current;
    const target = index + direction;
    if (!track || isLocked || target < 0 || target >= ids.length) return;
    track.scrollTo({
      left: target * getStep(track),
      behavior: isReducedMotion() ? 'auto' : 'smooth',
    });
  };

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const at = Math.round(track.scrollLeft / getStep(track));
    const landed = ids[at];
    if (landed === undefined || landed === currentId) return;
    const near = nearIds(ids, at);
    if (near.some((id) => !reached.has(id)))
      setReached((known) => new Set([...known, ...near]));
    onMove(landed);
  };

  // The row stands on the open slide, and stays on it when its width changes (a turned phone).
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || index < 0) return;
    const align = () => {
      if (Math.round(track.scrollLeft / getStep(track)) !== index)
        track.scrollLeft = index * getStep(track);
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(track);
    return () => observer.disconnect();
  }, [index, ids.length]);

  return (
    <div className='relative'>
      <div
        ref={trackRef}
        data-no-swipe=''
        className={join(
          'flex snap-x snap-mandatory [scrollbar-width:none] overflow-y-hidden overscroll-x-contain [&::-webkit-scrollbar]:hidden',
          isLocked ? 'overflow-x-hidden' : 'overflow-x-auto',
        )}
        style={{ columnGap: SLIDE_GAP_PX }}
        onScroll={handleScroll}
      >
        {ids.map((id, position) => (
          <div
            key={id}
            className={join(
              'w-full shrink-0 snap-center snap-always',
              slideClassName,
            )}
            inert={id !== currentId}
          >
            {renderSlide(
              id,
              reached.has(id) || Math.abs(position - index) <= 1,
            )}
          </div>
        ))}
      </div>
      {ids.length > 1 && index >= 0 && (
        <>
          <p
            className='pointer-events-none absolute top-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white tabular-nums'
            aria-live='polite'
          >
            {positionLabel(index + 1, ids.length)}
          </p>
          {index > 0 && (
            <Button
              type='button'
              variant='secondary'
              size='icon'
              rounded='full'
              aria-label={previousLabel}
              className={join(ARROW_CLASS, 'left-2')}
              onClick={() => step(-1)}
            >
              <ChevronLeft className='size-5' aria-hidden='true' />
            </Button>
          )}
          {index < ids.length - 1 && (
            <Button
              type='button'
              variant='secondary'
              size='icon'
              rounded='full'
              aria-label={nextLabel}
              className={join(ARROW_CLASS, 'right-2')}
              onClick={() => step(1)}
            >
              <ChevronRight className='size-5' aria-hidden='true' />
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export default SnapCarousel;
