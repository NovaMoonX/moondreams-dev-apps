import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

import DetailSheet from '@/components/DetailSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { TRACK_INVITE_WORDS } from '@apps/runway/constants';
import LineUpScreen from '@apps/runway/screens/plan/LineUpScreen';

const OPTIONS = [
  {
    name: TRACK_INVITE_WORDS.planName,
    lead: TRACK_INVITE_WORDS.planLead,
    points: TRACK_INVITE_WORDS.planPoints,
    isStep: false,
  },
  {
    name: TRACK_INVITE_WORDS.trackName,
    lead: TRACK_INVITE_WORDS.trackLead,
    points: TRACK_INVITE_WORDS.trackPoints,
    isStep: true,
  },
] as const;

interface TrackInviteSheetProps {
  onClose: () => void;
  onDismiss: () => void;
}

/** Plan and Track side by side, for someone who has confirmed a pay on Plan. */
function TrackInviteSheet({ onClose, onDismiss }: TrackInviteSheetProps) {
  const [isLineUp, setIsLineUp] = useState(false);

  if (isLineUp) return <LineUpScreen onClose={onClose} />;

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={TRACK_INVITE_WORDS.sheetTitle}
      footer={
        <div className='p-4'>
          <ModalFooterActions
            cancelAction={
              <Button type='button' variant='secondary' onClick={onClose}>
                {TRACK_INVITE_WORDS.notNow}
              </Button>
            }
            rightActions={
              <Button
                type='button'
                className='whitespace-nowrap'
                onClick={() => setIsLineUp(true)}
              >
                {TRACK_INVITE_WORDS.turnOn}
              </Button>
            }
          />
        </div>
      }
    >
      <div className='space-y-3'>
        {OPTIONS.map((option) => (
          <section
            key={option.name}
            aria-label={option.name}
            className={join(
              'bg-card rounded-2xl border p-4',
              option.isStep ? 'border-primary' : 'border-border',
            )}
          >
            <p className='text-base font-semibold'>{option.name}</p>
            <p className='text-muted-foreground text-sm'>{option.lead}</p>
            <ul className='mt-2 space-y-1.5'>
              {option.points.map((point) => (
                <li key={point} className='flex items-start gap-2 text-sm'>
                  <Check
                    className={join(
                      'mt-0.5 size-4 shrink-0',
                      option.isStep ? 'text-primary' : 'text-muted-foreground',
                    )}
                    aria-hidden='true'
                  />
                  {point}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className='text-muted-foreground mt-3 text-sm'>
        {TRACK_INVITE_WORDS.switchBack}
      </p>
      <div className='mt-4 flex justify-center'>
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          className='text-muted-foreground!'
          onClick={() => {
            onDismiss();
            onClose();
          }}
        >
          {TRACK_INVITE_WORDS.dismiss}
        </Button>
      </div>
    </DetailSheet>
  );
}

export default TrackInviteSheet;
