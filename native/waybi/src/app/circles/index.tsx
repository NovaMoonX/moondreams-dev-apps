import { Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { CirclePicture } from '@/circles/CirclePicture';
import { BackButton, ChoiceRow } from '@/circles/parts';
import {
  LEVEL_CHOICES,
  peopleLine,
  useCircle,
  useMyCircleIds,
} from '@/data/circles';
import { MAX_CIRCLES_PER_PERSON } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';

// Your circles: each circle with who is in it and what it sees of you, and the ways to start or join another.
// Reached from Home until the Sharing tab arrives.
export default function YourCircles() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { cids, error } = useMyCircleIds(uid);
  const showError = useShowError();

  useEffect(() => {
    if (error) showError("Couldn't read your circles. Try again.", error);
  }, [error, showError]);

  const full = (cids?.length ?? 0) >= MAX_CIRCLES_PER_PERSON;

  return (
    <Screen className='gap-4 pt-14'>
      <BackButton />
      <Text
        accessibilityRole='header'
        className='font-title text-foreground text-[30px] leading-[35px]'
      >
        Your circles
      </Text>
      {cids === null ? null : cids.length === 0 ? (
        <Text className='text-muted-foreground font-sans text-base leading-6'>
          You&apos;re not in a circle yet. Start one for the people you want to
          share with, or join one with an invite.
        </Text>
      ) : (
        <View className='bg-muted rounded-[20px]'>
          {cids.map((cid, index) => (
            <View key={cid}>
              {index > 0 ? <View className='bg-border mx-4 h-px' /> : null}
              <CircleRow cid={cid} uid={uid ?? ''} />
            </View>
          ))}
        </View>
      )}
      {full ? (
        <Text className='text-muted-foreground font-sans text-sm'>
          {`You're in ${MAX_CIRCLES_PER_PERSON} circles, the most there can be. Leave one to start or join another.`}
        </Text>
      ) : (
        <View className='gap-2.5'>
          <ChoiceRow
            icon='plus'
            title='Start a circle'
            line='Name it, then invite people'
            onPress={() => router.push('/onboarding/start')}
          />
          <ChoiceRow
            icon='ticket'
            title='Join with an invite'
            line='Use a link or a code'
            onPress={() => router.push('/onboarding/join')}
          />
        </View>
      )}
    </Screen>
  );
}

function CircleRow({ cid, uid }: { cid: string; uid: string }) {
  const { meta, members, error } = useCircle(cid);
  const showError = useShowError();

  useEffect(() => {
    if (error)
      showError("Couldn't read one of your circles. Try again.", error);
  }, [error, showError]);

  const mine = members?.find((member) => member.uid === uid);
  const chip = LEVEL_CHOICES.find(
    (choice) => choice.level === mine?.level,
  )?.chip;
  const line = members ? peopleLine(members, uid) : ' ';
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={`${meta?.name ?? 'Circle'}. ${line}${chip ? `. ${chip}` : ''}`}
      onPress={() =>
        router.push({ pathname: '/circles/[cid]', params: { cid } })
      }
      className='min-h-[64px] flex-row items-center gap-3 px-4 py-3'
    >
      <CirclePicture cid={cid} name={meta?.name ?? null} size={44} />
      <View className='min-w-0 flex-1'>
        <Text
          className='font-sans-extrabold text-foreground text-base'
          numberOfLines={1}
        >
          {meta?.name ?? ' '}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
      </View>
      {chip ? (
        <View className='bg-secondary rounded-full px-3 py-1.5'>
          <Text className='font-sans-extrabold text-secondary-foreground text-[13px]'>
            {chip}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
