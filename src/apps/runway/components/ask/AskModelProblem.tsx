import { Button } from '@moondreamsdev/dreamer-ui/components';

import DebugDetails from '@/components/DebugDetails';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskModelProblemProps {
  model: OnDeviceText;
}

function AskModelProblem({ model }: AskModelProblemProps) {
  const retry = model.version ?? model.fit?.best ?? null;
  if (model.problem === null || model.isDownloading || retry === null) {
    return null;
  }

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

export default AskModelProblem;
