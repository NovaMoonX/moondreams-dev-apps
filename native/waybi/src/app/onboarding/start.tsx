import {
  Button,
  cn,
  Input,
  Screen,
  useActionModal,
} from '@moondreams/native-ui';
import { hasBlockedWord, NOT_ALLOWED_NAME } from '@shared/waybi/words';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { PageHeader, GroupHeading, LevelOptions } from '@/circles/parts';
import {
  CIRCLE_NAME_LIMIT,
  CIRCLE_NAME_SUGGESTIONS,
  type CircleInTheMaking,
  circleMade,
  prefetchInvite,
  leaveCircle,
  OFFLINE_LINE,
  OfflineError,
  startCircle,
  useMyCircleIds,
} from '@/data/circles';
import { MAX_CIRCLES_PER_PERSON, type SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { useWatchOnly } from '@/permissions/watchOnly';

// The canvas's OnbStartCircle: name the circle (or pick a suggestion) and choose what it sees, then make it. Leaving
// with a name typed asks first, since the name would be lost. Offline, making is refused before anything is sent; a
// write sent just before the connection dropped is waited on again by the next tap, and undone after a Discard.
export default function StartCircle() {
  const { user } = useAuth();
  const { cids } = useMyCircleIds(user?.uid ?? null);
  const { confirm } = useActionModal();
  const showError = useShowError();
  const [name, setName] = useState('');
  // Someone who only watches starts at Hidden; they can still pick another.
  const watching = useWatchOnly(user?.uid ?? null);
  const [level, setLevel] = useState<SharingLevel>(watching ? 'nothing' : 'live');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef<CircleInTheMaking | null>(null);
  const trimmed = name.trim();
  const isUnkind = hasBlockedWord(trimmed);

  // Once the circle is made, or the person says Discard, the guard is off before the screen leaves (useLeaveGuard).
  const leave = useLeaveGuard(trimmed.length > 0, (proceed) => {
    void confirm({
      title: 'Leave without making the circle?',
      message: `${trimmed} won't be made.`,
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    }).then((discard) => {
      if (!discard) return;
      // A write still on its way lands later; leaving it at once lets the sharing sync remove the empty circle.
      const pending = inFlight.current;
      if (pending && user)
        pending.written
          .then(() => leaveCircle(user.uid, pending.cid))
          .catch((error: unknown) =>
            showError(
              `Couldn't remove ${trimmed}. Leave it from "Your circles".`,
              error,
            ),
          );
      proceed();
    });
  });

  const make = async () => {
    if (!user || trimmed.length === 0 || isUnkind || busy) return;
    if ((cids?.length ?? 0) >= MAX_CIRCLES_PER_PERSON) {
      showError(
        `You're in ${MAX_CIRCLES_PER_PERSON} circles, the most there can be. Leave one to start another.`,
        new Error(`Circle list already holds ${cids?.length} circles`),
      );
      return;
    }
    setBusy(true);
    try {
      const making =
        inFlight.current ??
        (await startCircle(user, trimmed, level, cids?.length ?? 0));
      inFlight.current = making;
      await circleMade(making);
      // The ready screen shows the code: start asking for it now, so it's there or nearly there when the screen opens.
      prefetchInvite(making.cid);
      leave(() =>
        router.replace({
          pathname: '/onboarding/ready',
          params: { cid: making.cid },
        }),
      );
    } catch (error) {
      showError(
        error instanceof OfflineError
          ? OFFLINE_LINE
          : `Couldn't make ${trimmed}. Try again.`,
        error,
      );
      if (!(error instanceof OfflineError)) inFlight.current = null;
      setBusy(false);
    }
  };

  return (
    <Screen
      className='gap-4 pt-3'
      footer={
        <Button
          size='full'
          loading={busy}
          disabled={trimmed.length === 0 || isUnkind}
          onPress={make}
        >
          Make circle
        </Button>
      }
    >
      <View className='gap-1.5'>
        <PageHeader title='Name your circle' />
        <Text className='text-muted-foreground font-sans text-base leading-6'>
          Pick a name everyone in it will know.
        </Text>
      </View>
      <Input
        accessibilityLabel='Circle name'
        placeholder='Us two'
        value={name}
        onChangeText={setName}
        maxLength={CIRCLE_NAME_LIMIT}
        autoCapitalize='words'
        returnKeyType='done'
        testID='circle-name'
        errorMessage={isUnkind ? NOT_ALLOWED_NAME : undefined}
      />
      <View className='flex-row flex-wrap gap-2'>
        {CIRCLE_NAME_SUGGESTIONS.map((suggestion) => {
          const picked = suggestion === trimmed;
          return (
            <Pressable
              key={suggestion}
              accessibilityRole='button'
              accessibilityState={{ selected: picked }}
              onPress={() => setName(suggestion)}
              className={
                picked
                  ? 'bg-secondary border-primary min-h-11 justify-center rounded-full border-2 px-[14px]'
                  : 'border-border min-h-11 justify-center rounded-full border-[1.5px] px-[14px]'
              }
            >
              <Text
                className={cn(
                  'font-sans-extrabold text-sm',
                  picked ? 'text-secondary-foreground' : 'text-foreground',
                )}
              >
                {suggestion}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <GroupHeading>{`What ${trimmed || 'this circle'} can see`}</GroupHeading>
      <LevelOptions value={level} onChange={setLevel} />
    </Screen>
  );
}
