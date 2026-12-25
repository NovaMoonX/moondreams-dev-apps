import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useCircle, useMyCircleIds } from '@/data/circles';

import { useHistoryOff, useShareStart } from './dayChoices';

// The line that always says who sees the person's day (owner, Dec 25, drawings 2 and 3): "Not shared yet" until they
// say yes, then the circles that see it. One tap opens "Share your day too?" or "Who sees your day". On **Your day**
// and in **Sharing**.

export function WhoSeesYourDay() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const start = useShareStart(uid);
  const off = useHistoryOff(uid);
  const { cids } = useMyCircleIds(uid);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  if (start.value === undefined) return null;
  const on =
    start.value === null
      ? []
      : (cids ?? []).filter((cid) => !(off.value?.circles ?? []).includes(cid));
  return (
    <Pressable
      testID='who-sees-your-day'
      accessibilityRole='button'
      onPress={() => router.push('/share-day')}
      className='bg-muted min-h-12 flex-row items-center gap-3 rounded-[18px] px-4 py-3'
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          {start.value === null
            ? 'Your day · Not shared yet'
            : 'Who sees your day'}
        </Text>
        {start.value === null ? (
          <Text className='text-muted-foreground font-sans text-[13px]'>
            Tap to choose who sees it.
          </Text>
        ) : (
          <CircleNames cids={on} />
        )}
      </View>
      <ChevronRight color={muted} size={20} />
    </Pressable>
  );
}

/**
 * The circles that see the day, one chip each; a circle at Arrive & leave or Hidden draws none, since it doesn't
 * (Arrive & leave's own view of a day isn't built yet).
 */
function CircleNames({ cids }: { cids: string[] }) {
  if (cids.length === 0)
    return (
      <Text className='text-muted-foreground font-sans text-[13px]'>
        Nobody yet. Tap to change.
      </Text>
    );
  return (
    <View className='flex-row flex-wrap gap-1.5 pt-1'>
      {cids.map((cid) => (
        <CircleChip key={cid} cid={cid} />
      ))}
    </View>
  );
}

function CircleChip({ cid }: { cid: string }) {
  const { user } = useAuth();
  const { meta, members } = useCircle(cid);
  const level = members?.find((member) => member.uid === user?.uid)?.level;
  if (!meta || (level !== 'stream' && level !== 'live')) return null;
  return (
    <View className='bg-background rounded-full px-2.5 py-0.5'>
      <Text className='font-sans-bold text-foreground text-[13px]'>
        {meta.name}
      </Text>
    </View>
  );
}
