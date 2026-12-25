import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { getAnswerText, type AskPair } from '@apps/runway/ask/visit';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskAnswerTextProps {
  pair: AskPair;
  isLatest: boolean;
}

function AskAnswerText({ pair, isLatest }: AskAnswerTextProps) {
  const { isHidden, toggle } = useValuesHidden();
  if (isHidden && pair.hiddenText !== null) {
    return (
      <span data-sensitive className='flex flex-col items-start gap-2'>
        <span>
          <MaskedText>{pair.hiddenText}</MaskedText>
        </span>
        <Button
          type='button'
          variant='tertiary'
          className='border-border bg-card text-foreground! h-auto min-h-10 rounded-full border px-4 text-sm font-semibold'
          onClick={toggle}
        >
          {ASK_WORDS.showAmounts}
        </Button>
      </span>
    );
  }
  return <MaskedText>{getAnswerText(pair, isLatest)}</MaskedText>;
}

export default AskAnswerText;
