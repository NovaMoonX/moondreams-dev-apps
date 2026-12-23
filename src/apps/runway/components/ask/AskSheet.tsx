import { useState } from 'react';

import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useOnDeviceText } from '@/hooks/useOnDeviceText';
import type { AskScreen } from '@apps/runway/ask/types';
import AskConversation from '@apps/runway/components/ask/AskConversation';
import AskIntro from '@apps/runway/components/ask/AskIntro';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskSheetProps {
  screen: AskScreen;
  isPayday: boolean;
  isFirst: boolean;
  onClose: () => void;
}

function AskSheet({ screen, isPayday, isFirst, onClose }: AskSheetProps) {
  const [isIntro, setIsIntro] = useState(isFirst);
  const model = useOnDeviceText();

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      title={isIntro ? ASK_WORDS.introTitle : ASK_WORDS.name}
      actions={<ValuesEyeButton />}
    >
      {isIntro ? (
        <AskIntro model={model} onDone={() => setIsIntro(false)} />
      ) : (
        <AskConversation screen={screen} isPayday={isPayday} model={model} />
      )}
    </FormSheet>
  );
}

export default AskSheet;
