import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useOnDeviceText } from '@/hooks/useOnDeviceText';
import type { AskScreen } from '@apps/runway/ask/types';
import AskConversation from '@apps/runway/components/ask/AskConversation';
import AskIntro from '@apps/runway/components/ask/AskIntro';
import type { AskHost } from '@apps/runway/components/ask/askReturn';
import { ASK_WORDS } from '@apps/runway/constants';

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
      title={isIntro ? ASK_WORDS.introTitle : ASK_WORDS.name}
      actions={
        <>
          {!isIntro && <ValuesEyeButton />}
          {/* The sheet hides its own close control on a touch phone. */}
          <span className='hidden max-sm:[@media(pointer:coarse)]:contents'>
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
      </div>
    </FormSheet>
  );
}

export default AskSheet;
