import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { ReportButton } from './ReportButton';

/**
 * The top of a tab: its title, **Report a problem** and any button of its own on one row, and the line under them.
 * Where the title and the buttons don't fit side by side, the buttons go under the title.
 */
export function TabTop({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  return (
    <View className='gap-0.5'>
      <View className='flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2'>
        <Text accessibilityRole='header' className='font-title text-foreground text-3xl'>
          {title}
        </Text>
        <View className='flex-row items-center gap-2'>
          <ReportButton />
          {children}
        </View>
      </View>
      <Text className='text-muted-foreground font-sans text-base'>{line}</Text>
    </View>
  );
}
