import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AmountHero from '@/components/AmountHero';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import { setHeld, type SetupAnswers } from '@apps/runway/utils/setupAnswers';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';

interface HavePageProps {
  answers: SetupAnswers;
  onChange: (next: SetupAnswers) => void;
  onNext: (next?: SetupAnswers) => void;
}

function HavePage({ answers, onChange, onNext }: HavePageProps) {
  const [text, setText] = useState(
    answers.heldCents === null ? '' : centsToInputValue(answers.heldCents),
  );
  const isMissing = answers.heldCents === null;

  return (
    <SetupPage
      title={SETUP_FLOW_WORDS.haveTitle}
      footer={
        <>
          {isMissing && (
            <p className='text-muted-foreground text-center text-sm'>
              {SETUP_FLOW_WORDS.needHave}
            </p>
          )}
          <Button
            type='button'
            size='lg'
            disabled={isMissing}
            onClick={() => onNext()}
          >
            {SETUP_FLOW_WORDS.next}
          </Button>
          <Button
            type='button'
            variant='tertiary'
            className='text-primary! min-h-10 font-medium'
            onClick={() => onNext(setHeld(answers, null))}
          >
            {SETUP_FLOW_WORDS.skip}
          </Button>
        </>
      }
    >
      <div
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !isMissing) onNext();
        }}
      >
        <AmountHero
          focusOnOpen={canFocusFieldOnOpen() && text === ''}
          label={SETUP_FLOW_WORDS.haveLabel}
          value={text}
          onChange={(value) => {
            setText(value);
            onChange(setHeld(answers, parseMoneyToCents(value)));
          }}
        />
      </div>
      <p className='text-muted-foreground text-center text-sm'>
        {SETUP_FLOW_WORDS.haveNote}
      </p>
    </SetupPage>
  );
}

export default HavePage;
