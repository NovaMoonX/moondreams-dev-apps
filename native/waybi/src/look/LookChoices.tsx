import { cn } from '@moondreams/native-ui';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { GroupHeading } from '@/circles/parts';

import { isLooking, type LookSetting } from './lookModel';
import { watchMyLookChoices } from './looks';
import { LookSettingRow } from './LookSettingRow';
import { useLookClock, useLookFrom, useOtherPerson } from './useLookPerson';

/**
 * Who the signed-in person set Never or Always allow for, each as a summary row they tap to change (owner, Dec 23,
 * 9:58 PM ET: someone who says Never needs a list of those people to undo it). Ask me is everyone else, so it's left
 * out, and the list doesn't show when there's nothing on it.
 */
export function LookChoices({ me, className }: { me: string | null; className?: string }) {
  const [choices, setChoices] = useState<Record<string, LookSetting>>({});
  useEffect(() => {
    if (me === null) return;
    return watchMyLookChoices(me, setChoices, (error) => console.warn("Look: couldn't read your Looking choices", error));
  }, [me]);
  const others = Object.keys(choices).sort();
  if (me === null || others.length === 0) return null;
  return (
    <View testID='look-choices' className={cn('gap-2', className)}>
      <GroupHeading>Who can look at you</GroupHeading>
      <Text className='text-muted-foreground font-sans text-sm'>
        Everyone else in your circles can ask, and you pick yes or no each time.
      </Text>
      {others.map((other) => (
        <Choice key={other} me={me} other={other} setting={choices[other]} />
      ))}
    </View>
  );
}

function Choice({ me, other, setting }: { me: string; other: string; setting: LookSetting }) {
  const person = useOtherPerson(me, other);
  const look = useLookFrom(me, other) ?? null;
  const now = useLookClock((at) => (isLooking(look, at) ? (look?.untilMs ?? null) : null), look);
  // Someone no longer in a circle together still shows, by a plain word, so a choice about them can be undone.
  return (
    <LookSettingRow
      me={me}
      viewer={other}
      name={person.name ?? 'Someone who left your circles'}
      setting={setting}
      looking={isLooking(look, now)}
    />
  );
}
