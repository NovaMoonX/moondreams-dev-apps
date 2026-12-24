import { Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import * as dayRule from '@/history/dayHistory';
import { DayMap } from '@/history/DayMap';
import { tripLines } from '@/history/dayMap';
import {
  addDays,
  type DayRow,
  dayRows,
  dayStartIn,
  type PickerDay,
  phoneClockStyle,
  pickerDays,
  settleEntries,
} from '@/history/dayRows';
import { useHasAnyDay, useHistoryZone, useNamedPlaces, useNow, useStoredDay } from '@/history/days';

// History (#1607, canvas board "History"): the signed-in person's own day as stops and the trips between them, for
// today and up to 30 days back. Only the person reads their own days for now; who else may see a day waits on the
// owner's decision. Times are in the day's own zone, in the phone's clock style; time Waybi kept nothing shows as
// not known, never as being somewhere.
export default function History() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const showError = useShowError();
  const now = useNow();
  const clock = useMemo(() => phoneClockStyle(), []);

  const zone = useHistoryZone(uid);
  const hasAny = useHasAnyDay(uid);
  const days = useMemo(() => (zone.value ? pickerDays(now, zone.value) : []), [now, zone.value]);
  const today = days[days.length - 1]?.key ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  // A day that has fallen out of the 30 kept (the screen left open past midnight) goes back to today.
  const dayKey = picked !== null && days.some((d) => d.key === picked) ? picked : today;
  const day = useStoredDay(uid, dayKey);
  const { places, error: placesError } = useNamedPlaces(uid);

  const readError = zone.error ?? hasAny.error ?? day.error;
  useEffect(() => {
    if (readError) showError("Couldn't read your day. Try again.", readError);
  }, [readError, showError]);
  useEffect(() => {
    if (placesError) showError("Couldn't read your places, so some stops show without a name.", placesError);
  }, [placesError, showError]);

  const rows = useMemo(
    () =>
      day.value && dayKey
        ? dayRows({ day: day.value, dayKey, places, nowMs: now, clock, rule: dayRule })
        : ([] as DayRow[]),
    [day.value, dayKey, places, now, clock],
  );

  // The same entries the list shows, so the map's trips line up with its rows.
  const entries = useMemo(
    () =>
      day.value && dayKey ? settleEntries(day.value, dayStartIn(addDays(dayKey, 1), day.value.zone), now, dayRule) : [],
    [day.value, dayKey, now],
  );
  const routed = useMemo(() => new Set(tripLines(entries).map((line) => line.id)), [entries]);
  const openMap = (trip?: string) =>
    dayKey && router.push({ pathname: '/history-map', params: trip ? { day: dayKey, trip } : { day: dayKey } });

  return (
    <Screen inTabs className='pt-4 pb-6'>
      <View testID='history-screen' className='gap-4'>
        <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[36px]'>
          Your day
        </Text>

        {hasAny.value === false ? (
          <Note
            title='Nothing here yet'
            line='Once Waybi has kept your spot for a while, your stops and trips show here, day by day, for 30 days.'
          />
        ) : days.length > 0 ? (
          <>
            <DayPicker days={days} picked={dayKey} onPick={setPicked} />
            {day.value === undefined ? null : rows.length === 0 ? (
              dayKey === today ? (
                <Note title='Nothing kept yet today' line='Your stops and trips show here once Waybi has your spot.' />
              ) : (
                <Note
                  title='Nothing kept this day'
                  line="Waybi didn't have your spot on this day, so there's nothing to show."
                />
              )
            ) : (
              <>
                {routed.size > 0 ? (
                  // The card doesn't move; tapping it opens the day's map full screen.
                  <Pressable
                    testID='history-map-card'
                    accessibilityRole='button'
                    accessibilityLabel="Open your day's map"
                    onPress={() => openMap()}
                    className='overflow-hidden rounded-[20px]'
                  >
                    <View pointerEvents='none'>
                      <DayMap entries={entries} interactive={false} height={180} />
                    </View>
                    <View className='bg-popover/90 absolute left-3 top-3 rounded-full px-3 py-1'>
                      <Text className='font-sans-bold text-foreground text-sm'>Open map</Text>
                    </View>
                  </Pressable>
                ) : null}
                <Timeline rows={rows} onTrip={(id) => (routed.has(id) ? openMap(id) : undefined)} />
              </>
            )}
          </>
        ) : null}

        {rows.some((row) => row.kind === 'unknown') ? (
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            <Text className='font-sans-bold'>Not known</Text> is time Waybi wasn&apos;t keeping your spot, like when
            location or the phone was off.
          </Text>
        ) : null}
        {rows.some((row) => row.kind === 'stop' && !row.isNamed) ? (
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            Save a spot in <Text className='font-sans-bold'>Places</Text> to give it a name here.
          </Text>
        ) : null}
        <Text className='text-muted-foreground font-sans text-sm leading-5'>Only you can see your days.</Text>
      </View>
    </Screen>
  );
}

function Note({ title, line }: { title: string; line: string }) {
  return (
    <View className='bg-muted gap-1.5 rounded-[20px] p-5'>
      <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
      <Text className='text-muted-foreground font-sans text-[15px] leading-[22px]'>{line}</Text>
    </View>
  );
}

/** Today and the 30 days before it, as pills ending on Today (the board's Yesterday and Today), scrolled to the end. */
function DayPicker({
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
/** A trip row's place in the day, from its key (`trip-<fromMs>-<index>`), as the map names trips. */
const tripId = (row: DayRow) => row.key.split('-').pop() ?? '';

function Timeline({ rows, onTrip }: { rows: DayRow[]; onTrip: (id: string) => void }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <View className='relative'>
      <View className='bg-border absolute top-[30px] bottom-[30px] left-3 w-0.5' />
      {rows.map((row) =>
        row.kind === 'trip' ? (
          <Pressable
            key={row.key}
            accessible
            accessibilityLabel={row.line}
            onPress={() => onTrip(tripId(row))}
            className='min-h-11 flex-row items-center gap-3.5 pl-10'
          >
            {row.mode === 'drove' ? <CarIcon color={muted} /> : <WalkIcon color={muted} />}
            <Text className='font-sans-bold text-muted-foreground flex-1 text-sm'>{row.line}</Text>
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
                {row.kind === 'unknown' ? 'Not known' : row.title}
              </Text>
              <Text className='text-muted-foreground font-sans text-sm'>{row.time}</Text>
            </View>
            {row.kind === 'stop' && row.isHereNow ? (
              <Text className='font-sans-extrabold text-primary text-[13px]'>Here now</Text>
            ) : null}
          </View>
        ),
      )}
    </View>
  );
}

/** A stop or a stretch not known read as one line by a screen reader: "Elm Street Library, Since 10:30 AM. Here now". */
const rowLabel = (row: Exclude<DayRow, { kind: 'trip' }>) =>
  row.kind === 'unknown' ? `Not known, ${row.time}` : `${row.title}, ${row.time}${row.isHereNow ? '. Here now' : ''}`;

/**
 * A stop's ring on the line; where the person is now, a filled dot in a lavender ring (plum rather than the board's
 * green, which is kept for the Live sharing level); time not known, a dashed gray ring.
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
            ? 'border-muted-foreground bg-background h-3.5 w-3.5 rounded-full border-2 border-dashed'
            : 'border-primary bg-background h-3.5 w-3.5 rounded-full border-[3px]'
        }
      />
    </View>
  );
}

const CarIcon = ({ color }: { color: string }) => (
  <Svg width={18} height={18} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinejoin='round'>
    <Path d='M5 16l1.5-5h11L19 16z' />
    <Circle cx={8} cy={17} r={1.5} />
    <Circle cx={16} cy={17} r={1.5} />
  </Svg>
);

const WalkIcon = ({ color }: { color: string }) => (
  <Svg width={18} height={18} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={13} cy={4} r={2} />
    <Path d='M11 21l2-6-3-3 2-4 3 3h3M9 12l-2 4' />
  </Svg>
);

const styles = StyleSheet.create({ pills: { gap: 6 } });
