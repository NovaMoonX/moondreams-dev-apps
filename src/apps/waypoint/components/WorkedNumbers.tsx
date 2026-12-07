import {
  getWorkedLines,
  type PriceDraft,
} from '@apps/waypoint/utils/expensePrice';

interface WorkedNumbersProps {
  price: PriceDraft;
  headcount: number;
  /** The people picked, named in the sum when there are few; empty for everyone. */
  names: string[];
  customSplit: 'kept' | 'reset' | null;
}

/** The sum behind a shared price as rows at body size, so a price typed on the wrong basis shows before it is saved. */
function WorkedNumbers({
  price,
  headcount,
  names,
  customSplit,
}: WorkedNumbersProps) {
  const worked = getWorkedLines({ price, headcount, names, customSplit });
  if (worked === null) {
    return null;
  }

  return (
    <div className='space-y-1 text-base tabular-nums' aria-live='polite'>
      {worked.lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {worked.result && (
        <p className='border-border border-t pt-1 font-semibold'>
          {worked.result}
        </p>
      )}
      {worked.note && (
        <p className='text-muted-foreground pt-1 text-sm'>{worked.note}</p>
      )}
    </div>
  );
}

export default WorkedNumbers;
