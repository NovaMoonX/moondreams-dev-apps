import type { ReactNode } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { ReportButton } from './ReportButton';

/** Narrower than this, counted at normal text size, the words don't fit beside a title and a tab's own button. */
const WORDS_NEED_WIDTH = 340;

/**
 * The top of a tab: its title, **Report a problem** and any button of its own on one row, and the line under them. On a
 * narrow phone with large text **Report a problem** goes round beside the tab's own button, as on the map, so the row
 * stays one line.
 */
export function TabTop({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  const { width, fontScale } = useWindowDimensions();
  const isTight = children !== undefined && width / fontScale < WORDS_NEED_WIDTH;
  return (
    <View className='gap-0.5'>
      <View className='flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2'>
        <Text accessibilityRole='header' className='font-title text-foreground text-3xl'>
          {title}
        </Text>
        <View className='flex-row items-center gap-2'>
          <ReportButton isRound={isTight} />
          {children}
        </View>
      </View>
      <Text className='text-muted-foreground font-sans text-base'>{line}</Text>
    </View>
  );
}
