import { Screen } from '@moondreams/native-ui';
import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import * as dayRule from '@/history/dayHistory';
import { DayMapCard } from '@/history/DayMap';
import { tripLines } from '@/history/dayMap';
import type { DayEntry } from '@/history/dayHistory';
import {
  addDays,
  type DayRow,
  dayRows,
  dayStartIn,
  phoneClockStyle,
  pickerDays,
  settleEntries,
  tripId,
} from '@/history/dayRows';
import { TimingProbe, useScreenTiming } from '@/debug/screenTiming';
import { useStopStreets } from '@/history/stopStreets';
import { DayPicker, Note, Timeline } from '@/history/DayParts';
import { WhoSeesYourDay } from '@/history/WhoSeesYourDay';
import { AsksToYou } from '@/history/PeopleDays';
import {
  useHasAnyDay,
  useHistoryZone,
  useNamedPlaces,
  useNow,
  useStoredDay,
} from '@/history/days';

// History (#1607, plan.md drawing 6): the signed-in person's own day as stops and the trips between them, with each
// trip's route on a map on top, for today and up to 30 days back. A stop that isn't a place can be saved as one. The
// line at the top always says who sees it; each person they share it with gets their own copy, cut to what they could
// see at the time (docs/waybi/day-history.md). Times are in the day's own zone, in the phone's clock style; time Waybi
// kept nothing shows as not known, never as being somewhere.
export default function History() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const showError = useShowError();
  const now = useNow();
  const clock = useMemo(() => phoneClockStyle(), []);

  const zone = useHistoryZone(uid);
  const hasAny = useHasAnyDay(uid);
  const days = useMemo(
    () => (zone.value ? pickerDays(now, zone.value) : []),
    [now, zone.value],
  );
  const today = days[days.length - 1]?.key ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  // A day that has fallen out of the 30 kept (the screen left open past midnight) goes back to today.
  const dayKey =
    picked !== null && days.some((d) => d.key === picked) ? picked : today;
  const day = useStoredDay(uid, dayKey);
  const { places, error: placesError } = useNamedPlaces(uid);

  const readError = zone.error ?? hasAny.error ?? day.error;
  useEffect(() => {
    if (readError) showError("Couldn't read your day. Try again.", readError);
  }, [readError, showError]);
  useEffect(() => {
    if (placesError)
      showError(
        "Couldn't read your places, so some stops show without a name.",
        placesError,
      );
  }, [placesError, showError]);

  const streetAt = useStopStreets(day.value ? day.value.entries : null, places);
  // How long the tab takes to show the day, in test builds (Nova, Dec 31). The day is watched by one listener that the
  // tab keeps while it's mounted, so going back to the tab starts nothing again (#2078's lesson on the Map tab).
  const timing = useScreenTiming('history', day.value !== undefined || hasAny.value === false);

  // The same entries the list shows, so the map's trips line up with its rows.
  const entries = useMemo(
    () =>
      day.value && dayKey ? settleEntries(day.value, dayStartIn(addDays(dayKey, 1), day.value.zone), now, dayRule) : [],
    [day.value, dayKey, now],
  );
  const routed = useMemo(() => new Set(tripLines(entries as DayEntry[]).map((line) => line.id)), [entries]);
  const openMap = (trip?: string) =>
    dayKey && router.push({ pathname: '/history-map', params: trip ? { day: dayKey, trip } : { day: dayKey } });
  const saveAsPlace = (spot: { lat: number; lon: number }, title: string) =>
    router.push({
      pathname: '/places/edit',
      params: {
        mode: 'new',
        lat: String(spot.lat),
        lng: String(spot.lon),
        ...(title.startsWith('Near ') ? { address: title.slice(5) } : {}),
      },
    });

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
            streetAt,
          })
        : ([] as DayRow[]),
    [day.value, dayKey, places, now, clock, streetAt],
  );

  return (
    <Screen inTabs className='pt-4 pb-6'>
      <TimingProbe timing={timing} />
      <View testID='history-screen' className='gap-4'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[36px]'
        >
          Your day
        </Text>
        <AsksToYou nowMs={now} />
        <WhoSeesYourDay />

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
                <Note
                  title='Nothing kept yet today'
                  line='Your stops and trips show here once Waybi has your spot.'
                />
              ) : (
                <Note
                  title='Nothing kept this day'
                  line="Waybi didn't have your spot on this day, so there's nothing to show."
                />
              )
            ) : (
              <>
                <DayMapCard entries={entries} label="Open your day's map" onOpen={() => openMap()} />
                <Timeline
                  rows={rows}
                  onTrip={(row) => (routed.has(tripId(row)) ? openMap(tripId(row)) : undefined)}
                  onSave={saveAsPlace}
                />
              </>
            )}
          </>
        ) : null}

        {rows.some((row) => row.kind === 'unknown') ? (
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            <Text className='font-sans-bold'>Not known</Text> is time Waybi
            wasn&apos;t keeping your spot, like when location or the phone was
            off.
          </Text>
        ) : null}

      </View>
    </Screen>
  );
}
