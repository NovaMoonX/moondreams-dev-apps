import { cn } from '@moondreams/native-ui';
import {
  Briefcase,
  ChevronRight,
  Church,
  Coffee,
  BedDouble,
  Dumbbell,
  Fuel,
  Library,
  Plane,
  GraduationCap,
  House,
  MapPin,
  Stethoscope,
  Store,
  Trees,
  Utensils,
} from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useCSSVariable } from 'uniwind';

import { Copy } from '@/circles/parts';

import type { PlaceKind } from './placeModel';

// The pieces the place screens share, drawn as the canvas boards "Places and alerts" and "Your places" draw them.

const useColor = (name: string) =>
  String(useCSSVariable(`--color-${name}`) ?? '');

const ICONS = {
  home: House,
  work: Briefcase,
  school: GraduationCap,
  gym: Dumbbell,
  store: Store,
  food: Utensils,
  cafe: Coffee,
  park: Trees,
  health: Stethoscope,
  worship: Church,
  library: Library,
  airport: Plane,
  hotel: BedDouble,
  fuel: Fuel,
  pin: MapPin,
} as const;

/** A place's picture in a tinted rounded square. */
export function PlaceIcon({
  kind,
  size = 36,
}: {
  kind: PlaceKind;
  size?: number;
}) {
  const onTint = useColor('secondary-foreground');
  const Icon = ICONS[kind];
  return (
    <View
      className='bg-secondary items-center justify-center'
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
    >
      <Icon size={size * 0.52} color={onTint} strokeWidth={2} />
    </View>
  );
}

/** The small place icon tucked under a person's pin on the map while they're there (owner's pick D, Dec 25). */
export function PlaceTab({ kind }: { kind: PlaceKind }) {
  return (
    <View testID='map-place-tab' collapsable={false} className='border-popover -mt-2 rounded-[8px] border-2'>
      <PlaceIcon kind={kind} size={20} />
    </View>
  );
}

/** One place in a list: its picture, its name, a line under it, and a chevron to open it. */
export function PlaceRow({
  kind,
  name,
  line,
  onPress,
  isLast = false,
  testID,
}: {
  kind: PlaceKind;
  name: string;
  line: string;
  onPress: () => void;
  isLast?: boolean;
  testID?: string;
}) {
  const muted = useColor('muted-foreground');
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityLabel={`${name}. ${line.replace(/\*\*/g, '')}`}
      onPress={onPress}
      className={cn(
        'border-border min-h-[58px] flex-row items-center gap-3 py-2.5',
        !isLast && 'border-b',
      )}
    >
      <PlaceIcon kind={kind} />
      <View className='min-w-0 flex-1'>
        <Text
          numberOfLines={1}
          className='font-sans-extrabold text-foreground text-base'
        >
          {name}
        </Text>
        <Text
          numberOfLines={2}
          className='text-muted-foreground font-sans text-[13px]'
        >
          <Copy text={line} />
        </Text>
      </View>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}

/** A rounded group of rows on the soft surface. */
export function Group({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('bg-muted rounded-[18px] px-3', className)}>
      {children}
    </View>
  );
}

/** A row with a title, a line under it and a switch, inside a `Group`. */
export function SwitchRow({
  title,
  line,
  value,
  onChange,
  disabled = false,
  isLast = false,
  testID,
}: {
  title: string;
  line: string;
  value: boolean;
  /** May return the write; the switch shows the new value and holds still until it settles. */
  onChange: (value: boolean) => Promise<unknown> | void;
  disabled?: boolean;
  isLast?: boolean;
  testID?: string;
}) {
  const [pending, setPending] = useState<boolean | null>(null);
  const change = (next: boolean) => {
    const write = onChange(next);
    if (!write) return;
    setPending(next);
    write.finally(() => setPending(null));
  };
  const [primary, off, thumb] = [
    useColor('primary'),
    useColor('border'),
    useColor('background'),
  ];
  return (
    <View
      className={cn('flex-row items-center gap-3 py-3', !isLast && 'border-b')}
      // The colour is set here, not as a class: the class gave a black line on Android (place page, Dec 25).
      style={isLast ? undefined : { borderBottomColor: off }}
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          <Copy text={title} />
        </Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>
          <Copy text={line} />
        </Text>
      </View>
      <Switch
        testID={testID}
        accessibilityLabel={title.replace(/\*\*/g, '')}
        value={pending ?? value}
        onValueChange={change}
        disabled={disabled || pending !== null}
        trackColor={{ false: off, true: primary }}
        thumbColor={thumb}
        ios_backgroundColor={off}
      />
    </View>
  );
}

/** "**Family**", "**Family** and **Us two**", "**Family**, **Us two** +1": a place's circles, as rows show them. */
export function circlesLine(names: string[]): string {
  const bold = names.map((name) => `**${name}**`);
  if (bold.length <= 2) return bold.join(' and ');
  return `${bold.slice(0, 2).join(', ')} +${bold.length - 2}`;
}

/**
 * A search field with **Cancel** beside it while it has focus (owner, Dec 24: results under the search are fine "as
 * long as users can easily leave the view and go back"). Searching brings the field to the top, so the title and Back
 * can scroll off; Cancel stays with the field, empties it and closes the keyboard, and the screen comes back.
 */
export function SearchRow({
  field,
  isTyping,
  onCancel,
}: {
  field: ReactNode;
  isTyping: boolean;
  onCancel: () => void;
}) {
  return (
    <View className='flex-row items-center gap-3'>
      <View className='min-w-0 flex-1'>{field}</View>
      {isTyping ? (
        <Pressable
          testID='search-cancel'
          accessibilityRole='button'
          accessibilityLabel='Cancel search'
          hitSlop={8}
          onPress={() => {
            onCancel();
            void KeyboardController.dismiss();
          }}
          className='min-h-11 justify-center'
        >
          <Text className='font-sans-semibold text-primary text-base'>
            Cancel
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
