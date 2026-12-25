import { Suspense, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useOnDeviceText } from '@/hooks/useOnDeviceText';
import type { AskScreen } from '@apps/runway/ask/types';
import type { AskHost } from '@apps/runway/components/ask/askReturn';
import { ASK_WORDS } from '@apps/runway/constants';
import { AskConversation, AskIntro } from '@apps/runway/lazyParts';
import Loading from '@/ui/Loading';

interface AskSheetProps {
  screen: AskScreen;
  host: AskHost;
  dayKey: string | null;
  isFirst: boolean;
  onClose: () => void;
}

function AskSheet({ screen, host, dayKey, isFirst, onClose }: AskSheetProps) {
  const [isIntro, setIsIntro] = useState(isFirst);
  const model = useOnDeviceText();

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      // The short screen's modal scrolls its own title away; the drawer keeps it.
      isDrawerWhenShort
      title={isIntro ? ASK_WORDS.introTitle : ASK_WORDS.name}
      actions={
        <>
          {!isIntro && <ValuesEyeButton />}
          {/* The sheet hides its own close control on a touch phone. */}
          <span className='hidden max-sm:[@media(pointer:coarse)]:contents [@media(pointer:coarse)_and_(max-height:599px)_and_(max-width:1023px)]:contents'>
            <Button
              type='button'
              variant='tertiary'
              size='icon'
              aria-label={ASK_WORDS.close}
              onClick={onClose}
              className='bg-muted text-foreground! size-10 min-w-10 shrink-0 rounded-full! p-0'
            >
              <X className='size-5' aria-hidden='true' />
            </Button>
          </span>
        </>
      }
    >
      <div data-ask={isIntro ? 'intro' : 'chat'}>
        <Suspense
          fallback={
            <div className='[&>.page]:min-h-64 [&>.page]:py-8'>
              <Loading />
            </div>
          }
        >
          {isIntro ? (
            <AskIntro
              model={model}
              onDone={() => setIsIntro(false)}
              onClose={onClose}
            />
          ) : (
            <AskConversation
              screen={screen}
              host={host}
              dayKey={dayKey}
              model={model}
            />
          )}
        </Suspense>
      </div>
    </FormSheet>
  );
}

export default AskSheet;
