import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useMyBlocks } from '@/data/blocks';
import { PersonAvatar, UNNAMED } from '@/components/PersonRow';
import { useCirclePhotos } from '@/data/photos';

import { openAsks, useAsksToMe } from './dayChoices';
import { useDayReachesMe, usePeopleInMyCircles } from './peopleDays';

// On **Your day**: asks to see your day waiting for an answer, then everyone in your circles, each opening their day
// or the way to ask for it (owner, Dec 25). No lines between rows: space sets them apart.

const firstName = (name: string | null) =>
  (name ?? UNNAMED).trim().split(/\s+/)[0] || UNNAMED;

/** "Maya asked to see your day", one row per open ask, newest first. */
export function AsksToYou({ nowMs }: { nowMs: number }) {
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const asks = useAsksToMe(me);
  const people = usePeopleInMyCircles(me);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  // An ask from someone you blocked is kept so it looks sent to them, and never shown to you.
  const { blocks, error: blocksError } = useMyBlocks(me);
  const open =
    asks.value === undefined || (blocks === null && !blocksError)
      ? []
      : openAsks(asks.value, nowMs).filter(
          ({ asker }) => !Object.hasOwn(blocks ?? {}, asker),
        );
  if (open.length === 0 || people === undefined) return null;
  return (
    <View className='gap-2'>
      {open.map(({ asker }) => {
        const name = firstName(
          people.find((p) => p.uid === asker)?.name ?? null,
        );
        return (
          <Pressable
            key={asker}
            testID={`day-ask-${asker}`}
            accessibilityRole='button'
            onPress={() => router.push(`/day-ask/${asker}`)}
            className='bg-secondary min-h-12 flex-row items-center gap-3 rounded-[18px] px-4 py-3'
          >
            <View className='min-w-0 flex-1'>
              <Text className='font-sans-extrabold text-foreground text-base'>{`${name} asked to see your day`}</Text>
              <Text className='text-muted-foreground font-sans text-[13px]'>
                Tap to choose.
              </Text>
            </View>
            <ChevronRight color={muted} size={20} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Everyone in your circles: whose day you see, and whose you could ask for. */
export function TheirDays() {
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const people = usePeopleInMyCircles(me);
  if (!people || people.length === 0) return null;
  return (
    <View className='gap-1 pt-2'>
      <Text
        accessibilityRole='header'
        className='font-sans-extrabold text-foreground text-lg'
      >
        Their days
      </Text>
      {people.map((person) => (
        <PersonDayRow
          key={person.uid}
          uid={person.uid}
          name={person.name}
          cid={person.cid}
          me={me}
        />
      ))}
    </View>
  );
}

function PersonDayRow({
  uid,
  name,
  cid,
  me,
}: {
  uid: string;
  name: string | null;
  cid: string;
  me: string | null;
}) {
  const reaches = useDayReachesMe(me, uid);
  const photos = useCirclePhotos(cid);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const first = firstName(name);
  return (
    <Pressable
      testID={`their-day-${uid}`}
      accessibilityRole='button'
      onPress={() => router.push(`/day/${uid}`)}
      className='min-h-14 flex-row items-center gap-3 py-1.5'
    >
      <PersonAvatar uid={uid} name={name} freshness='recent' photo={photos[uid] ?? null} />
      <View className='min-w-0 flex-1'>
        <Text
          numberOfLines={1}
          className='font-sans-extrabold text-foreground text-base'
        >
          {name ?? UNNAMED}
        </Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>
          {reaches === undefined
            ? ' '
            : reaches
              ? `See ${first}'s day`
              : `${first} isn't sharing their day`}
        </Text>
      </View>
      <ChevronRight color={muted} size={20} />
    </Pressable>
  );
}
