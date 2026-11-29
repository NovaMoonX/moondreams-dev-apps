import { PillGroup, type PillOption } from '@/components/PillGroup';
import type { SaleHousehold } from '@apps/going-once/types';

type Answer = 'yes' | 'no';

const ANSWERS: PillOption<Answer>[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const QUESTIONS: { key: keyof SaleHousehold; label: string }[] = [
  { key: 'hasCats', label: 'Cats in the home?' },
  { key: 'hasDogs', label: 'Dogs in the home?' },
  { key: 'isSmokeFree', label: 'A smoke-free home?' },
];

const toAnswer = (value: boolean | null): Answer | null =>
  value === null ? null : value ? 'yes' : 'no';

interface HouseholdQuestionsProps {
  value: SaleHousehold;
  onChange: (next: SaleHousehold) => void;
}

/** Three optional Yes / No questions about the seller's home; tapping the picked answer again clears it. */
function HouseholdQuestions({ value, onChange }: HouseholdQuestionsProps) {
  return (
    <div className='space-y-3'>
      {QUESTIONS.map(({ key, label }) => (
        <div key={key} className='space-y-1.5'>
          <span className='block text-sm font-medium'>{label}</span>
          <PillGroup
            label={label}
            isThin
            options={ANSWERS}
            value={toAnswer(value[key])}
            onChange={(answer) =>
              onChange({
                ...value,
                [key]:
                  toAnswer(value[key]) === answer ? null : answer === 'yes',
              })
            }
          />
        </div>
      ))}
    </div>
  );
}

export default HouseholdQuestions;
