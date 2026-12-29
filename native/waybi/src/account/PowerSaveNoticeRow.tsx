import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import {
  readPowerSaveNotice,
  savePowerSaveNotice,
} from '../../modules/waybi-tracking';

/**
 * Your setting for the quiet notification when power saving pauses sharing (Dec 29, PowerSaveNotice.kt): on unless you
 * turn it off. Android only, and shown only where the phone has it. Kept on this phone for now: the account's
 * settings (`waybi/settings/{uid}`, beside "When my location stops updating") need a database rule for it first.
 */
export function PowerSaveNoticeRow() {
  const [on, setOn] = useState<boolean | null>(() => readPowerSaveNotice());
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  if (on === null) return null;
  const change = (next: boolean) => {
    setOn(next);
    savePowerSaveNotice(next);
  };
  return (
    <View className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
      <View className='flex-1'>
        <Text className='font-sans-bold text-foreground text-base'>
          When power saving pauses sharing
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          Get a quiet notification so you can start sharing again.
        </Text>
      </View>
      <Switch
        testID='power-save-notice-switch'
        accessibilityLabel='Notify me when power saving pauses sharing'
        value={on}
        onValueChange={change}
        trackColor={{ true: plum }}
        // Android's own knob is teal; ours matches the app's surfaces.
        thumbColor={knob}
      />
    </View>
  );
}
