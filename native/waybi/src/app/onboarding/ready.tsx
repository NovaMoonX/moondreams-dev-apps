import { Button, Screen } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Share, Text, useWindowDimensions, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useMyPhoto, usePhotosIn } from '@/data/photos';
import { CirclePicture } from '@/circles/CirclePicture';
import { ChangePicture } from '@/circles/CirclePictureSheet';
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
import { afterLevelPicked } from '@/permissions/watchOnly';
import { WaybiArt } from '@/art/WaybiArt';
import { useWaitingLevel } from '@/data/pendingChoices';

// The canvas's OnbReadyStarted and OnbReadyJoined: the step after making a circle (share the link or read out the
// code) or joining one (pick what it sees). After the person's first circle, the next step is their phone number,
// which they can skip.

const SEES: Record<SharingLevel, (name: string) => string> = {
  stream: (name) =>
    `**${name}** sees your dot move as you go, every few seconds. You can change it any time.`,
  live: (name) =>
    `**${name}** sees your dot move on the map, whenever they look. You can change it any time.`,
  places: (name) =>
    `**${name}** won't see your dot. They'll just be notified when you get to or leave places you share, like home. You can change it any time.`,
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
    // After the first circle: whether to share your day too (owner, Dec 25: told when location sharing starts), then
    // your photo (skippable), then your phone number if there isn't one (onboarding/photo.tsx).
    const next =
      first && !photo
        ? '/onboarding/photo'
        : first && !user?.phoneNumber
          ? '/add-phone?from=onboarding'
          : null;
    if (first)
      router.push({ pathname: '/share-day', params: next ? { next } : {} });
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
    <Started cid={cid} name={name} uid={user?.uid ?? ''} onDone={goOn} />
  );
}

function Started({
  cid,
  name,
  uid,
  onDone,
}: {
  cid: string;
  name: string;
  uid: string;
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
  // On a narrow phone or with large text, the picture and the top space pushed the code card off the first view (320 dp
  // at 1.3 font size, Mac emulator check on #1656): the code comes first there, and the circle's page has the picture.
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 360 || height / fontScale < 640;

  return (
    <Screen
      className={compact ? 'gap-5 px-6 pt-10' : 'gap-5 px-6 pt-[72px]'}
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
      {/* Already the circle's own, from its name, so nobody has to pick one here. */}
      {compact ? null : (
        <View className='items-center gap-3'>
          <CirclePicture cid={cid} name={name || null} size={120} />
          <ChangePicture cid={cid} name={name} uid={uid} />
        </View>
      )}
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
  const photoOf = usePhotosIn(cid, uid || null);
  const level = useWaitingLevel(uid, cid) ?? mine?.level ?? 'places';

  const pick = (next: SharingLevel) =>
    setMyLevel(uid, cid, next, mine?.level ?? 'places')
      .then(() => afterLevelPicked(next, '/map'))
      .catch((error: unknown) =>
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
      <WaybiArt id='celebrate' />
      <View className='gap-2.5'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-center text-[30px] leading-[35px]'
        >
          {name ? `You're in ${name}` : "You're in"}
        </Text>
        {circle.members ? <AvatarStack members={circle.members} photoOf={photoOf} /> : null}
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
