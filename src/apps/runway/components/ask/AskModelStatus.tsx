import { Button } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { toMegabytes } from '@/lib/onDeviceText/config';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskModelStatusProps {
  model: OnDeviceText;
}

function AskModelStatus({ model }: AskModelStatusProps) {
  const retry = model.version ?? model.fit?.best ?? null;

  if (model.isDownloading) {
    const { loadedBytes, totalBytes } = model;
    const percent =
      totalBytes > 0 ? Math.round((loadedBytes / totalBytes) * 100) : 0;
    const label =
      totalBytes > 0
        ? ASK_WORDS.downloadingOf(
            toMegabytes(loadedBytes),
            toMegabytes(totalBytes),
          )
        : ASK_WORDS.downloading;
    return (
      <div className='flex items-center gap-3'>
        <div className='min-w-0 flex-1 space-y-1.5'>
          {/* Only the start is announced; the count would be read out at every step. */}
          <span className='sr-only' role='status'>
            {ASK_WORDS.downloading}
          </span>
          <p className='text-muted-foreground text-xs tabular-nums'>{label}</p>
          <div
            role='progressbar'
            aria-label={ASK_WORDS.downloading}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className='bg-muted h-1 overflow-hidden rounded-full'
          >
            <div
              className='bg-primary h-full rounded-full'
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        <Button
          type='button'
          variant='tertiary'
          className='min-h-10 shrink-0'
          onClick={model.cancel}
        >
          {ASK_WORDS.cancel}
        </Button>
      </div>
    );
  }
  if (model.problem === null || retry === null) return null;

  return (
    <div className='space-y-2'>
      <p role='alert' className='text-destructive text-sm text-pretty'>
        {ASK_WORDS.downloadProblem[model.problem]}
      </p>
      <DebugDetails message={model.problemDetail ?? model.problem} />
      <Button
        type='button'
        variant='secondary'
        className='min-h-10'
        onClick={() => model.download(retry.id)}
      >
        {ASK_WORDS.retry}
      </Button>
    </div>
  );
}

export default AskModelStatus;
