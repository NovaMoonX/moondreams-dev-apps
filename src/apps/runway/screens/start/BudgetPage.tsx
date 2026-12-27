import { type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Google } from '@moondreamsdev/dreamer-ui/symbols';

import { useAuth } from '@/hooks/useAuth';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import BudgetStart, {
  type BudgetGuards,
} from '@apps/runway/screens/start/BudgetStart';
import { noteSetupSignIn } from '@apps/runway/utils/setupStore';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import type { SetupAnswers } from '@apps/runway/utils/setupAnswers';

interface BudgetPageProps {
  isSignedIn: boolean;
  guardsRef: RefObject<BudgetGuards | null>;
  onAdd: (carried: SetupAnswers['carried']) => void;
  onBack: (hasInput: boolean) => void;
  onExit: () => void;
  onQuestions: () => void;
}

function BudgetPage({
  isSignedIn,
  guardsRef,
  onAdd,
  onBack,
  onExit,
  onQuestions,
}: BudgetPageProps) {
  const { signInWithGoogle } = useAuth();
  const signIn = () => {
    noteSetupSignIn(false);
    void signInWithGoogle();
  };
  if (!isSignedIn) {
    return (
      <SetupPage
        title={SETUP_FLOW_WORDS.budgetSignInTitle}
        footer={
          <>
            <Button type='button' size='lg' className='gap-2' onClick={signIn}>
              <Google className='size-4' />
              {SETUP_FLOW_WORDS.signIn}
            </Button>
            <Button
              type='button'
              variant='tertiary'
              className='text-primary! min-h-10 font-medium'
              onClick={onQuestions}
            >
              {SETUP_FLOW_WORDS.questionsInstead}
            </Button>
          </>
        }
      >
        <p className='text-muted-foreground'>
          {SETUP_FLOW_WORDS.budgetSignInBody}
        </p>
      </SetupPage>
    );
  }
  return (
    <div className='flex flex-1 flex-col pt-3 pb-3'>
      <BudgetStart
        onAdd={async (draft) => onAdd(draft)}
        onBack={onBack}
        onExit={onExit}
        onStartFresh={onQuestions}
        onGuards={(guards) => {
          guardsRef.current = guards;
        }}
      />
    </div>
  );
}

export default BudgetPage;
