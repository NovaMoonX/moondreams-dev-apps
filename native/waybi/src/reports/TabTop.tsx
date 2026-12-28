import { type ReactNode, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { AccountButton } from '@/account/AccountButton';

import { fitsReportWords } from './buttonFit';
import { ReportButton } from './ReportButton';

/**
 * The top of a tab: its title, **Report a problem**, any button of its own and, always in the corner, your picture, with
 * the line under them. They stay on one row at every size: the report button drops its words where they don't fit.
 */
export function TabTop({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const [row, setRow] = useState(0);
  const [taken, setTaken] = useState(0);
  const isMeasured = row > 0 && taken > 0;
  return (
    <View className='gap-1'>
      <View
        className='flex-row items-center justify-between gap-3'
        onLayout={(event) => setRow(event.nativeEvent.layout.width)}
      >
        <View className='shrink' onLayout={(event) => setTaken(event.nativeEvent.layout.width)}>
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
          {/* First in the row, so nothing beside it moves when its words come in. */}
          {isMeasured ? (
            <ReportButton isRound={!fitsReportWords({ row, taken, fontScale, beside: children ? 2 : 1 })} />
          ) : null}
          {children}
          <AccountButton />
        </View>
      </View>
      <Text className='text-muted-foreground font-sans text-base'>{line}</Text>
    </View>
  );
}
