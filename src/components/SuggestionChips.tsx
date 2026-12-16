import { Button } from '@moondreamsdev/dreamer-ui/components';
import HelpTip from '@/components/HelpTip';

interface SuggestionChipsProps {
  label: string;
  suggestions: readonly string[];
  onPick: (suggestion: string) => void;
  isDisabled?: boolean;
  /** Says beside the label what a narrowed list leaves out. */
  help?: string;
  /** Shown in place of the chips when the list is empty; without it an empty list draws nothing. */
  emptyNote?: string;
}

/** Starting points for a field beneath it: dashed, hug their text and wrap, so they never read as answers. */
function SuggestionChips({
  label,
  suggestions,
  onPick,
  isDisabled = false,
  help,
  emptyNote,
}: SuggestionChipsProps) {
  if (suggestions.length === 0 && !emptyNote) return null;

  return (
    <div role='group' aria-label={label} className='space-y-1.5'>
      <div className='flex items-center gap-1'>
        <p className='text-muted-foreground text-xs font-medium'>{label}</p>
        {help && <HelpTip title={label}>{help}</HelpTip>}
      </div>
      {suggestions.length === 0 && (
        <p className='text-muted-foreground text-xs'>{emptyNote}</p>
      )}
      <div className='flex flex-wrap gap-2'>
        {suggestions.map((suggestion) => (
          <Button
            key={suggestion}
            type='button'
            variant='tertiary'
            size='sm'
            className="border-border text-foreground! relative h-auto min-h-8 w-auto max-w-full rounded-full border border-dashed px-3 py-1 text-xs font-medium whitespace-normal after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']"
            disabled={isDisabled}
            onClick={() => onPick(suggestion)}
          >
            {suggestion}
          </Button>
        ))}
      </div>
    </div>
  );
}

export default SuggestionChips;
