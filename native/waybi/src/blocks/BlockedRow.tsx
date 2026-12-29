import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PersonPicture } from '@/components/PersonPicture';
import { UNNAMED } from '@/components/PersonRow';

/**
 * Someone the person blocked: their name in gray, their initial in place of a photo, and nothing about where they are. In a list a tap opens the sheet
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
        {/* Their usual initial and color, never their photo, which this list can't read once you share no circle. */}
        <PersonPicture uid={uid} name={name} photo={null} />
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
