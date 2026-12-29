import { Screen } from '@moondreams/native-ui';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import * as dayRule from '@/history/dayHistory';
import {
  type DayRow,
  dayRows,
  phoneClockStyle,
  pickerDays,
} from '@/history/dayRows';
import { useStopStreets } from '@/history/stopStreets';
import { DayPicker, Note, Timeline } from '@/history/DayParts';
import { WhoSeesYourDay } from '@/history/WhoSeesYourDay';
import { AsksToYou, TheirDays } from '@/history/PeopleDays';
import {
  useHasAnyDay,
  useHistoryZone,
  useNamedPlaces,
  useNow,
  useStoredDay,
} from '@/history/days';

// History (#1607, canvas board "History"): the signed-in person's own day as stops and the trips between them, for
// today and up to 30 days back. The line at the top always says who sees it (owner, Dec 25, drawing 2); others see a
// copy with breaks as time not known, and only from the day the person said yes. Times are in the day's own zone, in the phone's clock style; time Waybi kept nothing shows as
// not known, never as being somewhere.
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
              <Timeline rows={rows} />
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
        {rows.some((row) => row.kind === 'stop' && !row.isNamed) ? (
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            Save a spot in <Text className='font-sans-bold'>Places</Text> to
            give it a name here.
          </Text>
        ) : null}
        <TheirDays />
      </View>
    </Screen>
  );
}
