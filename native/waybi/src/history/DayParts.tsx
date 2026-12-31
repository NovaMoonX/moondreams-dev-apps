import { type ComponentRef, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import type { DayRow, PickerDay } from './dayRows';

// The pieces a day is drawn with, the person's own on **Your day** and someone else's on their day screen
// (canvas board "History").

export function Note({ title, line }: { title: string; line: string }) {
  return (
    <View className='bg-muted gap-1.5 rounded-[20px] p-5'>
      <Text className='font-sans-extrabold text-foreground text-base'>
        {title}
      </Text>
      <Text className='text-muted-foreground font-sans text-[15px] leading-[22px]'>
        {line}
      </Text>
    </View>
  );
}

/** Today and the 30 days before it, as pills ending on Today (the board's Yesterday and Today), scrolled to the end. */
export function DayPicker({
  days,
  picked,
  onPick,
}: {
  days: PickerDay[];
  picked: string | null;
  onPick: (key: string) => void;
}) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const atEnd = useRef(false);
  return (
    <ScrollView
      ref={scroller}
      testID='history-day-picker'
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pills}
      // Opens on Today and Yesterday at the right, once; the person's own scrolling is left alone after that.
      onContentSizeChange={() => {
        if (atEnd.current) return;
        atEnd.current = true;
        scroller.current?.scrollToEnd({ animated: false });
      }}
    >
      {days.map(({ key, label }) => {
        const isPicked = key === picked;
        return (
          // The pill is drawn 36dp tall inside a 48dp touch area, so it is easy to hit without looking bigger.
          <Pressable
            key={key}
            testID={`history-day-${key}`}
            accessibilityRole='button'
            accessibilityState={{ selected: isPicked }}
            onPress={() => onPick(key)}
            className='h-12 justify-center'
          >
            <View
              className={
                isPicked
                  ? 'bg-primary h-9 items-center justify-center rounded-full px-3.5'
                  : 'border-border h-9 items-center justify-center rounded-full border-[1.5px] px-3.5'
              }
            >
              <Text
                className={
                  isPicked
                    ? 'font-sans-extrabold text-primary-foreground text-sm'
                    : 'font-sans-bold text-foreground text-sm'
                }
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The day's rows on one line down the left, as the board draws them: stops on the line, trips between. */
export function Timeline({
  rows,
  onTrip,
  onSave,
}: {
  rows: DayRow[];
  /** A tap on a trip with a route: its place in the day (tripId), to open the map on it. */
  onTrip?: (row: DayRow) => void;
  /** Your own day only: a stop that isn't a saved place offers "Save as a place". */
  onSave?: (spot: { lat: number; lon: number }, title: string) => void;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <View className='relative'>
      <View className='bg-border absolute top-[30px] bottom-[30px] left-3 w-0.5' />
      {rows.map((row) =>
        row.kind === 'trip' ? (
          <Pressable
            key={row.key}
            accessible
            accessibilityRole={onTrip ? 'button' : undefined}
            accessibilityLabel={row.line}
            disabled={!onTrip}
            onPress={() => onTrip?.(row)}
            className='min-h-11 flex-row items-center gap-3.5 pl-10'
          >
            {row.mode === 'drove' ? (
              <CarIcon color={muted} />
            ) : (
              <WalkIcon color={muted} />
            )}
            <Text className='font-sans-bold text-muted-foreground flex-1 text-sm'>
              {row.line}
            </Text>
          </Pressable>
        ) : (
          <View
            key={row.key}
            accessible
            accessibilityLabel={rowLabel(row)}
            className='min-h-[60px] flex-row items-center gap-3.5'
          >
            <Dot row={row} />
            <View className='flex-1'>
              <Text
                className={
                  row.kind === 'unknown'
                    ? 'font-sans-extrabold text-muted-foreground text-base'
                    : 'font-sans-extrabold text-foreground text-base'
                }
              >
                {row.title}
              </Text>
              <Text className='text-muted-foreground font-sans text-sm'>
                {row.time}
              </Text>
            </View>
            {row.kind === 'stop' && !row.isHereNow && row.spot && onSave ? (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={`Save ${row.title} as a place`}
                hitSlop={8}
                onPress={() => row.spot && onSave(row.spot, row.title)}
              >
                <Text className='font-sans-extrabold text-primary text-[13px]'>Save as a place</Text>
              </Pressable>
            ) : null}
            {row.kind === 'stop' && row.isHereNow ? (
              <Text className='font-sans-extrabold text-primary text-[13px]'>
                Here now
              </Text>
            ) : null}
          </View>
        ),
      )}
    </View>
  );
}

/** A stop or a stretch not known read as one line by a screen reader: "Elm Street Library, Since 10:30 AM. Here now". */
const rowLabel = (row: Exclude<DayRow, { kind: 'trip' }>) =>
  row.kind === 'unknown'
    ? `${row.title}, ${row.time}`
    : `${row.title}, ${row.time}${row.isHereNow ? '. Here now' : ''}`;

/**
 * A stop's ring on the line; where the person is now, a filled dot in a lavender ring (plum rather than the board's
 * green, which is kept for the Live sharing level); time not known, a break, Hidden or away, a faint gray ring (no
 * dashes: the owner, Dec 31).
 */
function Dot({ row }: { row: Exclude<DayRow, { kind: 'trip' }> }) {
  if (row.kind === 'stop' && row.isHereNow)
    return (
      <View className='bg-secondary h-[26px] w-[26px] items-center justify-center rounded-full'>
        <View className='bg-primary h-[18px] w-[18px] rounded-full' />
      </View>
    );
  return (
    <View className='w-[26px] items-center'>
      <View
        className={
          row.kind === 'unknown'
            ? 'border-muted-foreground bg-background h-3.5 w-3.5 rounded-full border-2 opacity-60'
            : 'border-primary bg-background h-3.5 w-3.5 rounded-full border-[3px]'
        }
      />
    </View>
  );
}

const CarIcon = ({ color }: { color: string }) => (
  <Svg
    width={18}
    height={18}
    viewBox='0 0 24 24'
    fill='none'
    stroke={color}
    strokeWidth={2}
    strokeLinejoin='round'
  >
    <Path d='M5 16l1.5-5h11L19 16z' />
    <Circle cx={8} cy={17} r={1.5} />
    <Circle cx={16} cy={17} r={1.5} />
  </Svg>
);

const WalkIcon = ({ color }: { color: string }) => (
  <Svg
    width={18}
    height={18}
    viewBox='0 0 24 24'
    fill='none'
    stroke={color}
    strokeWidth={2}
    strokeLinecap='round'
  >
    <Circle cx={13} cy={4} r={2} />
    <Path d='M11 21l2-6-3-3 2-4 3 3h3M9 12l-2 4' />
  </Svg>
);

const styles = StyleSheet.create({ pills: { gap: 6 } });
