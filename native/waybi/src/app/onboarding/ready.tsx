import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Share, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useMyPhoto } from '@/data/photos';
import {
  AvatarStack,
  CodeBoxes,
  Copy,
  GroupHeading,
  LevelChips,
  useAndroidBack,
} from '@/circles/parts';
import {
  formatCode,
  getInvite,
  type Invite,
  inviteFailure,
  setMyLevel,
  shareInvite,
  useCircle,
  useMyCircleIds,
} from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import { Pip } from '@/onboarding/Pip';
import { CelebrateScene } from '@/onboarding/scenes/CelebrateScene';

// The canvas's OnbReadyStarted and OnbReadyJoined: the step after making a circle (share the link or read out the
// code) or joining one (pick what it sees). After the person's first circle, the next step is their phone number,
// which they can skip.

const SEES: Record<SharingLevel, (name: string) => string> = {
  stream: (name) =>
    `**${name}** sees your dot move as you go, every few seconds. You can change it any time.`,
  live: (name) =>
    `**${name}** sees your dot move on the map, whenever they look. You can change it any time.`,
  places: (name) =>
    `**${name}** won't see your dot. They'll just get a note when you get to or leave places you share, like home. You can change it any time.`,
  nothing: (name) =>
    `You'll still see what people in **${name}** share with you, and they won't see where you are. You can change it any time.`,
};

export default function Ready() {
  const { cid, joined } = useLocalSearchParams<{
    cid: string;
    joined?: string;
  }>();
  const { user } = useAuth();
  const showError = useShowError();
  const { cids, error: listError } = useMyCircleIds(user?.uid ?? null);
  const { photo } = useMyPhoto(user?.uid ?? null);
  const circle = useCircle(cid);
  const name = circle.meta?.name ?? '';
  const readError = circle.error ?? listError;

  useEffect(() => {
    if (readError)
      showError("Couldn't read this circle. Try again.", readError);
  }, [readError, showError]);

  const goOn = () => {
    const first = (cids?.length ?? 0) <= 1;
    router.dismissTo('/');
    // After the first circle: your photo (skippable), then your phone number if there isn't one (onboarding/photo.tsx).
    if (first && !photo) router.push('/onboarding/photo');
    else if (first && !user?.phoneNumber)
      router.push({ pathname: '/add-phone', params: { from: 'onboarding' } });
  };

  // The step under this one made or joined the circle already; Back goes on to the circle rather than to it.
  useAndroidBack(
    useCallback(() => {
      router.dismissTo('/');
      router.push({ pathname: '/circles/[cid]', params: { cid } });
    }, [cid]),
  );

  return joined === '1' ? (
    <Joined
      cid={cid}
      name={name}
      circle={circle}
      uid={user?.uid ?? ''}
      onDone={goOn}
    />
  ) : (
    <Started cid={cid} name={name} onDone={goOn} />
  );
}

function Started({
  cid,
  name,
  onDone,
}: {
  cid: string;
  name: string;
  onDone: () => void;
}) {
  const showError = useShowError();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getInvite(cid)
      .then((next) => {
        if (current) setInvite(next);
      })
      .catch((error: unknown) => {
        if (!current) return;
        setFailed(true);
        showError(
          inviteFailure(error, "Couldn't get an invite code. Try again."),
          error,
        );
      });
    return () => {
      current = false;
    };
  }, [cid, attempt, showError]);

  const share = (run: () => Promise<unknown>) =>
    run().catch((error: unknown) =>
      showError("Couldn't open sharing. Try again.", error),
    );
  // On a narrow phone or with large text, Pip and the top space pushed the code card off the first view (320 dp at
  // 1.3 font size, Mac emulator check on #1656): the code comes first there.
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height / fontScale < 640;

  return (
    <Screen
      className={compact ? 'gap-5 px-6 pt-10' : 'gap-5 px-6 pt-[92px]'}
      footer={
        <View className='gap-2'>
          <Button
            size='full'
            disabled={invite === null}
            loading={invite === null && !failed}
            onPress={() =>
              invite && share(() => shareInvite(name, invite.code))
            }
          >
            Share invite link
          </Button>
          <Button variant='tertiary' className='w-full' onPress={onDone}>
            Go to the map
          </Button>
        </View>
      }
    >
      {compact ? null : <ReadyPip />}
      <View className='gap-2.5'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-center text-[30px] leading-[35px]'
        >
          {name ? `${name} is ready` : 'Your circle is ready'}
        </Text>
        <Text className='text-muted-foreground text-center font-sans text-base leading-6'>
          Now invite your people. Send them the link, or read this code out.
        </Text>
      </View>
      <View className='border-border items-center gap-3 rounded-[22px] border-[1.5px] px-3 py-5'>
        <Text className='font-sans-extrabold text-muted-foreground text-[13px]'>
          INVITE CODE
        </Text>
        <CodeBoxes
          code={invite?.code ?? ''}
          boxClassName='max-w-[42px]'
          loading={invite === null && !failed}
        />
        {failed && invite === null ? (
          <Button
            size='sm'
            variant='secondary'
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        ) : (
          // Waybi has no clipboard module: the share sheet copies the code, or sends it straight to an app.
          <Button
            size='sm'
            variant='secondary'
            disabled={invite === null}
            onPress={() =>
              invite &&
              share(() => Share.share({ message: formatCode(invite.code) }))
            }
          >
            Share code
          </Button>
        )}
      </View>
    </Screen>
  );
}

// Pip on a tinted disc with confetti around it.
function ReadyPip() {
  const [primary, live, dusk] = useCSSVariable([
    '--color-primary',
    '--color-live',
    '--color-dusk',
  ]).map((value) => String(value ?? ''));
  return (
    <View
      className='h-[180px] w-[220px] self-center'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View className='bg-secondary absolute top-2.5 left-[30px] size-40 items-center justify-center rounded-full'>
        <View style={{ transform: [{ translateY: -7 }] }}>
          <Pip size={124} />
        </View>
      </View>
      <Svg
        width={220}
        height={180}
        viewBox='0 0 220 180'
        style={{ position: 'absolute' }}
      >
        <Rect
          x={20}
          y={30}
          width={10}
          height={5}
          rx={2}
          fill={primary}
          transform='rotate(-25 25 32)'
        />
        <Rect
          x={190}
          y={30}
          width={10}
          height={5}
          rx={2}
          fill={live}
          transform='rotate(25 195 32)'
        />
        <Circle cx={16} cy={128} r={4.5} fill={live} />
        <Circle cx={204} cy={128} r={4.5} fill={dusk} />
        <Rect
          x={36}
          y={158}
          width={9}
          height={5}
          rx={2}
          fill={dusk}
          transform='rotate(-15 40 160)'
        />
        <Rect
          x={175}
          y={158}
          width={9}
          height={5}
          rx={2}
          fill={primary}
          transform='rotate(15 180 160)'
        />
      </Svg>
    </View>
  );
}

function Joined({
  cid,
  name,
  circle,
  uid,
  onDone,
}: {
  cid: string;
  name: string;
  circle: ReturnType<typeof useCircle>;
  uid: string;
  onDone: () => void;
}) {
  const showError = useShowError();
  const mine = circle.members?.find((member) => member.uid === uid);
  const level = mine?.level ?? 'places';

  const pick = (next: SharingLevel) =>
    setMyLevel(uid, cid, next).catch((error: unknown) =>
      showError(`Couldn't change what ${name} sees. Try again.`, error),
    );

  return (
    <Screen
      className='gap-[18px] px-6 pt-[72px]'
      footer={
        <Button size='full' onPress={onDone}>
          Go to the map
        </Button>
      }
    >
      <CelebrateScene />
      <View className='gap-2.5'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-center text-[30px] leading-[35px]'
        >
          {name ? `You're in ${name}` : "You're in"}
        </Text>
        {circle.members ? <AvatarStack members={circle.members} /> : null}
      </View>
      <View className='gap-2'>
        <View className='items-center'>
          <GroupHeading>{`What ${name || 'this circle'} can see`}</GroupHeading>
        </View>
        <LevelChips value={level} onChange={pick} />
        <Text className='text-muted-foreground text-center font-sans text-sm leading-5'>
          <Copy text={SEES[level](name || 'This circle')} />
        </Text>
      </View>
    </Screen>
  );
}
