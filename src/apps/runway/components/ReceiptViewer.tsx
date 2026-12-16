import { useLayoutEffect, useRef, useState } from 'react';
import { Download, ReceiptText, Trash2 } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackLink from '@/components/BackLink';
import DebugDetails from '@/components/DebugDetails';
import FallbackImage from '@/components/FallbackImage';
import ImageViewer from '@/components/ImageViewer';
import SnapCarousel from '@/components/SnapCarousel';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { getErrorMessage } from '@/utils/errorUtils';
import { MADE_UP_WORDS, SPEND_WORDS } from '@apps/runway/constants';
import {
  forgetReceiptImage,
  useReceiptImageUrl,
  useReceiptImageUrls,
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
/** Every receipt fills one box of this height, so the rows under it never move between receipts. */
const STAGE_CLASS = 'h-[min(55vh,calc(100dvh-20rem))] min-h-56';
const HELD_BOX_CLASS =
  'bg-muted text-muted-foreground flex size-full flex-col items-center justify-center gap-2 rounded-2xl p-4 text-center';

interface ReceiptSlideProps {
  image: OpenReceiptImage;
  /** False until the person comes near it, so a purchase's other receipts open only as they are reached. */
  isNear: boolean;
  onOpenFullScreen: () => void;
}

/** One receipt's picture in the row; a tap opens it full screen. It holds a tile of the same place until its picture is drawn, so nothing blanks or jumps while it opens. */
function ReceiptSlide({ image, isNear, onOpenFullScreen }: ReceiptSlideProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const isPictureHidden = isHidden || isScrambled;
  const { url, isFailed } = useReceiptImageUrl(
    image,
    isNear && !isPictureHidden,
  );
  const [drawn, setDrawn] = useState<{ url: string; isTall: boolean } | null>(
    null,
  );
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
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
        className='bg-muted text-muted-foreground size-full flex-col gap-2 rounded-2xl whitespace-normal'
        onClick={toggle}
      >
        <ReceiptText className='size-8' aria-hidden='true' />
        <span className='text-sm'>{SPEND_WORDS.receiptHidden}</span>
      </Button>
    );
  }
  if (isFailed || (url !== null && brokenUrl === url)) return failed;
  return (
    <div className='border-border bg-muted relative size-full overflow-hidden rounded-2xl border'>
      {!isDrawn && (
        <div className={join(HELD_BOX_CLASS, 'absolute inset-0')}>
          <ReceiptText className='size-8' aria-hidden='true' />
          <span className='text-sm'>{SPEND_WORDS.receiptOpening}</span>
        </div>
      )}
      {url !== null && (
        <div
          className={join(
            'size-full',
            !isDrawn && 'opacity-0',
            isTall && 'overflow-x-hidden overflow-y-auto overscroll-y-contain',
          )}
        >
          <Button
            type='button'
            variant='tertiary'
            aria-label={SPEND_WORDS.openReceiptFullScreen}
            className={join(
              'block w-full rounded-none p-0!',
              isTall ? 'h-auto' : 'h-full',
            )}
            onClick={() => {
              if (isDrawn) onOpenFullScreen();
            }}
          >
            <FallbackImage
              src={url}
              alt={SPEND_WORDS.receipt}
              loading='eager'
              onError={() => setBrokenUrl(url)}
              onLoad={(event) =>
                setDrawn({
                  url,
                  isTall:
                    event.currentTarget.naturalHeight >
                    event.currentTarget.naturalWidth * TALL_RATIO,
                })
              }
              draggable={false}
              className={
                isTall ? 'block h-auto w-full' : 'size-full object-contain'
              }
            />
          </Button>
        </div>
      )}
    </div>
  );
}

interface ReceiptFullScreenProps {
  images: OpenReceiptImage[];
  startId: string;
  /** While true each receipt is a note in place of its picture, and nothing is opened. */
  isHidden: boolean;
  heldNote: string;
  onClose: (imageId: string | null) => void;
}

/** Every receipt on the purchase full screen, starting at the one tapped; a swipe or the arrows step between them, the tapped one opening first and then its neighbours outward. */
function ReceiptFullScreen({
  images,
  startId,
  isHidden,
  heldNote,
  onClose,
}: ReceiptFullScreenProps) {
  const start = Math.max(
    0,
    images.findIndex((entry) => entry.id === startId),
  );
  const byNearness = images
    .map((entry, index) => ({ entry, distance: Math.abs(index - start) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ entry }) => entry);
  const urls = useReceiptImageUrls(byNearness, !isHidden);
  return (
    <ImageViewer
      startIndex={start}
      label={SPEND_WORDS.receipts}
      slides={images.map((entry) => ({
        caption: SPEND_WORDS.receipt,
        pictures: [
          {
            src: urls[entry.id]?.url ?? null,
            isFailed: urls[entry.id]?.isFailed ?? false,
            heldNote: isHidden ? heldNote : undefined,
            label: null,
          },
        ],
      }))}
      onClose={(index) => onClose(images[index]?.id ?? null)}
    />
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
  const [isBusy, setIsBusy] = useState(false);
  const [fullScreenId, setFullScreenId] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; raw: string } | null>(
    null,
  );
  const byId = new Map(images.map((entry) => [entry.id, entry]));

  const move = (id: string) => {
    setError(null);
    onMove(id);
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
      setError({
        text: getErrorMessage(removeError, SPEND_WORDS.receiptRemoveFailed),
        raw: String(removeError),
      });
      setIsBusy(false);
    }
  };

  return (
    <div ref={root} className='space-y-4'>
      <BackLink onBack={onBack} />
      <div data-sensitive=''>
        <SnapCarousel
          ids={images.map((entry) => entry.id)}
          currentId={image.id}
          onMove={move}
          slideClassName={STAGE_CLASS}
          previousLabel={SPEND_WORDS.previousReceipt}
          nextLabel={SPEND_WORDS.nextReceipt}
          positionLabel={SPEND_WORDS.receiptPosition}
          isLocked={isBusy}
          renderSlide={(id, isNear) => {
            const entry = byId.get(id);
            return entry ? (
              <ReceiptSlide
                image={entry}
                isNear={isNear}
                onOpenFullScreen={() => setFullScreenId(entry.id)}
              />
            ) : null;
          }}
        />
      </div>
      {fullScreenId !== null && (
        <ReceiptFullScreen
          images={images}
          startId={fullScreenId}
          isHidden={isPictureHidden}
          heldNote={
            isScrambled
              ? MADE_UP_WORDS.receiptHidden
              : SPEND_WORDS.receiptHiddenFullScreen
          }
          onClose={(lastId) => {
            setFullScreenId(null);
            if (lastId !== null && lastId !== image.id) move(lastId);
          }}
        />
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
        <div className='space-y-2'>
          <p className='text-destructive text-sm' role='alert'>
            {error.text}
          </p>
          <DebugDetails message={error.raw} />
        </div>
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
