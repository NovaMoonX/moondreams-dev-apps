import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PersonAvatar, UNNAMED } from '@/components/PersonRow';

/**
 * Someone the person blocked: gray, with no picture and nothing about where they are. In a list a tap opens the sheet
 * to unblock them; **People you blocked** gives it an `action` instead.
 */
export function BlockedRow({
  uid,
  name,
  line = 'You blocked them',
  onPress,
  action,
}: {
  uid: string;
  name: string | null;
  line?: string;
  onPress?: () => void;
  action?: ReactNode;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const shownName = name ?? UNNAMED;
  return (
    <View className='min-h-16 flex-row items-center gap-3'>
      <Pressable
        testID={`blocked-row-${uid}`}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${shownName}, ${line}`}
        disabled={!onPress}
        onPress={onPress}
        className='min-h-16 min-w-0 flex-1 flex-row items-center gap-3.5 py-2 active:opacity-70'
      >
        {/* The gray avatar a break has, without their picture: nothing of them shows. */}
        <PersonAvatar uid={uid} name={name} freshness='break' photo={null} />
        <View className='min-w-0 flex-1'>
          <Text numberOfLines={1} className='font-sans-extrabold text-muted-foreground text-base'>
            {shownName}
          </Text>
          <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
        </View>
        {onPress ? <ChevronRight size={16} color={muted} strokeWidth={2.5} /> : null}
      </Pressable>
      {action}
    </View>
  );
}
