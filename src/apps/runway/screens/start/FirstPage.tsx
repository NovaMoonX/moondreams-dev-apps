import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import PickSheet from '@apps/runway/screens/start/PickSheet';
import PriorityLane from '@apps/runway/screens/start/PriorityLane';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import {
  removePick,
  updatePick,
  type SetupAnswers,
  type SetupPick,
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
  const { confirm } = useActionModal();
  const remove = async (pick: SetupPick) => {
    const hasDetails = pick.carriedId !== null || pick.cents !== null;
    const isConfirmed =
      !hasDetails ||
      (await confirm({
        title: SETUP_FLOW_WORDS.removeTitle(pick.name),
        message: SETUP_FLOW_WORDS.removeMessage,
        confirmText: SETUP_FLOW_WORDS.removeIt,
        destructive: true,
      }));
    if (!isConfirmed) return;
    onChange(removePick(answers, pick.id));
    setOpenId(null);
  };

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
          onRemove={() => void remove(open)}
        />
      )}
    </SetupPage>
  );
}

export default FirstPage;
