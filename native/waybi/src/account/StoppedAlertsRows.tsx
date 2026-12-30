import { getDatabase, onValue, ref, set } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';
import { Platform, Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useShowError } from '@/debug/DebugDetails';

/**
 * Your account's two notifications for when your location stops being shared, each with its own switch, on unless you
 * turn it off (Nova, Dec 24 and Dec 29: the one sent at once "is separate from the other notification we're building
 * with back off"). Kept at `waybi/settings/{uid}`, which only you and Waybi's server read; deleted with the account.
 *
 * - `stopAlerts`: the phone tells you itself, once, as soon as it can tell. Android only for now, so the row is too.
 * - `quietAlerts`: the server reminds you while no spot comes (functions/src/apps/waybi/quietPhones.ts). Turned off,
 *   Waybi still checks its tracking each time it opens and shows what's missing on the map.
 */
export function StoppedAlertsRows({ uid }: { uid: string }) {
  return (
    <View className='gap-2'>
      <View className='bg-muted rounded-2xl py-1'>
        {Platform.OS === 'android' ? (
          <SettingRow
            uid={uid}
            setting='stopAlerts'
            title='Tell me right away'
            line='Once, as soon as Waybi can tell.'
            label='Notify me right away when my location stops being shared'
            testID='stop-alerts-switch'
          />
        ) : null}
        <SettingRow
          uid={uid}
          setting='quietAlerts'
          title='Keep reminding me'
          line='After 1 hour, 4 hours, then once a day for 3 days.'
          label='Keep reminding me while my location is not being shared'
          testID='quiet-alerts-switch'
        />
      </View>
      <Text className='text-muted-foreground px-4 font-sans text-sm'>
        {"You won't get these when you pick Hidden or take a break yourself."}
      </Text>
    </View>
  );
}

function SettingRow({
  uid,
  setting,
  title,
  line,
  label,
  testID,
}: {
  uid: string;
  setting: 'stopAlerts' | 'quietAlerts';
  title: string;
  line: string;
  label: string;
  testID: string;
}) {
  const [on, setOn] = useState<boolean | null>(null);
  const showError = useShowError();
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  useEffect(
    () =>
      onValue(
        ref(getDatabase(), `waybi/settings/${uid}/${setting}`),
        (snap) => setOn(snap.val() !== false),
        (error) => showError("Couldn't read this setting.", error),
      ),
    [uid, setting, showError],
  );
  const change = (next: boolean) => {
    setOn(next);
    set(ref(getDatabase(), `waybi/settings/${uid}/${setting}`), next).catch((error) => {
      setOn(!next);
      showError("Couldn't save this setting. Try again.", error);
    });
  };
  return (
    <View className='min-h-14 flex-row items-center gap-3 px-4 py-2'>
      <View className='flex-1'>
        <Text className='font-sans-bold text-foreground text-base'>{title}</Text>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
      </View>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={on ?? true}
        disabled={on === null}
        onValueChange={change}
        trackColor={{ true: plum }}
        // Android's own knob is teal; ours matches the app's surfaces.
        thumbColor={knob}
      />
    </View>
  );
}
