import { Button, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Info } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { alsoElsewhereLine, breakUntilLine, stillSeesLine } from '@/circles/breakCopy';
import { BackButton, Copy, goBack, GroupHeading, LevelOptions, useAndroidBack } from '@/circles/parts';
import {
  changeLevel,
  startBreak,
  stopBreak,
  useHeardPlaces,
  useNowUntil,
  useOtherCircles,
} from '@/circles/useCircleSees';
import { type BreakChoice, onBreak } from '@/data/breakTimes';
import { LEVEL_CHOICES, OFFLINE_LINE, OfflineError, peopleLine, useCircle, useMyCircleIds } from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import { LIVE_CHOICE, liveBatteryNote } from '@/live/liveCopy';

// What a circle sees (canvas ScreenCircleLevel, #1599): what this circle sees of the person, a break from it, and
// the places it hears about. Every choice is written at once to the person's own member record, so there is nothing
// unsaved to lose by leaving. A break is per circle: the line under it says what the person's other circles still get.

// Wherever Nothing is explained it says what the person keeps: seeing their people without sharing their own location
// (owner, Dec 21). LEVEL_CHOICES (src/data/circles.ts) belongs to another PR, so this screen words its own.
const NOTHING_BODY =
  'You stay in the circle and still see your family or friends, like their dot on the map, without sharing your own location.';
const CHOICES = [
  { level: 'stream' as const, ...LIVE_CHOICE },
  ...LEVEL_CHOICES.map((choice) => (choice.level === 'nothing' ? { ...choice, body: NOTHING_BODY } : choice)),
];

const BREAKS: { choice: BreakChoice; label: string; testID: string }[] = [
  { choice: 'hour', label: '1 hour', testID: 'take-break-hour' },
  { choice: 'tillMorning', label: 'Till morning', testID: 'take-break-morning' },
  { choice: 'tillBack', label: "Till I'm back", testID: 'take-break-till-back' },
];

export default function CircleSeesScreen() {
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { meta, members, error } = useCircle(cid);
  const { cids } = useMyCircleIds(uid || null);
  const { others, error: othersError } = useOtherCircles(uid, cids, cid);
  const places = useHeardPlaces(uid, cid);
  const showError = useShowError();
  const { addToast } = useToast();
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const [busy, setBusy] = useState(false);
  const name = meta?.name ?? '';
  const mine = members?.find((member) => member.uid === uid) ?? null;
  // A break or a Go Live ending by itself redraws the screen, here and in the other circles' line.
  const [nowMs, refreshNow] = useNowUntil([mine, ...others.map((other) => other.me)]);
  const breakUntil = mine && onBreak(mine.breakUntil, nowMs) ? mine.breakUntil : null;
  useAndroidBack(goBack);

  // Removed from the circle, or it is gone: its reads are refused, and there is nothing left to show.
  useEffect(() => {
    if (!error) return;
    showError("You're no longer in this circle.", error);
    goBack();
  }, [error, showError]);

  const placesError = 'error' in places ? places.error : null;
  useEffect(() => {
    if (placesError) showError("Couldn't read your places. Try again.", placesError);
  }, [placesError, showError]);

  useEffect(() => {
    if (othersError) showError("Couldn't read your other circles. Try again.", othersError);
  }, [othersError, showError]);

  const write = async (run: () => Promise<void>, failed: string) => {
    setBusy(true);
    try {
      await run();
      refreshNow();
    } catch (failure) {
      showError(failure instanceof OfflineError ? OFFLINE_LINE : failed, failure);
    } finally {
      setBusy(false);
    }
  };

  const pick = (level: SharingLevel) => {
    if (level === mine?.level) return;
    void write(async () => {
      await changeLevel(uid, cid, level);
      if (level === 'stream')
        addToast({ title: liveBatteryNote(Platform.OS === 'ios' ? 'ios' : 'android'), type: 'info' });
    }, `Couldn't change what ${name} sees. Try again.`);
  };

  const takeBreakFor = (choice: BreakChoice) =>
    void write(() => startBreak(cid, uid, choice), `Couldn't start your break from ${name}. Try again.`);

  // The server grants a spot from any circle two people share, so only people in no other sharing circle with the
  // person see **Taking a break**; the line names the others.
  const hidden = mine?.level === 'nothing' && breakUntil === null;
  const breakLine = hidden
    ? `**${name}** already sees nothing of you, so a break wouldn't change anything for them.`
    : [
        `People only in **${name}** see **Taking a break** instead of where you are.`,
        alsoElsewhereLine(members ?? [], uid, others, nowMs),
        stillSeesLine(others, nowMs),
      ]
        .filter(Boolean)
        .join(' ');

  return (
    <Screen className='gap-[14px] pt-14'>
      <View testID='circle-sees-screen' className='gap-[14px]'>
        <BackButton />
        <View className='gap-1'>
          <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[35px]'>
            {name || ' '}
          </Text>
          <Text className='text-muted-foreground font-sans text-[15px]'>
            {members ? `${peopleLine(members, uid)} · each person chooses what this circle sees of them` : ' '}
          </Text>
        </View>

        {mine ? (
          <>
            <GroupHeading>{`What ${name} can see`}</GroupHeading>
            <LevelOptions value={mine.level} onChange={pick} circleName={name} choices={CHOICES} />

            {breakUntil !== null ? (
              <>
                <GroupHeading>{`On a break from ${name}`}</GroupHeading>
                <View testID='break-on' className='bg-secondary gap-3 rounded-[18px] px-4 py-[14px]'>
                  <Text className='font-sans-extrabold text-foreground text-base'>
                    {`You're on a break ${breakUntilLine(breakUntil, nowMs)}`}
                  </Text>
                  <Button
                    testID='break-end'
                    size='full'
                    loading={busy}
                    onPress={() => void write(() => stopBreak(cid, uid), `Couldn't end your break. Try again.`)}
                  >
                    I&apos;m back
                  </Button>
                </View>
              </>
            ) : hidden ? null : (
              <>
                <GroupHeading>{`Take a break from ${name}`}</GroupHeading>
                <View className='flex-row gap-2'>
                  {BREAKS.map((item) => (
                    <Button
                      key={item.choice}
                      testID={item.testID}
                      variant='outline'
                      size='sm'
                      className='min-w-0 flex-1 px-1'
                      disabled={busy}
                      onPress={() => takeBreakFor(item.choice)}
                    >
                      {item.label}
                    </Button>
                  ))}
                </View>
              </>
            )}
            <View className='flex-row items-start gap-2.5'>
              <Info size={18} color={muted} strokeWidth={2} style={{ marginTop: 1 }} />
              <Text className='text-muted-foreground flex-1 font-sans text-sm leading-5'>
                <Copy text={breakLine} />
              </Text>
            </View>
          </>
        ) : null}

        {places.heard !== null ? (
          <>
            <GroupHeading>{`Places ${name} hears about`}</GroupHeading>
            <Pressable
              testID='circle-sees-places'
              accessibilityRole='button'
              onPress={() => router.navigate('/places')}
              className='bg-muted min-h-[62px] flex-row items-center gap-2.5 rounded-[18px] px-4 py-3'
            >
              <View className='min-w-0 flex-1'>
                <Text className='font-sans-extrabold text-foreground text-base'>
                  {places.total === 0
                    ? "You haven't added a place yet"
                    : `${places.heard.length} of your ${places.total} ${places.total === 1 ? 'place' : 'places'}`}
                </Text>
                <Text numberOfLines={1} className='text-muted-foreground font-sans text-sm'>
                  {places.heard.length > 0 ? (
                    places.heard.map((place) => place.name).join(', ')
                  ) : (
                    <Copy text={`Choose what ${name} hears about in **Places**`} bold='text-muted-foreground' />
                  )}
                </Text>
              </View>
              <ChevronRight size={16} color={muted} strokeWidth={2.5} />
            </Pressable>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
