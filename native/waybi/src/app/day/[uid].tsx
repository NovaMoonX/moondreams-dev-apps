import { Button, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton } from '@/circles/parts';
import { UNNAMED } from '@/components/PersonRow';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';
import { askStands, askToSeeDay, useMyAsk } from '@/history/dayChoices';
import * as dayRule from '@/history/dayHistory';
import { DayPicker, Note, Timeline } from '@/history/DayParts';
import { DayMapCard } from '@/history/DayMap';
import { TimingProbe, useScreenTiming } from '@/debug/screenTiming';
import {
  type DayRow,
  dayRows,
  phoneClockStyle,
  pickerDays,
} from '@/history/dayRows';
import { useStopStreets } from '@/history/stopStreets';
import { useHistoryZone, useNamedPlaces, useNow } from '@/history/days';
import {
  useDayReachesMe,
  usePeopleInMyCircles,
  useTheirDay,
} from '@/history/peopleDays';

// Someone else's day (plan.md, drawings 8 and 9): the person's own copy, cut by the server to what they could see at
// each moment. Live or On the map: stops, trips and routes, with the map on top. Arrive & leave: the circle's places and
// "Away from" the rest, with no map. A break reads "Took a break", Hidden reads "Hidden".
// When their day doesn't reach the person: "Kai isn't sharing their day" and Ask Kai, which becomes "Asked" for the
// 7 days before they can ask again, whatever the answer (a Not now is never told).

const firstName = (name: string | null) =>
  (name ?? UNNAMED).trim().split(/\s+/)[0] || UNNAMED;

export default function TheirDayScreen() {
  const { uid: owner } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const me = user?.uid ?? null;
  const people = usePeopleInMyCircles(me);
  const person = people?.find((p) => p.uid === owner) ?? null;
  const name = firstName(person?.name ?? null);
  const reaches = useDayReachesMe(me, owner ?? null);
  const now = useNow();
  const clock = useMemo(() => phoneClockStyle(), []);
  // Days are picked in the viewer's own zone; each day shows its times in the zone it was worked out in.
  const zone = useHistoryZone(me);
  const days = useMemo(
    () => (zone.value ? pickerDays(now, zone.value) : []),
    [now, zone.value],
  );
  const today = days[days.length - 1]?.key ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const dayKey =
    picked !== null && days.some((d) => d.key === picked) ? picked : today;
  const day = useTheirDay(me, reaches ? (owner ?? null) : null, dayKey, dayKey === today);
  const shown = day.value && day.value !== 'refused' ? day.value : null;
  // Arrive & leave only: no stop or trip, so nothing to draw; the line under the days says so.
  const placesOnly =
    shown !== null &&
    shown.entries.some((e) => e.kind === 'atPlace' || e.kind === 'away') &&
    !shown.entries.some((e) => e.kind === 'stop' || e.kind === 'trip');
  const circleName = shown?.entries.find((e) => e.kind === 'away')?.circle ?? null;
  const { places } = useNamedPlaces(me);

  const streetAt = useStopStreets(shown ? shown.entries : null, places);
  const timing = useScreenTiming('their-day', reaches === false || day.value !== undefined);

  const rows = useMemo(
    () =>
      day.value && day.value !== 'refused' && dayKey
        ? dayRows({
            day: { ...day.value, throughKey: day.value.throughKey ?? null },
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
    <Screen className='gap-5 pt-14'>
      <TimingProbe timing={timing} />
      <View testID='their-day-screen' className='gap-5'>
        <BackButton />
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[36px]'
        >
          {`${name}'s day`}
        </Text>

        {reaches === undefined || people === undefined ? null : reaches ? (
          <>
            <DayPicker days={days} picked={dayKey} onPick={setPicked} />
            {shown && dayKey ? (
              <DayMapCard
                entries={shown.entries}
                label={`Open ${name}'s day on a map`}
                onOpen={() => router.push({ pathname: '/history-map', params: { day: dayKey, owner: owner ?? '', name } })}
              />
            ) : null}
            {placesOnly && circleName ? (
              <Text className='text-muted-foreground font-sans text-[15px]'>{`Only ${circleName}'s places`}</Text>
            ) : null}
            {day.value === undefined ? null : day.value === 'refused' ? (
              <Note
                title='Not shared this day'
                line={`${name} didn't share this day with you.`}
              />
            ) : rows.length === 0 ? (
              <Note
                title='Nothing this day'
                line={`Waybi has no stops for ${name} on this day.`}
              />
            ) : (
              <Timeline rows={rows} />
            )}
            <Text className='text-muted-foreground font-sans text-sm leading-5'>
              {`${name} shares their day with you. You see only what you could see of ${name} at the time. Waybi keeps 30 days.`}
            </Text>
          </>
        ) : (
          <AskForDay owner={owner ?? ''} me={me} name={name} nowMs={now} />
        )}
      </View>
    </Screen>
  );
}

/** "Kai isn't sharing their day" with Ask Kai, or "Asked" for the 7 days after asking. */
function AskForDay({
  owner,
  me,
  name,
  nowMs,
}: {
  owner: string;
  me: string | null;
  name: string;
  nowMs: number;
}) {
  const ask = useMyAsk(me, owner);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  const showError = useShowError();
  const { addToast } = useToast();
  if (ask.value === undefined) return null;
  const asked = refused || askStands(ask.value, nowMs);

  const askNow = async () => {
    setAsking(true);
    try {
      await askToSeeDay(owner);
      addToast({
        title: `Asked ${name}`,
        description: `${name} is notified and can answer when they're ready.`,
      });
    } catch (error) {
      // Too soon, too many asks today, or Never for Looks: all read the same, so nobody can tell which.
      if (
        error instanceof CallableError &&
        error.code === 'functions/resource-exhausted'
      )
        setRefused(true);
      else showError("Couldn't ask. Try again.", error);
    } finally {
      setAsking(false);
    }
  };

  return asked ? (
    <Note
      title='Asked'
      line={`${name} can answer when they're ready. You can ask again in 7 days.`}
    />
  ) : (
    <View className='gap-4'>
      <Note
        title={`${name} isn't sharing their day`}
        line='You can ask. Only you would see it.'
      />
      <Button
        testID='ask-for-day'
        size='full'
        loading={asking}
        disabled={asking}
        onPress={askNow}
      >
        {`Ask ${name}`}
      </Button>
    </View>
  );
}
