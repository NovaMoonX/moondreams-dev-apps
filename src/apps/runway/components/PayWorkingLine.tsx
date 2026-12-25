import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import { PAYDAY_WORDS } from '@apps/runway/constants';

const SHOW_AFTER_MS = 150;

/** The wait for a pay's draft: blank space at first, so a short wait draws nothing. */
function PayWorkingLine({ className }: { className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);

  // The walk holds the main thread, so only an animation can bring the line in during it.
  useEffect(() => {
    const animation = ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: SHOW_AFTER_MS,
      duration: 100,
      fill: 'both',
    });
    return () => animation?.cancel();
  }, []);

  return (
    <p
      ref={ref}
      role='status'
      className={join(
        'text-muted-foreground flex items-center gap-2 text-sm opacity-0',
        className,
      )}
    >
      <LoaderCircle
        className='size-4 animate-spin motion-reduce:[animation-duration:2.5s]'
        aria-hidden='true'
      />
      {PAYDAY_WORDS.workingOut}
    </p>
  );
}

export default PayWorkingLine;
