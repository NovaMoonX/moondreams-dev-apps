import { Screen } from '@moondreams/native-ui';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack, useAndroidBack } from '@/circles/parts';
import { useShowError } from '@/debug/DebugDetails';
import * as dayRule from '@/history/dayHistory';
import { DayMap } from '@/history/DayMap';
import { tripLines } from '@/history/dayMap';
import {
  addDays,
  clockTime,
  dayKeyIn,
  dayLabel,
  dayRows,
  dayStartIn,
  isDayKey,
  phoneClockStyle,
  settleEntries,
  timeRange,
} from '@/history/dayRows';
import { useNamedPlaces, useNow, useStoredDay } from '@/history/days';

// Your day on one map, full screen (History, Nova's Dec 23 ask): every trip's route in its own colour over your stops.
// Pick a trip on the map or in the list under it, and the map zooms to it with its start and end times; the others
// fade so routes on the same road stay clear. Only your own day: the copy others read has no routes.

const LIST_HEIGHT = 150;
const COLOR_CLASSES = ['bg-route-1', 'bg-route-2', 'bg-route-3', 'bg-route-4'];

export default function HistoryMap() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const showError = useShowError();
  const now = useNow();
  const clock = useMemo(() => phoneClockStyle(), []);
  const params = useLocalSearchParams<{ day?: string; trip?: string }>();
  const dayKey =
    typeof params.day === 'string' && isDayKey(params.day) ? params.day : null;
  const [picked, setPicked] = useState<string | null>(
    typeof params.trip === 'string' ? params.trip : null,
  );
  useAndroidBack(goBack);

  const day = useStoredDay(uid, dayKey);
  const { places } = useNamedPlaces(uid);
  useEffect(() => {
    if (day.error) showError("Couldn't read your day. Try again.", day.error);
  }, [day.error, showError]);

  const zone = day.value?.zone ?? 'UTC';
  // The same entries the History list shows, so a trip's place in the day matches its row.
  const entries = useMemo(
    () =>
      day.value && dayKey
        ? settleEntries(
            day.value,
            dayStartIn(addDays(dayKey, 1), day.value.zone),
            now,
            dayRule,
          )
        : [],
    [day.value, dayKey, now],
  );
  const rows = useMemo(
    () =>
      day.value && dayKey
        ? dayRows({
            day: day.value,
            dayKey,
            places,
            nowMs: now,
            clock,
            rule: dayRule,
          })
        : [],
    [day.value, dayKey, places, now, clock],
  );
  const lines = useMemo(() => tripLines(entries), [entries]);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  return (
    <Screen scroll={false} className='px-0'>
      <View testID='history-map' className='flex-1'>
        <DayMap
          entries={entries}
          interactive
          picked={picked}
          onPick={setPicked}
          timeOf={(ms) => clockTime(ms, zone, clock)}
          bottomCovered={LIST_HEIGHT}
        />
        <View className='absolute top-3 right-4 left-4 flex-row items-center gap-3'>
          <BackButton />
          <View className='bg-popover border-border rounded-full border px-4 py-2'>
            <Text
              accessibilityRole='header'
              className='font-sans-extrabold text-foreground text-base'
            >
              {dayKey
                ? `Your day · ${dayLabel(dayKey, dayKeyIn(now, zone))}`
                : 'Your day'}
            </Text>
          </View>
        </View>

        <View
          style={{ height: LIST_HEIGHT }}
          className='bg-background border-border absolute right-0 bottom-0 left-0 border-t pt-3'
        >
          {lines.length === 0 ? (
            <Text className='text-muted-foreground px-5 font-sans text-[15px] leading-[22px]'>
              {day.value === undefined
                ? 'Loading your day…'
                : 'No trips with a route on this day.'}
            </Text>
          ) : (
            <>
              <Text className='text-muted-foreground px-5 pb-2 font-sans text-sm'>
                Tap a trip, here or on the map, to see just that one.
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName='gap-2 px-5'
              >
                {lines.map((line) => {
                  const row = rows.find(
                    (r) => r.kind === 'trip' && r.key.endsWith(`-${line.id}`),
                  );
                  const isPicked = line.id === picked;
                  return (
                    <Pressable
                      key={line.id}
                      testID={`history-map-trip-${line.id}`}
                      accessibilityRole='button'
                      accessibilityState={{ selected: isPicked }}
                      onPress={() => setPicked(isPicked ? null : line.id)}
                      className={
                        isPicked
                          ? 'bg-accent border-primary min-h-14 justify-center rounded-2xl border-2 px-3.5 py-2'
                          : 'bg-muted border-muted min-h-14 justify-center rounded-2xl border-2 px-3.5 py-2'
                      }
                    >
                      <View className='flex-row items-center gap-2'>
                        <View
                          className={`${COLOR_CLASSES[line.color]} h-1.5 w-5 rounded-full`}
                        />
                        <Text className='font-sans-bold text-foreground text-sm'>
                          {line.ongoing
                            ? `Since ${clockTime(line.fromMs, zone, clock)}`
                            : timeRange(line.fromMs, line.toMs, zone, clock)}
                        </Text>
                      </View>
                      {row?.kind === 'trip' ? (
                        <Text
                          style={{ color: muted }}
                          className='font-sans text-[13px]'
                        >
                          {row.line}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Screen>
  );
}
