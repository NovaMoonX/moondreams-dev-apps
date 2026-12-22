import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { BellRing } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import InlineNotice from '@/components/InlineNotice';
import { useSalePush } from '@apps/going-once/hooks/useSalePush';
import { setInquiryPush } from '@apps/going-once/store/actions/peopleActions';

const getHelperText = (isOff: boolean | null) => {
  if (isOff === null) return 'Checking your push setting…';
  return isOff
    ? "Off for you on this sale. You'll still see everything in the Inbox."
    : 'Just the thing, never who asked. Several close together come as one.';
};

const getDeviceNote = (device: 'blocked' | 'unsupported') =>
  device === 'blocked'
    ? "This device won't get them: allow notifications for this site in your browser's settings."
    : "This browser can't show notifications.";

interface PushSwitchProps {
  saleId: string;
  uid: string;
}

/** The Sale tab's switch for this person's push when someone is interested; on until they turn it off, for this sale only. While it is on but this device can't be reached, it says so and offers the same Turn on as the Inbox's bar. */
function PushSwitch({ saleId, uid }: PushSwitchProps) {
  const { device, isOff, isDeviceMissing, isAsking, failure, turnOn } =
    useSalePush(uid, saleId);
  const [error, setError] = useState<string | null>(null);

  const handleChange = async (isChecked: boolean) => {
    setError(null);
    // The browser only shows its prompt for a call made in the tap itself, so it starts before the first await.
    const asking = isChecked && device === 'off' ? turnOn() : null;
    const [saved] = await Promise.allSettled([
      setInquiryPush(uid, saleId, isChecked),
      asking,
    ]);
    if (saved.status === 'rejected') {
      setError("We couldn't save that. Check your connection and try again.");
    }
  };

  const note =
    device === 'blocked' || device === 'unsupported'
      ? getDeviceNote(device)
      : null;

  return (
    <section
      aria-label='Notifications'
      className='border-border bg-card space-y-2 rounded-2xl border px-4 py-3'
    >
      <div className='flex min-h-10 items-center justify-between gap-3'>
        <div className='flex min-w-0 items-center gap-3'>
          <span className='bg-accent text-accent-foreground flex size-9 shrink-0 items-center justify-center rounded-full'>
            <BellRing className='size-[18px]' aria-hidden='true' />
          </span>
          <h3 className='min-w-0 font-medium text-pretty'>
            Push me when someone&apos;s interested
          </h3>
        </div>
        <AppToggle
          aria-label="Push me when someone's interested"
          checked={isOff === false}
          disabled={isOff === null}
          onCheckedChange={(isChecked) => void handleChange(isChecked)}
        />
      </div>
      <p className='text-muted-foreground text-sm text-pretty'>
        {getHelperText(isOff)}
      </p>
      {note && <InlineNotice tone='warning'>{note}</InlineNotice>}
      {isDeviceMissing && !note && (
        <InlineNotice tone='warning'>
          <div className='flex items-center justify-between gap-3'>
            <p className='min-w-0 flex-1'>
              {failure ?? "This device isn't getting them yet."}
            </p>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              rounded='full'
              className="border-foreground/30 bg-background relative h-8 shrink-0 px-3 font-medium after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
              loading={isAsking}
              onClick={() => void turnOn()}
            >
              Turn on
            </Button>
          </div>
        </InlineNotice>
      )}
      {error && (
        <p role='alert' className='text-destructive text-sm'>
          {error}
        </p>
      )}
    </section>
  );
}

export default PushSwitch;
