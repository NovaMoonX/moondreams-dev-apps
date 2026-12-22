import { type ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { cn } from './cn';

export type DisclosureProps = {
  /** The trigger's words; the screen reader adds whether it is open. */
  label: string;
  /** Drawn before the label so the trigger reads as something to tap (owner: "it should carry an icon as well"). */
  icon: ReactNode;
  /** What the trigger opens, drawn in place under it and only while open. */
  children: ReactNode;
  /** Read after the label, saying what opening it shows. */
  hint?: string;
  className?: string;
};

/** A quiet row that opens what it holds in place. Always starts closed and forgets on leaving the screen. */
export function Disclosure({ label, icon, children, hint, className }: DisclosureProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View className={cn('gap-1', className)}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen((open) => !open)}
        className='min-h-12 flex-row items-center gap-2 self-start pr-3 active:opacity-60'
      >
        {icon}
        <Text className='font-sans-semibold text-muted-foreground text-sm'>{label}</Text>
        <View
          className='border-muted-foreground size-[7px] border-r-[1.5px] border-b-[1.5px]'
          style={{ transform: [{ rotate: isOpen ? '45deg' : '-45deg' }] }}
        />
      </Pressable>
      {isOpen ? children : null}
    </View>
  );
}
