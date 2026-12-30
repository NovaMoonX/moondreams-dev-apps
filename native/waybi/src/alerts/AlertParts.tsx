import { cn } from '@moondreams/native-ui';
import { Bell, BellOff, Eye, Info } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { CirclePicture } from '@/circles/CirclePicture';
import { Copy } from '@/circles/parts';
import { PersonAvatar } from '@/components/PersonRow';
import { useCirclePhotos } from '@/data/photos';

// The pieces the alerts screens share, drawn as the canvas boards AlertsFor and AlertsAboutYou draw them.

const useColor = (name: string) => String(useCSSVariable(`--color-${name}`) ?? '');

/**
 * An Arrives or Leaves button under its column title (Nova, Dec 28: icons give the place names room). 48 across. On: filled
 * with a bell (no check: "the purple state already shows that it's selected"). Off: an outline and a bell with a slash, so
 * the two differ by more than color. `isQuiet`, on where nothing can reach you now: the choice is kept, in a lighter
 * color, so it doesn't look as if alerts are coming.
 */
export function AlertBell({
  isOn,
  isQuiet = false,
  onPress,
  accessibilityLabel,
  testID,
}: {
  isOn: boolean;
  isQuiet?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const onPrimary = useColor('primary-foreground');
  const onSecondary = useColor('secondary-foreground');
  const muted = useColor('muted-foreground');
  return (
    <Pressable
      accessibilityRole='switch'
      accessibilityState={{ checked: isOn }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full active:opacity-80',
        isOn ? (isQuiet ? 'bg-secondary' : 'bg-primary') : 'bg-background border-border border-[1.5px]',
      )}
    >
      {isOn ? (
        <Bell size={20} color={isQuiet ? onSecondary : onPrimary} strokeWidth={2.2} />
      ) : (
        <BellOff size={20} color={muted} strokeWidth={2} />
      )}
    </Pressable>
  );
}

/** The width of one Arrives or Leaves column, its title over its buttons. */
export const ALERT_COLUMN = 'w-[64px] items-center';

/** An on and off switch, 48 by 30, as the boards draw it. */
export function Toggle({
  isOn,
  onPress,
  accessibilityLabel,
  testID,
}: {
  isOn: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole='switch'
      accessibilityState={{ checked: isOn }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      hitSlop={8}
      className={cn('h-[30px] w-12 justify-center rounded-full px-1', isOn ? 'bg-primary' : 'bg-border')}
    >
      <View
        className={cn(
          'size-[22px] rounded-full',
          isOn ? 'bg-primary-foreground self-end' : 'bg-muted-foreground self-start',
        )}
      />
    </Pressable>
  );
}

/** A muted note with an icon, its **bold** parts naming other parts of the app. */
export function Note({ icon, text, testID }: { icon: 'eye' | 'info'; text: string; testID?: string }) {
  const muted = useColor('muted-foreground');
  const Icon = icon === 'eye' ? Eye : Info;
  return (
    <View className='flex-row items-start gap-[10px]' testID={testID}>
      <View className='mt-px'>
        <Icon size={18} color={muted} strokeWidth={2} />
      </View>
      <Text className='text-muted-foreground flex-1 font-sans text-sm leading-5'>
        <Copy text={text} />
      </Text>
    </View>
  );
}

/** A rounded card holding rows, with a line between them. */
export function Card({ children }: { children: ReactNode }) {
  return <View className='bg-muted rounded-[20px] px-4'>{children}</View>;
}

/** Space between rows in a card: no line, since spacing alone sets them apart (owner, Dec 25: no dividers). */
export function RowLine() {
  return <View className='h-1' />;
}

/**
 * A person at the top of an alerts screen or in its list: the one picture Waybi draws of them everywhere (their photo,
 * or their initial on their own color; owner, Dec 25: "the indicator for a user should always be the same regardless
 * of where they are in the app"), read from a circle you share with them.
 */
export function AlertPerson({ uid, name, cid }: { uid: string; name: string | null; cid: string | null }) {
  const photos = useCirclePhotos(cid);
  return <PersonAvatar uid={uid} name={name} freshness='recent' photo={photos[uid] ?? null} />;
}

/**
 * A circle's name over its places, with the circle's own picture (CirclePicture), on Alerts about you and on Alerts
 * about someone you share more than one circle with. `cid` null: the name alone.
 */
export function CircleHeading({ cid, name }: { cid: string | null; name: string }) {
  return (
    <View className='mt-2 flex-row items-center gap-2'>
      {cid ? <CirclePicture cid={cid} name={name} size={24} /> : null}
      <Text accessibilityRole='header' className='font-sans-extrabold text-muted-foreground min-w-0 flex-1 text-[13px]'>
        {name.toUpperCase()}
      </Text>
    </View>
  );
}
