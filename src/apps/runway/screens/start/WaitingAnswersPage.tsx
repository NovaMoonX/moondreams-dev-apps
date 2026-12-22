import { Button } from '@moondreamsdev/dreamer-ui/components';

import { formatDateOrdinal } from '@/utils/formatUtils';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import type { SetupWaiting } from '@apps/runway/utils/setupStore';

function WaitingAnswersPage({ waiting }: { waiting: SetupWaiting }) {
  return (
    <div className='page flex flex-col pb-0!'>
      <div className='mx-auto flex w-full max-w-xl flex-1 flex-col'>
        <SetupPage
          title={SETUP_FLOW_WORDS.waitingTitle}
          footer={
            <>
              <Button type='button' size='lg' onClick={waiting.take}>
                {SETUP_FLOW_WORDS.waitingTake}
              </Button>
              <Button
                type='button'
                variant='tertiary'
                className='text-primary! min-h-10 font-medium'
                onClick={waiting.drop}
              >
                {SETUP_FLOW_WORDS.waitingDrop}
              </Button>
            </>
          }
        >
          <p className='text-muted-foreground'>
            {SETUP_FLOW_WORDS.waitingBody(formatDateOrdinal(waiting.savedAt))}
          </p>
          {waiting.hasOwn && (
            <p className='text-muted-foreground'>
              {SETUP_FLOW_WORDS.waitingOwn}
            </p>
          )}
        </SetupPage>
      </div>
    </div>
  );
}

export default WaitingAnswersPage;
