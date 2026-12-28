import { cn } from '@moondreams/native-ui';
import { Check, Eye, Info } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { Copy } from '@/circles/parts';
import { PersonAvatar } from '@/components/PersonRow';
import { useCirclePhotos } from '@/data/photos';

// The pieces the alerts screens share, drawn as the canvas boards AlertsFor and AlertsAboutYou draw them.

const useColor = (name: string) => String(useCSSVariable(`--color-${name}`) ?? '');

/** An Arrives or Leaves chip: filled with a tick when on, an outline when off. */
export function AlertChip({
  label,
  isOn,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  isOn: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const onPrimary = useColor('primary-foreground');
  return (
    <Pressable
      accessibilityRole='switch'
      accessibilityState={{ checked: isOn }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      className={cn(
        'h-9 flex-row items-center gap-[5px] rounded-full px-3',
        isOn ? 'bg-primary' : 'border-border border-[1.5px]',
      )}
    >
      {isOn ? <Check size={14} color={onPrimary} strokeWidth={3} /> : null}
      <Text
        className={cn(
          'text-[13px]',
          isOn ? 'font-sans-extrabold text-primary-foreground' : 'font-sans-bold text-muted-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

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
