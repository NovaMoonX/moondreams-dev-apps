import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { BackButton, CodeBoxes } from '@/circles/parts';
import {
  cleanCode,
  type InviteLook,
  inviteFailure,
  joinWithInvite,
  lookUpInvite,
} from '@/data/circles';
import { useShowError } from '@/debug/DebugDetails';
import { forgetInviteCode } from '@/onboarding/afterSignIn';

type Found =
  | { kind: 'none' }
  | { kind: 'looking'; code: string }
  | { kind: 'found'; code: string; look: InviteLook };

const people = (count: number) =>
  `${count} ${count === 1 ? 'person' : 'people'}`;

// The canvas's OnbJoinCode: type the code (or arrive from an invite link with it filled in), see which circle it is,
// then join. The code is checked by the server as soon as all six characters are in.
export default function JoinWithCode() {
  const params = useLocalSearchParams<{ code?: string }>();
  const showError = useShowError();
  const [code, setCode] = useState(() => cleanCode(params.code ?? ''));
  const [found, setFound] = useState<Found>(() =>
    code.length === 6 ? { kind: 'looking', code } : { kind: 'none' },
  );
  const [joining, setJoining] = useState(false);
  const live = String(useCSSVariable('--color-live') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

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
        setFound({ kind: 'none' });
        showError(
          inviteFailure(error, "Couldn't check that code. Try again."),
          error,
        );
      });
    return () => {
      current = false;
    };
  }, [code, showError]);

  const onType = (text: string) => {
    const next = cleanCode(text);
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
      const joined = await joinWithInvite(code);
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
        <CodeBoxes code={code} active={code.length < 6 ? code.length : null} />
        {/* One field over the boxes takes the typing, pasting and the keyboard's suggestions. */}
        <TextInput
          value={code}
          onChangeText={onType}
          autoFocus={code.length < 6}
          autoCapitalize='characters'
          autoCorrect={false}
          autoComplete='off'
          caretHidden
          maxLength={10}
          accessibilityLabel='Invite code'
          testID='invite-code-input'
          className='absolute inset-0 font-sans text-transparent'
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
          <Svg width={22} height={22} viewBox='0 0 24 24' fill='none'>
            <Path
              d='M5 12l5 5 9-10'
              stroke={live}
              strokeWidth={2.5}
              strokeLinecap='round'
              strokeLinejoin='round'
            />
          </Svg>
        </View>
      ) : null}
      <View className='flex-row items-start gap-2.5'>
        <Svg
          width={18}
          height={18}
          viewBox='0 0 24 24'
          fill='none'
          style={{ marginTop: 1 }}
        >
          <Path
            d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'
            stroke={muted}
            strokeWidth={2}
            strokeLinecap='round'
          />
          <Path
            d='M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'
            stroke={muted}
            strokeWidth={2}
            strokeLinecap='round'
          />
        </Svg>
        <Text className='text-muted-foreground flex-1 font-sans text-sm leading-5'>
          Got a link instead? Open it on this phone and Waybi brings you right
          here.
        </Text>
      </View>
    </Screen>
  );
}
