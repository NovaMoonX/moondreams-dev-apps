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
import SwipeArea from '@/components/SwipeArea';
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
const STEP_BUTTON_CLASS =
  "bg-muted relative size-10 rounded-full p-0! before:absolute before:-inset-1 before:content-['']";

/** One receipt, opened on this device: the picture fitted to the width, a swipe or arrows to the purchase's other receipts, a download, and the way to remove it. While amounts are hidden it is a neutral tile that shows them, and while they are made up a tile that says why. */
function ReceiptViewer({ image, images, onMove, onBack }: ReceiptViewerProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const isPictureHidden = isHidden || isScrambled;
  const { url, isFailed } = useReceiptImageUrl(image, !isPictureHidden);
  const root = useRef<HTMLDivElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isTall, setIsTall] = useState(false);
  const index = images.findIndex((entry) => entry.id === image.id);
  const previous = index > 0 ? images[index - 1] : null;
  const next = index >= 0 ? (images[index + 1] ?? null) : null;
  const step = (direction: 1 | -1) => {
    const target = direction === 1 ? next : previous;
    if (target && !isBusy) onMove(target.id);
  };

  useLayoutEffect(() => {
    const scroller = findScrollParent(root.current);
    if (scroller) scroller.scrollTop = 0;
  }, []);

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
      <SwipeArea onSwipe={step}>
        <div data-sensitive=''>
          {isScrambled ? (
            <div className='bg-muted text-muted-foreground flex min-h-48 w-full flex-col items-center justify-center gap-2 rounded-2xl p-4 text-center'>
              <ReceiptText className='size-8' aria-hidden='true' />
              <span className='text-sm'>{MADE_UP_WORDS.receiptHidden}</span>
            </div>
          ) : isHidden ? (
            <Button
              type='button'
              variant='tertiary'
              className='bg-muted text-muted-foreground h-auto min-h-48 w-full flex-col gap-2 rounded-2xl whitespace-normal'
              onClick={toggle}
            >
              <ReceiptText className='size-8' aria-hidden='true' />
              <span className='text-sm'>{SPEND_WORDS.receiptHidden}</span>
            </Button>
          ) : url === null ? (
            <p className='text-muted-foreground text-sm'>
              {isFailed
                ? SPEND_WORDS.receiptOpenFailed
                : SPEND_WORDS.receiptOpening}
            </p>
          ) : (
            <div
              className={join(
                isTall &&
                  'border-border max-h-[min(65vh,calc(100dvh-18rem))] overflow-y-auto overscroll-contain rounded-2xl border',
              )}
            >
              <FallbackImage
                src={url}
                alt={SPEND_WORDS.receipt}
                fallback={
                  <p className='text-muted-foreground text-sm'>
                    {SPEND_WORDS.receiptOpenFailed}
                  </p>
                }
                onLoad={(event) =>
                  setIsTall(
                    event.currentTarget.naturalHeight >
                      event.currentTarget.naturalWidth * TALL_RATIO,
                  )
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
      </SwipeArea>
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
