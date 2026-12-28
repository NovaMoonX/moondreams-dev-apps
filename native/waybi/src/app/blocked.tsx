import { Button, Screen } from '@moondreams/native-ui';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { blockedLine } from '@/blocks/blockModel';
import { BlockedRow } from '@/blocks/BlockedRow';
import { usePersonSheet } from '@/blocks/PersonSheet';
import { BackButton, goBack, useAndroidBack } from '@/circles/parts';
import { useMyBlocks } from '@/data/blocks';
import { useShowError } from '@/debug/DebugDetails';

// People you blocked, from **Your account**: each with when, and **Unblock**. Someone the person no longer shares a
// circle with is still here, under the name they had when they were blocked.
export default function BlockedPeople() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { blocks, error } = useMyBlocks(uid || null);
  const showError = useShowError();
  const [nowMs] = useState(() => Date.now());
  const personSheet = usePersonSheet(uid);
  useAndroidBack(goBack);

  useEffect(() => {
    if (error) showError("Couldn't load the people you blocked. Go back and try again.", error);
  }, [error, showError]);

  const people = Object.entries(blocks ?? {}).sort(([, a], [, b]) => b.at - a.at);
  return (
    <Screen className='gap-4 pt-3'>
      <View className='flex-row items-center gap-3'>
        <BackButton />
        <Text accessibilityRole='header' className='font-title text-foreground min-w-0 flex-1 text-[26px] leading-[31px]'>
          People you blocked
        </Text>
      </View>
      {blocks !== null && people.length === 0 ? (
        <Text testID='nobody-blocked' className='text-muted-foreground font-sans text-base leading-6'>
          You haven&apos;t blocked anyone. To block someone, open their page from the map or from a circle.
        </Text>
      ) : null}
      <View className='gap-1'>
        {people.map(([them, { at, name }]) => (
          <BlockedRow
            key={them}
            uid={them}
            name={name}
            line={blockedLine(at, nowMs)}
            action={
              <Button
                testID={`unblock-${them}`}
                size='sm'
                variant='outline'
                accessibilityLabel={`Unblock ${name ?? 'this person'}`}
                onPress={() => personSheet.open({ uid: them, name, blocked: true }, null, 'unblock')}
              >
                Unblock
              </Button>
            }
          />
        ))}
      </View>
      {personSheet.sheet}
    </Screen>
  );
}
