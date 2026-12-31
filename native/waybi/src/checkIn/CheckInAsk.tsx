import { Button, useToast } from '@moondreams/native-ui';
import { MessageCircleHeart } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { askState, readAskReply } from '@/data/checkIns';
import { formatClock } from '@/data/clock';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError, callFunction } from '@/lib/firebase/callable';

import { CheckInIntro } from './CheckInIntro';
import { checkInTap } from './introModel';
import { isCheckInExplained, markCheckInExplained } from './introStore';
import { useCheckIn } from './useCheckIn';

/**
 * **Check in** on someone's page (#1679): asks how they are, and only their own tap on the answer shares anything. The
 * first tap on this phone explains that and sends nothing until they choose Ask (CheckInIntro, #2087). It
 * shares its row with `beside` (Directions), and alone it's a shorter button in the middle. Under the row, one short
 * line on the last ask, read from the record both of them can see. The name stays off the button, since the page is
 * theirs (owner, Dec 28); screen readers keep it.
 */
export function CheckInAsk({ uid, name, beside }: { uid: string; name: string; beside: ReactNode }) {
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const record = useCheckIn(uid, me);
  const showError = useShowError();
  const { addToast } = useToast();
  const onSecondary = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const [busy, setBusy] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const state = askState(record ?? null, nowMs, (ms) => formatClock(ms, nowMs));

  // Back on when the 10 minutes are up, and the line's times stay right.
  useEffect(() => {
    const wait = state.againAt === null ? 60_000 : Math.max(1_000, state.againAt - Date.now());
    const timer = setTimeout(() => setNowMs(Date.now()), Math.min(wait, 60_000));
    return () => clearTimeout(timer);
  }, [state.againAt, nowMs]);

  if (me === null || me === uid) return beside ? <View className='flex-row'>{beside}</View> : null;

  const ask = async () => {
    setBusy(true);
    try {
      const reply = readAskReply(await callFunction<unknown>('askWaybiCheckIn', { to: uid }));
      setNowMs(Date.now());
      addToast({
        title: reply?.delivery === 'noPhone' ? "Asked. Their phone can't get notifications yet." : 'Asked',
        type: 'success',
      });
    } catch (error) {
      const reason = error instanceof CallableError ? error.details?.reason : undefined;
      if (reason === 'tooSoon') showError('You asked a few minutes ago. Try again soon.', error);
      else if (reason === 'tooManyAsks') showError("They've been asked a lot this hour. Try again later.", error);
      else showError("Couldn't ask. Try again.", error);
    } finally {
      setBusy(false);
    }
  };

  // Greyed after an ask, the button itself says so, since the line under it can sit below the fold of the sheet
  // (three-button phones, #2022's run): a grey button with nothing said reads as broken.
  const asked = record !== undefined && record !== null && !state.canAsk;

  return (
    <View className='gap-1.5'>
      <View className='flex-row flex-wrap justify-center gap-2.5'>
        {beside}
        <Button
          testID='person-check-in'
          variant='secondary'
          size={beside ? 'half' : 'lg'}
          className={beside ? undefined : 'min-w-[60%]'}
          accessibilityLabel={asked ? `Asked ${name} to check in` : `Ask ${name} to check in`}
          icon={<MessageCircleHeart size={20} color={onSecondary} strokeWidth={2.2} />}
          loading={busy}
          disabled={busy || record === undefined || !state.canAsk}
          onPress={() => (checkInTap(isCheckInExplained()) === 'ask' ? void ask() : setExplaining(true))}
        >
          {asked ? 'Asked' : 'Check in'}
        </Button>
      </View>
      {state.line ? (
        <Text testID='person-check-in-line' className='font-sans text-muted-foreground px-1 text-center text-[13px]'>
          {state.line}
        </Text>
      ) : null}
      <CheckInIntro
        name={name}
        isOpen={explaining}
        onClose={() => setExplaining(false)}
        onAsk={() => {
          markCheckInExplained();
          setExplaining(false);
          void ask();
        }}
      />
    </View>
  );
}
