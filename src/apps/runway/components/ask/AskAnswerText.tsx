import { useValuesHidden } from '@/hooks/useValuesHidden';
import type { AskPair } from '@apps/runway/ask/visit';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { NEEDS_LOOK_WORDS } from '@apps/runway/constants';

// An amount beside one of these, or a yes or no to an amount asked about, gives the hidden figure away.
const COMPARES = /\b(short|over|over-assigned|more than)\b/i;

const isTelling = ({ topicId, answer }: AskPair) =>
  answer !== null &&
  answer.includes('$') &&
  (topicId === 'afford' || COMPARES.test(answer));

interface AskAnswerTextProps {
  pair: AskPair;
}

function AskAnswerText({ pair }: AskAnswerTextProps) {
  const { isHidden } = useValuesHidden();
  if (isHidden && isTelling(pair)) {
    const isAfford = pair.topicId === 'afford';
    return (
      <span data-sensitive>
        {!isAfford && `${NEEDS_LOOK_WORDS.title}. `}
        {NEEDS_LOOK_WORDS.door}.
      </span>
    );
  }
  return <MaskedText>{pair.answer ?? ''}</MaskedText>;
}

export default AskAnswerText;
