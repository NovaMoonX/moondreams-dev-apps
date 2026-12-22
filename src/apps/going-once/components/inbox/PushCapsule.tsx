import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import DebugDetails from '@/components/DebugDetails';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useSalePush } from '@apps/going-once/hooks/useSalePush';

const MAX_ASKS = 3;
const NO_ASKS = 0;
const parseAsks = (stored: unknown) =>
  typeof stored === 'number' && stored >= 0 ? stored : null;

// "Not now" lasts the rest of this visit; the stored count is what makes it come back, up to MAX_ASKS times.
const dismissedThisVisit = new Set<string>();

interface PushCapsuleProps {
  saleId: string;
  uid: string;
}

/** A quiet bar that offers to buzz this phone when someone is interested, asked on its own Turn on tap and never on load. It comes back on a later visit after Not now, up to three times in all, and draws nothing once the phone is reachable or the person turned this sale's push off. */
function PushCapsule({ saleId, uid }: PushCapsuleProps) {
  const { isDeviceMissing, stuckNote, isAsking, failure, problem, turnOn } =
    useSalePush(uid, saleId);
  const [asks, setAsks] = useLocalStorageState(
    `going-once:${uid}:push-asks`,
    NO_ASKS,
    parseAsks,
  );

  // Not now puts off only this bar: the Sale tab's switch keeps the same Turn on for as long as the device is missing.
  if (!isDeviceMissing || asks >= MAX_ASKS || dismissedThisVisit.has(uid))
    return null;

  const dismiss = () => {
    dismissedThisVisit.add(uid);
    setAsks((count) => count + 1);
  };

  return (
    <div className='bg-accent/60 border-border space-y-2 rounded-2xl border px-3 py-2.5'>
      <div className='flex items-center gap-2'>
        <span aria-hidden='true' className='shrink-0 leading-none'>
          🔔
        </span>
        <p
          className={join(
            'text-foreground min-w-0 flex-1 text-sm text-pretty',
            !stuckNote && 'font-medium',
          )}
        >
          {stuckNote ?? "Get a push when someone's interested"}
        </p>
        {!stuckNote && (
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
        )}
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          rounded='full'
          className="relative h-8 shrink-0 px-3 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
          onClick={dismiss}
        >
          Not now
        </Button>
      </div>
      {failure && (
        <p className='text-muted-foreground text-xs text-pretty'>{failure}</p>
      )}
      {problem && <DebugDetails message={problem} />}
    </div>
  );
}

export default PushCapsule;
