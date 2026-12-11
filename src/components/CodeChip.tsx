import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, Copy } from 'lucide-react';

import { copyToClipboard } from '@/utils/clipboardUtils';

const COPIED_MS = 2000;

interface CodeChipProps {
  code: string;
  /** What a screen reader hears before the code ("Copy code"). */
  label?: string;
  copiedLabel?: string;
  /** Larger type, for a code that is the subject of its sheet. */
  isLarge?: boolean;
  className?: string;
  /** Runs when the browser refuses the copy, so the caller can say how to copy it by hand. */
  onFailed?: () => void;
}

/** A short code to type somewhere else, drawn as one chip with its copy icon inside on the right; a tap copies it (with the plain-HTTP fallback) and the icon turns to a check for two seconds. */
function CodeChip({
  code,
  label = 'Copy code',
  copiedLabel = 'Copied',
  isLarge = false,
  className,
  onFailed,
}: CodeChipProps) {
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const handleClick = async () => {
    const didCopy = await copyToClipboard(code);
    if (!didCopy) {
      onFailed?.();
      return;
    }
    setIsCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIsCopied(false), COPIED_MS);
  };

  const iconClass = isLarge ? 'h-4 w-4' : 'h-3.5 w-3.5';
  return (
    <Button
      type='button'
      variant='tertiary'
      size='stripped'
      aria-label={`${label} ${code}`}
      className={join(
        "border-border bg-muted text-foreground! relative inline-flex w-fit shrink-0 items-center rounded-lg border font-mono font-medium tabular-nums after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
        isLarge
          ? 'h-10 gap-2.5 px-3 text-base'
          : 'h-7 gap-2 px-2.5 text-[13px]',
        className,
      )}
      onClick={(event) => {
        event.stopPropagation();
        void handleClick();
      }}
    >
      <span>{code}</span>
      {isCopied ? (
        <Check className={join(iconClass, 'text-success')} aria-hidden='true' />
      ) : (
        <Copy
          className={join(iconClass, 'text-muted-foreground')}
          aria-hidden='true'
        />
      )}
      <span aria-live='polite' className='sr-only'>
        {isCopied ? copiedLabel : ''}
      </span>
    </Button>
  );
}

export default CodeChip;
