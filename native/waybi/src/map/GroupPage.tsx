import { type ReactNode, useEffect } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';

import { BackButton } from '@/circles/parts';

/**
 * The people at one spot, in the map's sheet once their group is tapped (Nova, Dec 31: a tap on people at a place should
 * show "the name of the place and its details"): the place with its address, or who they are and where, then each
 * person. A tap on the place itself, on the map, opens its page.
 */
export function GroupPage({
  title,
  where,
  onBack,
  children,
}: {
  title: string;
  where: string | null;
  onBack: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(where ? `${title}, ${where}` : title);
  }, [title, where]);
  return (
    <View testID='group-page' className='gap-3 pt-2'>
      <View className='gap-1'>
        <View className='flex-row items-center gap-3'>
          <BackButton onPress={onBack} />
          <Text testID='group-page-title' accessibilityRole='header' className='font-title text-foreground shrink text-2xl'>
            {title}
          </Text>
        </View>
        {where ? (
          <Text testID='group-page-where' className='font-sans text-muted-foreground text-[15px]'>
            {where}
          </Text>
        ) : null}
      </View>
      <View className='gap-1'>{children}</View>
    </View>
  );
}
