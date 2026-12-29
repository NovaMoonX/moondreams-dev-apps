import { Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useMySetting } from '@/data/mySetting';

/**
 * Your account's notification setting for a quiet phone (Dec 24, Nova: one on/off, on by default): the server notifies
 * you when Waybi hasn't sent your location in a while (functions/src/apps/waybi/quietPhones.ts). Kept at
 * `waybi/settings/{uid}/quietAlerts`, which only you read and write; missing means on. Turned off, Waybi still checks
 * its tracking each time it opens and shows what's missing on the map.
 */
export function QuietAlertsRow({ uid }: { uid: string }) {
  const { on, change } = useMySetting(uid, 'quietAlerts', true);
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  return (
    <View className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
      <View className='flex-1'>
        <Text className='font-sans-bold text-foreground text-base'>When my location stops updating</Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          Get notified if Waybi hasn&apos;t sent your location in a while.
        </Text>
      </View>
      <Switch
        testID='quiet-alerts-switch'
        accessibilityLabel='Notify me when my location stops updating'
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
