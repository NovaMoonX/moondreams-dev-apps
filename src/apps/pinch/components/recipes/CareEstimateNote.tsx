import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Sparkles } from 'lucide-react';

/** One line saying some of the keeping details were an AI's guess, for the person to check. */
function CareEstimateNote({ className }: { className?: string }) {
  return (
    <p
      className={join(
        'text-muted-foreground flex items-start gap-1.5 text-xs',
        className,
      )}
    >
      <Sparkles className='mt-0.5 size-3 shrink-0' aria-hidden='true' />
      Some of this is an AI guess. Check it.
    </p>
  );
}

export default CareEstimateNote;
