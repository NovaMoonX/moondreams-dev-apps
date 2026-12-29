import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { Bell } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Switch, Text } from 'react-native';
import { useCSSVariable } from 'uniwind';

import type { Blocks } from '@/blocks/blockModel';
import { PersonPicture } from '@/components/PersonPicture';
import { useMySetting } from '@/data/mySetting';
import { useCirclePhotos } from '@/data/photos';
import { useInFront } from '@/lib/useInFront';
import { IconMark, Row, RowGroup } from '@/sharing/parts';
import type { MyCircle } from '@/sharing/useSharing';

import { dayOf, LOOKERS_SHOWN, lookersToday, msToMidnight, timesWord } from './lookedModel';

/** The day on this phone, moved on at midnight and whenever the tab comes back in front. */
function useToday(): string {
  const inFront = useInFront();
  const [today, setToday] = useState(() => dayOf(Date.now()));
  useEffect(() => {
    if (!inFront) return undefined;
    setToday(dayOf(Date.now()));
    const timer = setTimeout(() => setToday(dayOf(Date.now())), msToMidnight(Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [inFront, today]);
  return today;
}

/**
 * Who looked at you today (owner, Dec 29, as drawn): each person and how many times, and a switch to be notified.
 * `waybi/whoLooked/{me}` is written only by the server and read only by the person looked at. `blocks` null means they
 * aren't read yet, so nobody shows for a moment who shouldn't.
 */
export function WhoLooked({
  uid,
  circles,
  blocks,
  onError,
}: {
  uid: string;
  circles: MyCircle[];
  blocks: Blocks | null;
  onError: (error: Error) => void;
}) {
  const [read, setRead] = useState<{ value: unknown } | null>(null);
  const [isAll, setIsAll] = useState(false);
  const today = useToday();
  const { on, change } = useMySetting(uid, 'lookAlerts', false);
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  useEffect(
    () => onValue(ref(getDatabase(), `waybi/whoLooked/${uid}`), (snap) => setRead({ value: snap.val() }), onError),
    [uid, onError],
  );
  const lookers = blocks === null ? [] : lookersToday(read?.value, today, (other) => Object.hasOwn(blocks, other));
  const shown = isAll ? lookers : lookers.slice(0, LOOKERS_SHOWN);
  return (
    <RowGroup title='Who looked at you today'>
      {shown.map(({ uid: other, count }) => {
        const circle = circles.find(({ members }) => members?.some((member) => member.uid === other)) ?? null;
        const name = circle?.members?.find((member) => member.uid === other)?.name ?? null;
        return <Looker key={other} uid={other} name={name} cid={circle?.cid ?? null} times={timesWord(count)} />;
      })}
      {read !== null && blocks !== null && lookers.length === 0 ? (
        <Text testID='nobody-looked' className='text-muted-foreground px-4 py-3 font-sans text-base'>
          Nobody yet
        </Text>
      ) : null}
      {shown.length < lookers.length ? (
        <Pressable
          testID='show-all-lookers'
          accessibilityRole='button'
          onPress={() => setIsAll(true)}
          className='min-h-12 justify-center px-4 active:opacity-80'
        >
          <Text className='font-sans-bold text-foreground text-base'>{`Show all ${lookers.length}`}</Text>
        </Pressable>
      ) : null}
      <Row
        testID='look-alerts'
        mark={<IconMark icon={Bell} />}
        title='Notify me when someone looks'
        action={
          <Switch
            testID='look-alerts-switch'
            accessibilityLabel='Notify me when someone looks'
            value={on ?? false}
            disabled={on === null}
            onValueChange={change}
            trackColor={{ true: plum }}
            // Android's own knob is teal; ours matches the app's surfaces.
            thumbColor={knob}
          />
        }
      />
    </RowGroup>
  );
}

function Looker({ uid, name, cid, times }: { uid: string; name: string | null; cid: string | null; times: string }) {
  const photo = useCirclePhotos(cid)[uid] ?? null;
  // Someone who looked and has left your circles since, or a one-to-one share outside them.
  const title = name ?? 'Someone you shared with';
  return (
    <Row
      testID={`looked-${uid}`}
      mark={<PersonPicture uid={uid} name={name} photo={photo} />}
      title={title}
      isName
      value={times}
    />
  );
}
