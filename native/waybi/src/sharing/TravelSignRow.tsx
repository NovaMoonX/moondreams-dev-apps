import { getDatabase, onValue, ref, set } from '@react-native-firebase/database';
import { Car } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useShowError } from '@/debug/DebugDetails';
import { IconMark, RowGroup } from '@/sharing/parts';

/**
 * The person's own switch for the small sign on their pin for walking, running, cycling or in a vehicle (Nova, Dec 30:
 * on to start, #1786). Kept at `waybi/settings/{uid}/travelSign`, which only they and our server read; missing means on.
 * It's one yes or no, gone with the account. The phone follows it
 * (src/tracking/useTravelSign.ts): off, it never sends the sign, so nobody sees one.
 */
export function TravelSignRow({ uid }: { uid: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const showError = useShowError();
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  useEffect(
    () =>
      onValue(
        ref(getDatabase(), `waybi/settings/${uid}/travelSign`),
        (snap) => setOn(snap.val() !== false),
        (error) => showError("Couldn't read this setting.", error),
      ),
    [uid, showError],
  );
  const change = (next: boolean) => {
    setOn(next);
    set(ref(getDatabase(), `waybi/settings/${uid}/travelSign`), next).catch((error) => {
      setOn(!next);
      showError("Couldn't save this setting. Try again.", error);
    });
  };
  return (
    <RowGroup title='On your pin'>
      <View className='min-h-14 flex-row items-center gap-3 px-4 py-2'>
        <IconMark icon={Car} />
        <View className='min-w-0 flex-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>Show how I get around</Text>
          <Text className='text-muted-foreground font-sans text-sm'>A small sign when you walk, bike or drive.</Text>
        </View>
        <Switch
          testID='travel-sign-switch'
          accessibilityLabel='Show a sign on my pin for how I get around'
          value={on ?? true}
          disabled={on === null}
          onValueChange={change}
          trackColor={{ true: plum }}
          // Android's own knob is teal; ours matches the app's surfaces.
          thumbColor={knob}
        />
      </View>
    </RowGroup>
  );
}
