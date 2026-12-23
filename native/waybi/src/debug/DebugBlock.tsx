import { Bug } from 'lucide-react-native';
import { Disclosure } from '@moondreams/native-ui';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useCanSeeDebugDetails } from './debugAccess';
import { DebugIcon } from './DebugIcon';

type Props = {
  /** Heading inside the opened block, saying what the rows are. */
  title: string;
  /** Rows drawn, and anything they read worked out, only once a debug viewer opens the block. */
  children: ReactNode;
};

/**
 * The one way a screen shows debug viewers more: nothing for anyone else, and for debug viewers a closed
 * **Details** row that opens the block in place. It never starts open.
 */
export function DebugBlock({ title, children }: Props) {
  const canSee = useCanSeeDebugDetails();
  if (!canSee) return null;
  return (
    <Disclosure label='Details' icon={<DebugIcon icon={Bug} />} hint={`Shows ${title.toLowerCase()}, for debugging`}>
      <View className='border-border gap-1 rounded-[18px] border p-4'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs'>{title}</Text>
        {children}
      </View>
    </Disclosure>
  );
}

/** One label and value row inside a DebugBlock. */
export function DebugRow({ label, value }: { label: string; value: string }) {
  return (
    <View className='flex-row justify-between gap-4'>
      <Text className='text-muted-foreground font-sans text-xs'>{label}</Text>
      <Text selectable className='font-sans-semibold text-foreground flex-shrink text-right text-xs'>
        {value}
      </Text>
    </View>
  );
}

/**
 * A whole screen for debug users only, like the tracking test: anyone else sees `fallback`. Not for details on a
 * screen people use, which go in a closed `DebugBlock`.
 */
export function DebugOnly({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return useCanSeeDebugDetails() ? children : fallback;
}
