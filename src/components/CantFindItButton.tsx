import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

interface CantFindItButtonProps {
  /** The whole sentence: what was missing and what the button does about it. */
  children: string;
  onClick: () => void;
  isDisabled?: boolean;
  /** A smaller pill for the end of a short list of choices, keeping a 40px hit area. */
  isCompact?: boolean;
}

/** The way out of a search or picker that doesn't hold what the person means: one centered accent pill under the results, never a text link. */
function CantFindItButton({
  children,
  onClick,
  isDisabled = false,
  isCompact = false,
}: CantFindItButtonProps) {
  return (
    <div className='flex justify-center'>
      <Button
        type='button'
        variant='tertiary'
        rounded='full'
        disabled={isDisabled}
        className={join(
          'bg-accent text-accent-foreground! hover:bg-accent/80 border-border h-auto max-w-full border text-center font-medium whitespace-normal',
          isCompact
            ? 'relative min-h-7 px-3 py-1 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[""]'
            : 'min-h-10 px-4 py-2',
        )}
        onClick={onClick}
      >
        {children}
      </Button>
    </div>
  );
}

export default CantFindItButton;
