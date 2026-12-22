import { useEffect, useState } from 'react';

import { ScrollText } from 'lucide-react';

import BackLink from '@/components/BackLink';
import DetailSheet from '@/components/DetailSheet';
import EntryTile from '@/components/EntryTile';
import TurnLogView from '@/components/TurnLogView';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useTurnLog } from '@/hooks/useTurnLog';
import { useCanSeeDebugDetails } from '@/lib/debugProfiles/useCanSeeDebugDetails';
import { claimTurnLog } from '@/lib/speech/turnLog';
import type { CookVoice } from '@apps/pinch/hooks/useCookVoice';

const LOG_TITLE = 'Pinch · Pepper cooking log';
const FILE_LABEL = 'pepper-cooking';

/** Settings' way into this tab's log once a cook is over; drawn only for debug viewers. */
export function CookTurnLogSetting({ uid }: { uid: string }) {
  const canSee = useCanSeeDebugDetails();
  const count = useTurnLog().length;
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    claimTurnLog(uid);
  }, [uid]);
  if (!canSee) return null;
  return (
    <>
      <EntryTile
        icon={<ScrollText className='size-4' aria-hidden='true' />}
        label='Pepper cooking log'
        status={`${count} ${count === 1 ? 'event' : 'events'}`}
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title='Pepper cooking log'
      >
        <TurnLogView
          title={LOG_TITLE}
          fileLabel={FILE_LABEL}
          expected={{
            listening: 'nothing heard in this tab yet',
            voice: 'nothing said in this tab yet',
            answers: 'no answer in this tab yet',
          }}
        />
      </DetailSheet>
    </>
  );
}

/** The voice sheet's way into the conversation log; drawn only for debug viewers. */
export function CookTurnLogRow({ onOpen }: { onOpen: () => void }) {
  const canSee = useCanSeeDebugDetails();
  const count = useTurnLog().length;
  if (!canSee) return null;
  return (
    <EntryTile
      icon={<ScrollText className='size-4' aria-hidden='true' />}
      label='Conversation log'
      status={`${count} ${count === 1 ? 'event' : 'events'}`}
      onClick={onOpen}
    />
  );
}

const getListenWords = (voice: CookVoice) => {
  if (!voice.isOn) return 'the mic is off';
  if (voice.phase === 'LOCKED') return 'kept open for 15 minutes';
  return voice.mode === 'WAKE' ? 'waits for “Hey Pepper”' : 'tap to talk';
};

/** The conversation log swapped into the voice sheet, with what is running in its header. */
export function CookTurnLogView({
  voice,
  onBack,
}: {
  voice: CookVoice;
  onBack: () => void;
}) {
  const isPepperOn = useIsGateOpen('pinch', 'pepper');
  return (
    <div className='space-y-3'>
      <BackLink onBack={onBack} label='Back to voice control' />
      <TurnLogView
        title={LOG_TITLE}
        fileLabel={FILE_LABEL}
        expected={{
          listening: 'the browser’s speech recognition (nothing heard yet)',
          voice: isPepperOn
            ? 'Pepper’s cloud voice (Google Zephyr), the device’s voice if it fails (nothing said yet)'
            : voice.natural.isOn
              ? 'natural on-device voice if it is ready, else the browser’s voice (nothing said yet)'
              : 'the browser’s voice (nothing said yet)',
          answers: isPepperOn ? 'no answer from Pepper yet' : 'Pepper is off',
        }}
        facts={[
          `Pepper: ${isPepperOn ? 'on' : 'off'}, mic ${getListenWords(voice)}`,
        ]}
      />
    </div>
  );
}
