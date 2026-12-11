import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Check, ClipboardList } from 'lucide-react';

import { SITE_VERSION } from '@lib/app';
import { copyToClipboard } from '@/utils/clipboardUtils';
import { buildReport, type ReportSection } from '@/utils/debugReportUtils';

const COPIED_MS = 2000;

interface CopyReportButtonProps {
  title: string;
  sections: ReportSection[];
  isHidingDetails?: boolean;
  label?: string;
}

/** Copies a plain-text report of the sections given and says "Copied" on itself. Place it inside a debug-only surface. */
function CopyReportButton({
  title,
  sections,
  isHidingDetails = false,
  label = 'Copy report',
}: CopyReportButtonProps) {
  const [result, setResult] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const handleClick = async () => {
    const report = buildReport({
      title,
      sections,
      isHidingDetails,
      page: window.location.pathname,
      version: SITE_VERSION,
    });
    setResult((await copyToClipboard(report)) ? 'copied' : 'failed');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult('idle'), COPIED_MS);
  };

  return (
    <Button
      type='button'
      variant='secondary'
      className="relative gap-1.5 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
      onClick={() => void handleClick()}
    >
      {result === 'copied' ? (
        <Check className='h-4 w-4' aria-hidden='true' />
      ) : (
        <ClipboardList className='h-4 w-4' aria-hidden='true' />
      )}
      <span aria-live='polite'>
        {result === 'copied'
          ? 'Copied'
          : result === 'failed'
            ? 'Couldn’t copy'
            : label}
      </span>
    </Button>
  );
}

export default CopyReportButton;
