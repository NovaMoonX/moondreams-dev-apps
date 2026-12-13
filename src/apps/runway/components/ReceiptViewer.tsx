import { useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ReceiptText,
  Trash2,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackLink from '@/components/BackLink';
import FallbackImage from '@/components/FallbackImage';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { getErrorMessage } from '@/utils/errorUtils';
import { MADE_UP_WORDS, SPEND_WORDS } from '@apps/runway/constants';
import {
  forgetReceiptImage,
  useReceiptImageUrl,
} from '@apps/runway/hooks/useReceiptImageUrl';
import { removeReceiptImage } from '@apps/runway/store/actions/receiptActions';
import type { OpenReceiptImage } from '@apps/runway/types';
import { findScrollParent } from '@apps/runway/utils/receiptFiles';

interface ReceiptViewerProps {
  image: OpenReceiptImage;
  /** Every receipt on the purchase, in order, so a swipe or the arrows move between them. */
  images: OpenReceiptImage[];
  onMove: (imageId: string) => void;
  onBack: () => void;
}

/** A picture taller than this many widths (a long email) scrolls at full width instead of shrinking to fit. */
const TALL_RATIO = 2.2;
/** Page shows between two receipts while they slide, so their edges never touch. */
const SLIDE_GAP_PX = 24;
const STEP_BUTTON_CLASS =
  "bg-muted relative size-10 rounded-full p-0! before:absolute before:-inset-1 before:content-['']";
const HELD_BOX_CLASS =
  'bg-muted text-muted-foreground flex min-h-48 w-full flex-col items-center justify-center gap-2 rounded-2xl p-4 text-center';

const isReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const nearIds = (images: OpenReceiptImage[], at: number) =>
  images.slice(Math.max(0, at - 1), at + 2).map((entry) => entry.id);

interface ReceiptSlideProps {
  image: OpenReceiptImage;
  /** False until the person comes near it, so a purchase's other receipts open only as they are reached. */
  isNear: boolean;
}

/** One receipt's picture in the row. It holds a tile of the same place until its picture is drawn, so nothing blanks or jumps while it opens. */
function ReceiptSlide({ image, isNear }: ReceiptSlideProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const isPictureHidden = isHidden || isScrambled;
  const { url, isFailed } = useReceiptImageUrl(
    image,
    isNear && !isPictureHidden,
  );
  const [drawn, setDrawn] = useState<{ url: string; isTall: boolean } | null>(
    null,
  );
  const isDrawn = url !== null && drawn?.url === url;
  const isTall = isDrawn && drawn.isTall;
  const failed = (
    <div className={HELD_BOX_CLASS}>
      <ReceiptText className='size-8' aria-hidden='true' />
      <span className='text-sm'>{SPEND_WORDS.receiptOpenFailed}</span>
    </div>
  );

  if (isScrambled) {
    return (
      <div className={HELD_BOX_CLASS}>
        <ReceiptText className='size-8' aria-hidden='true' />
        <span className='text-sm'>{MADE_UP_WORDS.receiptHidden}</span>
      </div>
    );
  }
  if (isHidden) {
    return (
      <Button
        type='button'
        variant='tertiary'
        className='bg-muted text-muted-foreground h-auto min-h-48 w-full flex-col gap-2 rounded-2xl whitespace-normal'
        onClick={toggle}
      >
        <ReceiptText className='size-8' aria-hidden='true' />
        <span className='text-sm'>{SPEND_WORDS.receiptHidden}</span>
      </Button>
    );
  }
  if (isFailed) return failed;
  return (
    <div className='relative'>
      {!isDrawn && (
        <div className={HELD_BOX_CLASS}>
          <ReceiptText className='size-8' aria-hidden='true' />
          <span className='text-sm'>{SPEND_WORDS.receiptOpening}</span>
        </div>
      )}
      {url !== null && (
        <div
          className={join(
            !isDrawn && 'pointer-events-none absolute inset-x-0 top-0 opacity-0',
            isTall &&
              'border-border max-h-[min(65vh,calc(100dvh-18rem))] overflow-y-auto overscroll-contain rounded-2xl border',
          )}
        >
          <FallbackImage
            src={url}
            alt={SPEND_WORDS.receipt}
            loading='eager'
            fallback={failed}
            onLoad={(event) =>
              setDrawn({
                url,
                isTall:
                  event.currentTarget.naturalHeight >
                  event.currentTarget.naturalWidth * TALL_RATIO,
              })
            }
            className={
              isTall
                ? 'block h-auto w-full'
                : 'border-border mx-auto h-auto max-h-[60vh] w-auto max-w-full rounded-2xl border object-contain'
            }
          />
        </div>
      )}
    </div>
  );
}

/** One receipt, opened on this device, in a row of the purchase's receipts that follows the finger and snaps one at a time like a photo carousel, with arrows, a download, and the way to remove it. While amounts are hidden each is a neutral tile that shows them, and while they are made up a tile that says why. */
function ReceiptViewer({ image, images, onMove, onBack }: ReceiptViewerProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const { isHidden, isScrambled } = useValuesHidden();
  const isPictureHidden = isHidden || isScrambled;
  const { url } = useReceiptImageUrl(image, !isPictureHidden);
  const root = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const index = images.findIndex((entry) => entry.id === image.id);
  const [reached, setReached] = useState<ReadonlySet<string>>(
    () => new Set(nearIds(images, index)),
  );
  const previous = index > 0 ? images[index - 1] : null;
  const next = index >= 0 ? (images[index + 1] ?? null) : null;

  const getStep = (track: HTMLElement) => track.clientWidth + SLIDE_GAP_PX;

  const step = (direction: 1 | -1) => {
    const track = trackRef.current;
    const target = index + direction;
    if (!track || isBusy || !images[target]) return;
    track.scrollTo({
      left: target * getStep(track),
      behavior: isReducedMotion() ? 'auto' : 'smooth',
    });
  };

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const at = Math.round(track.scrollLeft / getStep(track));
    const landed = images[at];
    if (!landed || landed.id === image.id) return;
    const near = nearIds(images, at);
    if (near.some((id) => !reached.has(id)))
      setReached((known) => new Set([...known, ...near]));
    setError(null);
    onMove(landed.id);
  };

  useLayoutEffect(() => {
    const scroller = findScrollParent(root.current);
    if (scroller) scroller.scrollTop = 0;
  }, []);

  // The row stands on the open receipt, and is as tall as it, easing between heights as the next one slides in.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const slide = track?.children[index];
    if (!track || !(slide instanceof HTMLElement)) return;
    if (Math.round(track.scrollLeft / getStep(track)) !== index)
      track.scrollLeft = index * getStep(track);
    const fit = () => {
      track.style.height = `${slide.offsetHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(slide);
    return () => observer.disconnect();
  }, [index, images.length]);

  const download = () => {
    if (url === null) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = image.fileName ?? SPEND_WORDS.receiptDownloadName;
    link.click();
  };

  const remove = async () => {
    if (!user || isBusy) return;
    const isConfirmed = await confirm({
      title: SPEND_WORDS.removeReceiptTitle,
      message: SPEND_WORDS.removeReceiptMessage,
      confirmText: SPEND_WORDS.removeReceipt,
      destructive: true,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    setError(null);
    try {
      await removeReceiptImage(user.uid, image);
      forgetReceiptImage(image.id);
      addToast({ title: SPEND_WORDS.receiptRemoved, type: 'success' });
      onBack();
    } catch (removeError) {
      setError(getErrorMessage(removeError, SPEND_WORDS.receiptRemoveFailed));
      setIsBusy(false);
    }
  };

  return (
    <div ref={root} className='space-y-4'>
      <BackLink onBack={onBack} />
      <div
        ref={trackRef}
        data-no-swipe=''
        data-sensitive=''
        className='flex snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] transition-[height] duration-200 ease-out motion-reduce:transition-none [&::-webkit-scrollbar]:hidden'
        style={{ columnGap: SLIDE_GAP_PX }}
        onScroll={handleScroll}
      >
        {images.map((entry) => (
          <div
            key={entry.id}
            className='w-full shrink-0 snap-center snap-always'
            inert={entry.id !== image.id}
          >
            <ReceiptSlide image={entry} isNear={reached.has(entry.id)} />
          </div>
        ))}
      </div>
      {images.length > 1 && index >= 0 && (
        <div className='flex items-center justify-center gap-3'>
          <Button
            type='button'
            variant='tertiary'
            className={STEP_BUTTON_CLASS}
            aria-label={SPEND_WORDS.previousReceipt}
            disabled={previous === null || isBusy}
            onClick={() => step(-1)}
          >
            <ChevronLeft className='size-5' aria-hidden='true' />
          </Button>
          <span
            className='text-muted-foreground min-w-14 text-center text-sm tabular-nums'
            aria-live='polite'
          >
            {SPEND_WORDS.receiptPosition(index + 1, images.length)}
          </span>
          <Button
            type='button'
            variant='tertiary'
            className={STEP_BUTTON_CLASS}
            aria-label={SPEND_WORDS.nextReceipt}
            disabled={next === null || isBusy}
            onClick={() => step(1)}
          >
            <ChevronRight className='size-5' aria-hidden='true' />
          </Button>
        </div>
      )}
      {!isPictureHidden && (
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={<Download />}
            label={SPEND_WORDS.downloadReceipt}
            isDisabled={url === null}
            onClick={download}
          />
        </ActionGroup>
      )}
      {error && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
      <ActionRow
        isRoomy
        isDestructive
        icon={<Trash2 />}
        label={SPEND_WORDS.removeReceipt}
        isDisabled={isBusy}
        onClick={() => void remove()}
      />
    </div>
  );
}

export default ReceiptViewer;
