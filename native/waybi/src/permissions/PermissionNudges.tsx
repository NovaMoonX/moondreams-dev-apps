import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button } from '@moondreams/native-ui';
import { X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import { type PermissionState, turnOnEncouraged, usePermissions } from '@/lib/permissions';

// The encouraged permissions: Waybi works without them, so each gets one warm line on what it adds and a way to turn
// it on, never a block or a repeated question. Shown only once someone has said no (or turned it off later), and
// put away for a week, for this account on this phone, when they close it.

// Most important first, since the map shows only the first (`max`): Physical activity changes what your circles see.
const LINES = {
  motion:
    'Turn on Physical activity so Waybi can tell when you start a trip or sit still. Your circles see trips sooner, and your battery lasts longer.',
  notifications: 'Turn on notifications to hear when your people get home or leave.',
} as const;
type Name = keyof typeof LINES;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const dismissedKey = (uid: string, name: Name) => `waybi:nudge-dismissed:${uid}:${name}`;

/** The lines closed in the last week, by this account on this phone (null while reading). */
function useDismissed(uid: string | undefined, onError: (error: unknown) => void) {
  const [dismissed, setDismissed] = useState<Partial<Record<Name, true>> | null>(null);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    const names = Object.keys(LINES) as Name[];
    void Promise.all(names.map((name) => AsyncStorage.getItem(dismissedKey(uid, name))))
      .then((values) => {
        const now = Date.now();
        const closed = names.filter((_, index) => now - Number(values[index] ?? 0) < WEEK_MS);
        if (live) setDismissed(Object.fromEntries(closed.map((name) => [name, true])));
      })
      .catch((error: unknown) => {
        // An unreadable note only means the line shows again.
        if (live) setDismissed({});
        onError(error);
      });
    return () => {
      live = false;
    };
  }, [uid, onError]);
  return [dismissed, setDismissed] as const;
}

/** `preview` draws the lines for a made-up state (the dev components screen's pictures), with none put away. */
/**
 * `max` limits how many lines show at once, most important first: the map shows one, so the people stay in view at
 * larger text; the Sharing tab shows all.
 */
export function PermissionNudges({
  className,
  preview,
  max,
}: { className?: string; preview?: PermissionState; max?: number } = {}) {
  const read = usePermissions();
  const state = preview ?? read;
  const { user } = useAuth();
  const uid = user?.uid;
  const showError = useShowError();
  const [busy, setBusy] = useState<Name | null>(null);
  const onReadError = useCallback(
    (error: unknown) => showError("Couldn't check which tips you closed, so they show again.", error),
    [showError],
  );
  const [stored, setDismissed] = useDismissed(uid, onReadError);
  const dismissed = preview ? {} : stored;
  const close = useCallback(
    (name: Name) => {
      setDismissed((before) => ({ ...before, [name]: true }));
      if (!uid) return;
      AsyncStorage.setItem(dismissedKey(uid, name), String(Date.now())).catch((error: unknown) =>
        showError("Couldn't remember that you closed this. It may show again next time.", error),
      );
    },
    [uid, setDismissed, showError],
  );
  if (!dismissed) return null;
  const off = (Object.keys(LINES) as Name[])
    .filter((name) => state?.[name] === 'off' && !dismissed[name])
    .slice(0, max ?? Infinity);
  if (off.length === 0) return null;

  const turnOn = async (name: Name) => {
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
    <View className={className ? `gap-2 ${className}` : 'gap-2'}>
      {off.map((name) => (
        // The words take the full width, with Turn on under them, so they wrap less at larger text.
        <View key={name} className='bg-muted flex-row items-start gap-1 rounded-[18px] py-2 pr-1 pl-4'>
          <View className='flex-1 items-start pt-1'>
            <Text className='text-foreground font-sans text-sm leading-5'>{LINES[name]}</Text>
            <Button size='sm' variant='link' className='-ml-3' loading={busy === name} onPress={() => turnOn(name)}>
              Turn on
            </Button>
          </View>
          <CloseButton onPress={() => close(name)} />
        </View>
      ))}
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  const color = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel='Hide for a week'
      hitSlop={4}
      onPress={onPress}
      className='size-11 items-center justify-center rounded-full'
    >
      <X size={18} color={color} strokeWidth={2} />
    </Pressable>
  );
}
