import { Check } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ExternalLinkText from '@/components/ExternalLinkText';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { toMegabytes } from '@/lib/onDeviceText/config';
import AskFace from '@apps/runway/components/ask/AskFace';
import { ASK_WORDS } from '@apps/runway/constants';

// Only some browsers say what the connection is.
const isOnMobileData = () =>
  (navigator as Navigator & { connection?: { type?: string } }).connection
    ?.type === 'cellular';

interface AskIntroProps {
  model: OnDeviceText;
  onDone: () => void;
  onClose: () => void;
}

function AskIntro({ model, onDone, onClose }: AskIntroProps) {
  const offer = model.isStored ? null : (model.fit?.best ?? null);
  const size = offer === null ? null : `${toMegabytes(offer.sizeBytes)} MB`;
  const points = [
    ASK_WORDS.introOnPhone,
    ASK_WORDS.introOnlyAnswers,
    ASK_WORDS.introNoInternet,
    ...(size === null ? [] : [ASK_WORDS.introSize(size)]),
  ];

  const isCostly = model.fit?.isSavingData === true || isOnMobileData();

  return (
    <div className='space-y-4'>
      <div className='flex flex-col items-center gap-3 text-center'>
        <AskFace size='lg' isBlinking />
        <p className='text-xl font-semibold text-balance' aria-hidden='true'>
          {ASK_WORDS.introTitle}
        </p>
        <p className='text-muted-foreground text-sm text-balance'>
          {ASK_WORDS.introLine}
        </p>
      </div>
      <ul className='border-border space-y-3 rounded-2xl border p-4'>
        {points.map((point) => (
          <li key={point} className='flex gap-3 text-sm'>
            <Check
              className='text-primary mt-0.5 size-4 shrink-0'
              aria-hidden='true'
            />
            <span>{point}</span>
          </li>
        ))}
      </ul>
      {offer !== null && (
        <div className='text-muted-foreground space-y-1 text-center text-sm'>
          <p className={isCostly ? 'text-foreground font-medium' : undefined}>
            {isCostly ? ASK_WORDS.savingData : ASK_WORDS.wifi}
          </p>
          <ExternalLinkText
            href={offer.licenceUrl}
            label={offer.licence}
            className='min-h-10'
          />
        </div>
      )}
      <div className='form-footer space-y-2'>
        {offer === null || size === null ? (
          <Button type='button' className='min-h-11 w-full' onClick={onDone}>
            {ASK_WORDS.start}
          </Button>
        ) : (
          <Button
            type='button'
            className='min-h-11 w-full'
            onClick={() => {
              model.download(offer.id);
              onDone();
            }}
          >
            {ASK_WORDS.download(size)}
          </Button>
        )}
        <Button
          type='button'
          variant='outline'
          className='min-h-11 w-full'
          // With a download on offer, saying no still leads to the questions.
          onClick={offer === null ? onClose : onDone}
        >
          {ASK_WORDS.notNow}
        </Button>
      </div>
    </div>
  );
}

export default AskIntro;
