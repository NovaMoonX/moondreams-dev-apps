import { Button, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Info } from 'lucide-react-native';
import { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { sharesArrivals } from '@/arrivals/arrivalsModel';
import { useAuth } from '@/auth/AuthProvider';
import { splitBlocked } from '@/blocks/blockModel';
import { alsoElsewhereLine, breakUntilLine, stillSeesLine } from '@/circles/breakCopy';
import { Copy, goBack, PageHeader, GroupHeading, useAndroidBack } from '@/circles/parts';
import { LevelPicker } from '@/circles/LevelPicker';
import { NotSentYet, STILL_SEES, stillSees, useNotSentShown } from '@/circles/NotSentYet';
import {
  changeLevel,
  startBreak,
  stopBreak,
  useHeardPlaces,
  useNowUntil,
  useOtherCircles,
} from '@/circles/useCircleSees';
import { useMyBlocks } from '@/data/blocks';
import { type BreakChoice, onBreak } from '@/data/breakTimes';
import { useCircle, useMyCircleIds } from '@/data/circles';
import { peopleLine } from '@/data/peopleLine';
import type { SharingLevel } from '@/data/sharing';
import { isRefusal } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';
import { liveBatteryNote } from '@/live/liveCopy';
import { useArrivalsAnswer } from '@/data/arrivals';
import { useStillOnServer, useWaitingBreak, useWaitingLevel, useWaitingSet } from '@/data/pendingChoices';
import { stillOnServer } from '@/data/pendingModel';

// What a circle sees (canvas ScreenCircleLevel, #1599): what this circle sees of the person, a break from it, and
// the places it hears about. Every choice is written at once to the person's own member record, so there is nothing
// unsaved to lose by leaving. A break is per circle: the line under it says what the person's other circles still get.

// The choices come from LEVEL_CHOICES (src/data/circles.ts), the same words as onboarding; their new wording waits on
// the owner's pick in #1758 and lands there, so this screen follows it with no change here.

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
  const { answer: arrivals } = useArrivalsAnswer(uid || null);
  const { blocks } = useMyBlocks(uid || null);
  const showError = useShowError();
  const { addToast } = useToast();
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const name = meta?.name ?? '';
  const mine = members?.find((member) => member.uid === uid) ?? null;
  // A break or a Go Live ending by itself redraws the screen, here and in the other circles' line.
  const [nowMs, refreshNow] = useNowUntil([mine, ...others.map((other) => other.me)]);
  // A pick made with no signal shows at once, as picked, with **Not sent yet**: the circle keeps the old one till then.
  const waitingLevel = useWaitingLevel(uid, cid);
  const waitingBreak = useWaitingBreak(uid, cid);
  // The database's copy on the phone already holds a waiting pick, so what the circle still sees comes from the pick's
  // own record of the server's value, never from `mine` (Dec 24: offline Hidden read "still doesn't see you").
  const server = useStillOnServer(uid, cid, mine);
  // The same for the other circles named in the break line: a pick waiting there hasn't changed what they see yet.
  const waitingAll = useWaitingSet(uid);
  const othersNow = others.map((other) => ({ ...other, me: { ...other.me, ...stillOnServer(waitingAll, other.cid, other.me) } }));
  const level = waitingLevel ?? mine?.level;
  const shownBreak = waitingBreak !== undefined ? waitingBreak : (mine?.breakUntil ?? null);
  const breakUntil = mine && onBreak(shownBreak, nowMs) ? shownBreak : null;
  // The break card says **Not sent yet** itself, so the line under the choice is only for a waiting level.
  const notSentShown = useNotSentShown(uid, cid);
  const breakWaiting = waitingBreak !== undefined && notSentShown;
  useAndroidBack(goBack);

  // Removed from the circle, or it is gone: its reads are refused, and there is nothing left to show.
  useEffect(() => {
    if (!error) return;
    // Taken out of it: the sheet on the screen under this one says so (src/circles/RemovedFromCircle.tsx).
    if (!isRefusal(error)) showError("Couldn't load this circle. Try again.", error);
    goBack();
  }, [error, showError]);

  const placesError = 'error' in places ? places.error : null;
  useEffect(() => {
    if (placesError) showError("Couldn't read your places. Try again.", placesError);
  }, [placesError, showError]);

  useEffect(() => {
    if (othersError) showError("Couldn't read your other circles. Try again.", othersError);
  }, [othersError, showError]);

  // The change shows at once and, with no signal, waits on the phone (**Not sent yet** under the choice). The promise
  // only says whether the server took it, so nothing here waits on it; a refusal says so.
  const write = (run: () => Promise<void>, failed: string) => {
    refreshNow();
    run().catch((failure: unknown) => showError(failed, failure));
  };

  const pick = (level: SharingLevel) => {
    if (level === (waitingLevel ?? mine?.level)) return;
    if (level === 'stream') addToast({ title: liveBatteryNote(Platform.OS === 'ios' ? 'ios' : 'android'), type: 'info' });
    write(() => changeLevel(uid, cid, level, server?.level ?? level), `Couldn't change what ${name} sees. Try again.`);
  };

  const takeBreakFor = (choice: BreakChoice) =>
    write(() => startBreak(cid, uid, choice, server?.breakUntil ?? null), `Couldn't start your break from ${name}. Try again.`);

  // The server grants a spot from any circle two people share, so only people in no other sharing circle with the
  // person see **Taking a break**; the line names the others.
  const hidden = level === 'nothing' && breakUntil === null;
  const breakLine = hidden
    ? server?.level === 'nothing'
      ? `**${name}** already sees nothing of you, so a break wouldn't change anything for them.`
      : `Once this is sent, **${name}** sees nothing of you, so a break wouldn't change anything for them.`
    : [
        `People only in **${name}** see **Taking a break** instead of where you are.`,
        // Someone the person blocked gets nothing of theirs from any circle.
        alsoElsewhereLine(splitBlocked(members ?? [], blocks ?? {}).seen, uid, othersNow, nowMs),
        stillSeesLine(othersNow, nowMs),
      ]
        .filter(Boolean)
        .join(' ');

  return (
    <Screen className='gap-[14px] pt-3'>
      <View testID='circle-sees-screen' className='gap-[14px]'>
        <View className='gap-1'>
          <PageHeader title={name || ' '} />
          <Text className='text-muted-foreground font-sans text-[15px]'>
            {members ? `${peopleLine(members, uid)} · each person chooses what this circle sees of them` : ' '}
          </Text>
        </View>

        {mine ? (
          <>
            <GroupHeading>{`What ${name} can see`}</GroupHeading>
            <LevelPicker value={level ?? mine.level} onChange={pick} circleName={name} />
            {breakWaiting && breakUntil !== null && waitingLevel === null ? null : (
              <NotSentYet uid={uid} cid={cid} name={name} still={stillSees(server ?? mine, nowMs)} />
            )}

            {breakUntil !== null ? (
              <>
                <GroupHeading>{`On a break from ${name}`}</GroupHeading>
                <View testID='break-on' className='bg-secondary gap-3 rounded-[18px] px-4 py-[14px]'>
                  <Text className='font-sans-extrabold text-foreground text-base'>
                    {breakWaiting
                      ? `Break ${breakUntilLine(breakUntil, nowMs)}. Not sent yet.`
                      : `You're on a break ${breakUntilLine(breakUntil, nowMs)}`}
                  </Text>
                  {breakWaiting ? (
                    <Text testID='break-not-sent' className='text-foreground font-sans text-sm'>
                      {`Until you're back online, ${name || 'this circle'} still ${STILL_SEES[stillSees(server ?? mine, nowMs)]}.`}
                    </Text>
                  ) : null}
                  <Button
                    testID='break-end'
                    size='full'
                    onPress={() => write(() => stopBreak(cid, uid, server?.breakUntil ?? null), `Couldn't end your break. Try again.`)}
                  >
                    I&apos;m back
                  </Button>
                </View>
              </>
            ) : hidden ? null : (
              <>
                <GroupHeading>{`Take a break from ${name}`}</GroupHeading>
                {/* Each button as wide as its words, wrapping to a second row when they don't fit: at the largest text
                    three equal shares split "Till morning" mid-word (#2022's run of Dec 30, OnePlus 12). */}
                <View className='flex-row flex-wrap gap-2'>
                  {BREAKS.map((item) => (
                    <Button
                      key={item.choice}
                      testID={item.testID}
                      variant='outline'
                      size='sm'
                      className='grow px-3'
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
            {/* On the map or Live with arrivals off, this circle isn't notified about any of them (owner, Dec 28). */}
            {level !== undefined && level !== 'nothing' && arrivals !== undefined && !sharesArrivals(level, arrivals) ? (
              <Text testID='circle-sees-arrivals-off' className='text-muted-foreground font-sans text-sm leading-5'>
                <Copy text={`Arrivals are off, so **${name}** isn't notified when you come and go. Turn them on from **Sharing**.`} />
              </Text>
            ) : null}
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
