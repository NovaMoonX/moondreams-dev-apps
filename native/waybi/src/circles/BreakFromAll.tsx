import { Button } from '@moondreams/native-ui';
import { useState } from 'react';
import { Text } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useOtherCircles } from '@/circles/useCircleSees';
import { useShowError } from '@/debug/DebugDetails';
import { BREAK_TILL_BACK, breakIsOpenEnded } from '@/data/breakTimes';
import { useMyCircleIds } from '@/data/circles';
import { takeBreak } from '@/data/levels';
import { BreakIcon } from '@/ui/BreakIcon';

// While a screen stands in for the app (**Time for an update**, **A few rules first**), the phone can keep sharing where
// it is (its tracking service runs either way), so the person needs a way to stop being seen without doing what the
// screen asks (#1912). A break "Till I'm back" from every circle does it without touching their levels: their circles see
// "Taking a break" with no spot, and once they are in again each circle's **I'm back** brings it back as it was. Only for
// someone signed in with a circle.

type BreakFromAllProps = {
  /** When they can end it, as the line after says it: "After you update". */
  after: string;
  testID: string;
};

export function BreakFromAll({ after, testID }: BreakFromAllProps) {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { cids } = useMyCircleIds(user ? uid : null);
  const { others } = useOtherCircles(uid, cids, '');
  const showError = useShowError();
  const [sending, setSending] = useState(false);
  const ink = String(useCSSVariable('--color-foreground') ?? '');

  if (!user || cids === null || cids.length === 0 || others.length < cids.length) return null;

  if (others.every((circle) => breakIsOpenEnded(circle.me.breakUntil))) {
    return (
      <Text testID={`${testID}-done`} className='font-sans text-muted-foreground text-center text-sm'>
        {`You're on a break from all your circles, so they don't see where you are. ${after}, tap `}
        <Text className='font-sans-bold text-foreground'>I&apos;m back</Text> in each circle.
      </Text>
    );
  }

  const pause = () => {
    setSending(true);
    Promise.all(
      others
        .filter((circle) => !breakIsOpenEnded(circle.me.breakUntil))
        .map((circle) => takeBreak(circle.cid, uid, BREAK_TILL_BACK, circle.me.breakUntil)),
    )
      .catch((error) => showError("Couldn't start the break. Try again in a moment.", error))
      .finally(() => setSending(false));
  };

  return (
    <Button
      testID={testID}
      variant='tertiary'
      className='w-full'
      icon={<BreakIcon size={18} color={ink} strokeWidth={2} />}
      loading={sending}
      onPress={pause}
    >
      Take a break from all circles
    </Button>
  );
}
