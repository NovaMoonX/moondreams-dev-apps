import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Settings } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { NaturalVoiceOption } from '@/components/NaturalVoiceOption';
import { ViewOptionSwitch } from '@/components/ViewOptions';
import { useBackStep, useSheetHistory } from '@/hooks/useBackHistory';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import PepperLookView, {
  PepperLookMark,
} from '@apps/pinch/components/cooking/PepperLookView';
import { PEPPER_LOOKS } from '@apps/pinch/constants';
import type { CookVoice } from '@apps/pinch/hooks/useCookVoice';

interface CookSettingsButtonProps {
  onOpen: () => void;
}

/** The gear in cooking mode's title row, beside the clock: it opens cooking's settings whether or not the voice is on. */
export function CookSettingsButton({ onOpen }: CookSettingsButtonProps) {
  return (
    <Button
      type='button'
      variant='secondary'
      size='icon'
      rounded='full'
      aria-label='Cooking settings'
      className="relative size-8 shrink-0 after:absolute after:-inset-[5px] after:content-['']"
      onClick={onOpen}
    >
      <Settings className='h-4 w-4' aria-hidden='true' />
    </Button>
  );
}

interface CookSettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  voice: CookVoice;
  stepIngredients: { isOn: boolean; onChange: (isOn: boolean) => void };
}

/** Cooking mode's own settings, one tap from its header with the voice on or off: each step's ingredients and, where the browser can speak, reading aloud, Pepper's look and the natural voice. */
export function CookSettingsSheet({
  isOpen,
  onClose,
  voice,
  stepIngredients,
}: CookSettingsSheetProps) {
  const [isLookShown, setIsLookShown] = useState(false);
  const doneRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setIsLookShown(false);
    onClose();
  };
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, close);
  useBackStep(isOpen && isLookShown, () => setIsLookShown(false));
  const isPepperOn = useIsGateOpen('pinch', 'pepper');
  useEffect(() => {
    if (!isOpen) return;
    const timeoutId = window.setTimeout(() => doneRef.current?.focus(), 80);
    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);
  const lookLabel = PEPPER_LOOKS.find(
    (choice) => choice.value === voice.look,
  )?.label;
  const listener = isPepperOn ? 'Pepper' : 'the mic';

  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title='Cooking settings'
      className='border-border border'
    >
      {isLookShown ? (
        <div className='text-left text-sm'>
          <PepperLookView
            look={voice.look}
            onChoose={voice.setLook}
            onBack={() => setIsLookShown(false)}
          />
        </div>
      ) : (
        <div className='grid text-left text-sm [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:gap-x-6'>
          <ViewOptionSwitch
            label='Ingredients under each step'
            description='What each step uses, ticked off as you go. Off, they stay behind Ingredients.'
            checked={stepIngredients.isOn}
            onCheckedChange={stepIngredients.onChange}
          />
          {voice.isSupported && (
            <>
              <ViewOptionSwitch
                label='Read steps aloud'
                description={`Reads each step as it appears, while ${listener} is on.`}
                checked={voice.isReadingAloud}
                onCheckedChange={voice.setIsReadingAloud}
              />
              <ViewOptionSwitch
                label='Read tips, notes and changes after each step'
                description='Once a step has been read, pauses a moment, then reads what you wrote for it.'
                checked={voice.isReadingNotes}
                isDisabled={!voice.isReadingAloud}
                onCheckedChange={voice.setIsReadingNotes}
              />
              {isPepperOn && (
                <Button
                  type='button'
                  variant='tertiary'
                  className='h-auto! min-h-0! w-full justify-between gap-3 px-0! py-3! text-left font-normal'
                  onClick={() => setIsLookShown(true)}
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block text-sm font-medium'>
                      Pepper’s look
                    </span>
                    <span className='text-muted-foreground block text-xs'>
                      {lookLabel}
                    </span>
                  </span>
                  <PepperLookMark look={voice.look} className='size-7' />
                  <ChevronRight
                    className='h-4 w-4 shrink-0'
                    aria-hidden='true'
                  />
                </Button>
              )}
              <NaturalVoiceOption
                voice={voice.natural}
                intro={
                  isPepperOn
                    ? 'Pepper’s own voice does the talking. This one steps in when it can’t load.'
                    : undefined
                }
              />
            </>
          )}
        </div>
      )}
      <div className='bg-popover sticky bottom-0 -mx-6 -mb-6 flex justify-end rounded-b-lg px-6 pt-2 pb-4'>
        <Button ref={doneRef} type='button' rounded='full' onClick={close}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
