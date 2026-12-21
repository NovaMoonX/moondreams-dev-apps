import { Button } from '@moondreams/native-ui';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useShowError } from '@/debug/DebugDetails';
import { turnOnEncouraged, usePermissions } from '@/lib/permissions';

// The encouraged permissions: Waybi works without them, so each gets one warm line on what it adds and a way to turn
// it on, never a block or a repeated question. Shown only once someone has said no (or turned it off later).

const LINES = {
  notifications: 'Turn on notifications to hear when your people get home or leave.',
  motion: 'Let Waybi tell when you are sitting still, so it checks in less and your battery lasts.',
} as const;

export function PermissionNudges() {
  const state = usePermissions();
  const showError = useShowError();
  const [busy, setBusy] = useState<keyof typeof LINES | null>(null);
  const off = (Object.keys(LINES) as (keyof typeof LINES)[]).filter((name) => state?.[name] === 'off');
  if (off.length === 0) return null;

  const turnOn = async (name: keyof typeof LINES) => {
    setBusy(name);
    try {
      await turnOnEncouraged(name);
    } catch (error) {
      showError("Couldn't open your phone's settings. Open Waybi in your phone's settings instead.", error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View className='gap-2'>
      {off.map((name) => (
        <View key={name} className='bg-muted flex-row items-center gap-3 rounded-[18px] py-1 pr-1 pl-4'>
          <Text className='text-foreground flex-1 font-sans text-sm leading-5'>{LINES[name]}</Text>
          <Button size='sm' variant='link' loading={busy === name} onPress={() => turnOn(name)}>
            Turn on
          </Button>
        </View>
      ))}
    </View>
  );
}
