import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import PickSheet from '@apps/runway/screens/start/PickSheet';
import PriorityLane from '@apps/runway/screens/start/PriorityLane';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import {
  removePick,
  updatePick,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';

interface FirstPageProps {
  answers: SetupAnswers;
  onChange: (next: SetupAnswers) => void;
  onNext: () => void;
}

function FirstPage({ answers, onChange, onNext }: FirstPageProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = answers.picks.find((pick) => pick.id === openId);
  const isEmpty = answers.picks.length === 0;

  return (
    <SetupPage
      title={SETUP_FLOW_WORDS.firstTitle}
      footer={
        <>
          {isEmpty && (
            <p className='text-muted-foreground text-center text-sm'>
              {SETUP_FLOW_WORDS.needPick}
            </p>
          )}
          <Button type='button' size='lg' disabled={isEmpty} onClick={onNext}>
            {SETUP_FLOW_WORDS.next}
          </Button>
        </>
      }
    >
      {(['must', 'should', 'want'] as const).map((priority) => (
        <PriorityLane
          key={priority}
          priority={priority}
          answers={answers}
          onChange={onChange}
          onOpen={(pick) => setOpenId(pick.id)}
        />
      ))}
      {open && (
        <PickSheet
          pick={open}
          onClose={() => setOpenId(null)}
          onMove={(priority) => {
            onChange(updatePick(answers, open.id, { priority }));
            setOpenId(null);
          }}
          onRemove={() => {
            onChange(removePick(answers, open.id));
            setOpenId(null);
          }}
        />
      )}
    </SetupPage>
  );
}

export default FirstPage;
