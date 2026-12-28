import { READABLE_WIDTH } from '@moondreams/native-ui';
import type { ReactNode } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { AccountButton } from '@/account/AccountButton';

import { ReportButton } from './ReportButton';
import { topOutset } from './wide';

/**
 * The top of a tab: its title, the round **Report a problem** button, any button of its own and, always in the corner,
 * your picture. They stay on one row at every size. `line` is only for what the screen under it doesn't already say.
 */
export function TabTop({
  title,
  line,
  inColumn = false,
  children,
}: {
  title: string;
  line?: string;
  /** On a `Screen` that isn't `wide`: on an unfolded phone the top still reaches the corners, as on every other tab. */
  inColumn?: boolean;
  children?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  return (
    <View className='gap-1' style={{ marginHorizontal: inColumn ? -topOutset(width, READABLE_WIDTH) : 0 }}>
      <View className='flex-row items-center justify-between gap-3'>
        <View className='shrink'>
          <Text
            accessibilityRole='header'
            numberOfLines={1}
            adjustsFontSizeToFit
            className='font-title text-foreground text-3xl'
          >
            {title}
          </Text>
        </View>
        <View className='shrink-0 flex-row items-start gap-2 pt-1'>
          <ReportButton />
          {children}
          <AccountButton />
        </View>
      </View>
      {line ? <Text className='text-muted-foreground font-sans text-base'>{line}</Text> : null}
    </View>
  );
}
