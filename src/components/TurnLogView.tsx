import { useEffect, useRef } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Download, Trash2 } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import CopyTextButton, {
  COMPACT_BUTTON_CLASS,
} from '@components/CopyTextButton';
import { useTurnLog } from '@hooks/useTurnLog';
import { SITE_VERSION } from '@lib/app';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import {
  clearTurnLog,
  describeRunning,
  formatTurnLog,
  readTurnLogTab,
  TURN_LOG_LEGEND,
  type TurnLogRunning,
} from '@lib/speech/turnLog';
import { shareOrDownloadFiles } from '@/utils/fileUtils';

interface TurnLogViewProps {
  /** The first line of the copy, saying what the log is of. */
  title?: string;
  /** What the screen knows that the events don't say, one per line ("Sage: on"), shown under Running. */
  facts?: string[];
  /** What is expected to run, for before the events have said what did. */
  expected: TurnLogRunning;
  /** The start of the downloaded file's name ("assistant-log"), before the tab and the time. */
  fileLabel?: string;
  className?: string;
}

const toFileStamp = (at: Date) =>
  `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, '0')}${String(at.getDate()).padStart(2, '0')}-${String(at.getHours()).padStart(2, '0')}${String(at.getMinutes()).padStart(2, '0')}`;

/** The conversation log as the text that Copy puts on the clipboard and Download saves as a file, newest last, with Clear. Debug viewers only. */
function TurnLogView({
  title,
  facts = [],
  expected,
  fileLabel = 'conversation-log',
  className,
}: TurnLogViewProps) {
  const canSee = useCanSeeDebugDetails();
  const { pathname } = useLocation();
  const entries = useTurnLog();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [entries.length]);
  if (!canSee) return null;

  const running = [...describeRunning(entries, expected), ...facts];
  const tab = readTurnLogTab();
  const body = formatTurnLog(entries);
  const copyText = [
    ...(title === undefined ? [] : [title]),
    `Times are minutes:seconds from the first event, in this time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
    TURN_LOG_LEGEND,
    `Version: ${SITE_VERSION}`,
    `Page: ${pathname}`,
    `Tab: ${tab}`,
    `Browser: ${navigator.userAgent}`,
    'Running:',
    ...running.map((line) => `  ${line}`),
    '',
    body,
  ].join('\n');

  return (
    <section className={className}>
      <div className='mb-2 flex flex-wrap items-center gap-2 whitespace-nowrap'>
        <div className='flex items-center gap-2'>
          <CopyTextButton
            isCompact
            variant='secondary'
            label='Copy log'
            text={copyText}
          />
          <Button
            type='button'
            variant='secondary'
            className={COMPACT_BUTTON_CLASS}
            disabled={entries.length === 0}
            onClick={() => {
              const name = `${fileLabel}-${tab}-${toFileStamp(new Date())}.txt`;
              void shareOrDownloadFiles(
                [new File([copyText], name, { type: 'text/plain' })],
                { title: name },
              );
            }}
          >
            <Download className='h-3.5 w-3.5' aria-hidden='true' />
            Download
          </Button>
        </div>
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          rounded='full'
          className="text-muted-foreground! relative -mr-3 ml-auto h-8 gap-1 px-3! text-[13px] after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
          disabled={entries.length === 0}
          onClick={clearTurnLog}
        >
          <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
          Clear
        </Button>
      </div>
      <p className='text-muted-foreground mb-1 text-xs font-medium'>Running</p>
      <ul className='bg-foreground/5 mb-2 space-y-0.5 rounded-xl p-3 text-xs'>
        {running.map((line) => (
          <li key={line} className='text-foreground wrap-break-word'>
            {line}
          </li>
        ))}
      </ul>
      <div
        ref={scroller}
        className='bg-foreground/5 max-h-[50vh] overflow-auto rounded-xl p-3'
      >
        <pre className='text-foreground font-mono text-[11px] leading-relaxed wrap-break-word whitespace-pre-wrap'>
          {body}
        </pre>
      </div>
    </section>
  );
}

export default TurnLogView;
