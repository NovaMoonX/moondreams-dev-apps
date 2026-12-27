import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Check, Link } from 'lucide-react-native';
import { Text, TextInput, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import {
  BackButton,
  CodeBoxes,
  Copy,
  goBack,
  GroupHeading,
  LEVEL_SEES,
  LevelChips,
  useAndroidBack,
} from '@/circles/parts';
import {
  cleanCode,
  codeFromText,
  formatCode,
  type InviteLook,
  inviteFailure,
  isInviteRefusal,
  joinWithInvite,
  lookUpInvite,
} from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import { forgetInviteCode } from '@/onboarding/afterSignIn';

type Found =
  | { kind: 'none' }
  | { kind: 'looking'; code: string }
  | { kind: 'failed'; code: string; canRetry: boolean }
  | { kind: 'found'; code: string; look: InviteLook };

const people = (count: number) =>
  `${count} ${count === 1 ? 'person' : 'people'}`;

// The canvas's OnbJoinCode: type the code (or arrive from an invite link with it filled in, or paste the message it
// came in), see which circle it is, then join. The code is checked by the server as soon as all six characters are in.
export default function JoinWithCode() {
  const params = useLocalSearchParams<{ code?: string }>();
  const showError = useShowError();
  const [code, setCode] = useState(() => cleanCode(params.code ?? ''));
  const [found, setFound] = useState<Found>(() =>
    code.length === 6 ? { kind: 'looking', code } : { kind: 'none' },
  );
  const [joining, setJoining] = useState(false);
  // What the circle sees from the moment they're in (owner, Dec 27): picked here, before joining, so a new person is
  // never shared at a level they didn't see. Arrive & leave is picked to start, the level everyone joined at before.
  const [level, setLevel] = useState<SharingLevel>('places');
  const [attempt, setAttempt] = useState(0);
  const live = String(useCSSVariable('--color-live') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  useAndroidBack(goBack);

  useEffect(() => forgetInviteCode(), []);

  useEffect(() => {
    if (code.length < 6) return;
    let current = true;
    lookUpInvite(code)
      .then((look) => {
        if (current) setFound({ kind: 'found', code, look });
      })
      .catch((error: unknown) => {
        if (!current) return;
        setFound({ kind: 'failed', code, canRetry: !isInviteRefusal(error) });
        showError(
          inviteFailure(error, "Couldn't check that code. Try again."),
          error,
        );
      });
    return () => {
      current = false;
    };
  }, [code, attempt, showError]);

  const tryAgain = () => {
    setFound({ kind: 'looking', code });
    setAttempt((n) => n + 1);
  };

  const onType = (text: string) => {
    const next = codeFromText(text);
    setCode(next);
    setFound(
      next.length === 6 ? { kind: 'looking', code: next } : { kind: 'none' },
    );
  };

  const look =
    found.kind === 'found' && found.code === code ? found.look : null;

  const join = async () => {
    if (!look) return;
    if (look.alreadyIn) {
      router.replace({ pathname: '/circles/[cid]', params: { cid: look.cid } });
      return;
    }
    setJoining(true);
    try {
      const joined = await joinWithInvite(code, level);
      router.replace({
        pathname: '/onboarding/ready',
        params: { cid: joined.cid, joined: '1' },
      });
    } catch (error) {
      showError(
        inviteFailure(error, `Couldn't join ${look.name}. Try again.`),
        error,
      );
      setJoining(false);
    }
  };

  return (
    <Screen
      className='gap-[18px] pt-14'
      footer={
        found.kind === 'failed' && found.canRetry && found.code === code ? (
          <Button size='full' variant='secondary' onPress={tryAgain}>
            Try again
          </Button>
        ) : (
          <Button
            size='full'
            disabled={look === null}
            loading={joining || found.kind === 'looking'}
            onPress={join}
          >
            {look
              ? look.alreadyIn
                ? `Open ${look.name}`
                : `Join ${look.name}`
              : 'Join'}
          </Button>
        )
      }
    >
      <BackButton />
      <View className='gap-1.5'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[35px]'
        >
          Join with an invite
        </Text>
        <Text className='text-muted-foreground font-sans text-base leading-6'>
          Type the code someone read out or sent you.
        </Text>
      </View>
      <View>
        <CodeBoxes
          code={code}
          active={code.length < 6 ? code.length : null}
          hidden
        />
        {/* One field over the boxes takes the typing, pasting (a whole message, even) and the keyboard's
            suggestions, and is the one stop a screen reader makes on the code. */}
        <TextInput
          value={code}
          onChangeText={onType}
          autoFocus={code.length < 6}
          autoCapitalize='characters'
          autoCorrect={false}
          autoComplete='off'
          caretHidden
          maxLength={400}
          accessibilityLabel='Invite code'
          accessibilityValue={{
            text: code.length > 0 ? formatCode(code) : 'empty',
          }}
          testID='invite-code-input'
          className='absolute inset-0 font-sans'
          // Android draws a TextInput's text over the boxes when it is made clear with text-transparent or 'transparent'
          // (both read as no colour set), so it gets a colour too faint to see (Mac emulator checks on #1656, Dec 22).
          style={{ color: 'rgba(0,0,0,0.004)' }}
          selectionColor='transparent'
          underlineColorAndroid='transparent'
        />
      </View>
      {look ? (
        <View
          accessible
          accessibilityLabel={`Code found: ${look.name}. ${look.alreadyIn ? "You're already in it." : `${look.inviterName ? `${look.inviterName} invited you, ` : ''}${people(look.memberCount)}.`}`}
          className='bg-secondary flex-row items-center gap-[14px] rounded-[20px] px-4 py-[14px]'
        >
          <View className='bg-background size-11 items-center justify-center rounded-full'>
            <Text className='font-sans-extrabold text-foreground'>
              {(look.inviterName ?? look.name).charAt(0).toUpperCase()}
            </Text>
          </View>
          <View className='min-w-0 flex-1'>
            <Text className='font-sans-extrabold text-foreground text-[17px]'>
              {look.name}
            </Text>
            <Text className='text-secondary-foreground font-sans text-sm'>
              {look.alreadyIn
                ? `You're already in it · ${people(look.memberCount)}`
                : `${look.inviterName ? `${look.inviterName} invited you · ` : ''}${people(look.memberCount)}`}
            </Text>
          </View>
          <Check size={22} color={live} strokeWidth={2.5} />
        </View>
      ) : null}
      {look && !look.alreadyIn ? (
        <View className='gap-2' testID='join-level'>
          <GroupHeading>{`What ${look.name} will see`}</GroupHeading>
          <LevelChips value={level} onChange={setLevel} />
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            <Copy text={LEVEL_SEES[level](look.name)} />
          </Text>
        </View>
      ) : null}
      <View className='flex-row items-start gap-2.5'>
        <Link
          size={18}
          color={muted}
          strokeWidth={2}
          style={{ marginTop: 1 }}
        />
        <Text className='text-muted-foreground flex-1 font-sans text-sm leading-5'>
          Got a link instead? Open it on this phone and Waybi brings you right
          here.
        </Text>
      </View>
    </Screen>
  );
}
