import { cn, Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { AlertPerson, Card, CircleHeading, Note, RowLine, Toggle } from '@/alerts/AlertParts';
import { useAuth } from '@/auth/AuthProvider';
import { Copy, goBack, PageHeader, useAndroidBack } from '@/circles/parts';
import { useMinuteClock, useMyCircles, useMyQuietPlaces } from '@/data/alerts';
import { addedByLine, type AlertsAboutMe, alertsAboutMe, listNames, type MyAlertPlace } from '@/data/alertsModel';
import { useArrivalsAnswer } from '@/data/arrivals';
import { useMyBlocks } from '@/data/blocks';
import { setHeardHere } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';

type Tab = 'person' | 'place';

// Alerts about you (MVP 16, boards AlertsAboutYou and DarkAlertsAboutYou), opened from the Sharing tab: who can
// choose to hear when you come and go, and each place's "People can hear when I'm here" switch. Which alerts each
// person turned on is theirs alone under the rules, so the board's "Mom · 2 alerts" counts aren't shown.
export default function AlertsAboutYouScreen() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const showError = useShowError();
  const { circles, error: circlesError } = useMyCircles(uid);
  const { quiet, error: quietError } = useMyQuietPlaces(uid);
  const { answer, error: answerError } = useArrivalsAnswer(uid || null);
  const { blocks, error: blocksError } = useMyBlocks(uid || null);
  const [tab, setTab] = useState<Tab>('person');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const nowMs = useMinuteClock();
  useAndroidBack(goBack);

  const error = circlesError ?? quietError ?? answerError ?? blocksError;
  useEffect(() => {
    if (error) showError("Couldn't load who hears about you. Try again.", error);
  }, [error, showError]);

  // Waits for the blocks, so someone blocked never shows here for a moment; if they can't be read, the error says so.
  const blockedUids = useMemo(
    () => (blocks || blocksError ? new Set(Object.keys(blocks ?? {})) : null),
    [blocks, blocksError],
  );
  const view = useMemo(
    () =>
      circles && quiet && answer !== undefined && blockedUids
        ? alertsAboutMe(uid, circles, quiet, answer, nowMs, blockedUids)
        : null,
    [circles, quiet, answer, uid, nowMs, blockedUids],
  );

  const flip = (place: MyAlertPlace) =>
    setHeardHere(uid, place.cid, place.pid, !place.isHeard).catch((failure: unknown) =>
      showError(`Couldn't change ${place.name} in ${place.circleName}. Try again.`, failure),
    );

  return (
    <Screen className='gap-[14px] pt-3'>
      <View testID='alerts-about-you-screen' className='gap-[14px]'>
        {/* The same page top as every other page (#1959). */}
        <PageHeader title='Alerts about you' />
        <Text className='text-muted-foreground font-sans text-[15px]'>Who can choose to hear when you come and go</Text>

        <View accessibilityRole='tablist' className='bg-muted flex-row rounded-full p-1'>
          <TabButton label='By person' isOn={tab === 'person'} onPress={() => setTab('person')} />
          <TabButton label='By place' isOn={tab === 'place'} onPress={() => setTab('place')} />
        </View>

        {view ? tab === 'person' ? <ByPerson view={view} /> : <ByPlace view={view} myUid={user?.uid ?? ''} onFlip={flip} /> : null}

        <Note
          icon='info'
          text="Each person picks their own alerts. You can't see which alerts each person turned on. To stop alerts about a place, turn off **People can hear when I'm here** for it under **By place**, or take a break from that circle."
        />
        <Pressable
          accessibilityRole='button'
          onPress={() => router.navigate('/places')}
          className='bg-muted min-h-14 flex-row items-center gap-[10px] rounded-[18px] px-4'
        >
          <Text className='font-sans-extrabold text-foreground flex-1 text-base'>Your places</Text>
          <ChevronRight size={16} color={muted} strokeWidth={2.5} />
        </Pressable>
      </View>
    </Screen>
  );
}

function TabButton({ label, isOn, onPress }: { label: string; isOn: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole='tab'
      accessibilityState={{ selected: isOn }}
      onPress={onPress}
      className={cn('h-[38px] flex-1 items-center justify-center rounded-full', isOn ? 'bg-primary' : '')}
    >
      <Text
        className={cn(
          'text-sm',
          isOn ? 'font-sans-extrabold text-primary-foreground' : 'font-sans-bold text-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** "You're taking a break from **Family**, so nobody there hears when you come and go." */
function QuietCircleLines({ view }: { view: AlertsAboutMe }) {
  return view.quietCircles.map((circle) => (
    <Text key={circle.cid} className='text-muted-foreground font-sans text-sm leading-5'>
      <Copy
        text={
          circle.state === 'break'
            ? `You're taking a break from **${circle.name}**, so nobody there hears when you come and go.`
            : circle.state === 'off'
              ? `Arrivals are off, so nobody in **${circle.name}** is notified when you come and go. Turn them on from **Sharing**.`
              : `**${circle.name}** sees nothing of you right now, so nobody there hears when you come and go.`
        }
      />
    </Text>
  ));
}

function ByPerson({ view }: { view: AlertsAboutMe }) {
  return (
    <>
      {view.listeners.length === 0 ? (
        <Text className='text-muted-foreground font-sans text-[15px] leading-5'>
          Nobody can hear when you come and go right now.
        </Text>
      ) : (
        <Card>
          {view.listeners.map((person, index) => (
            <View key={person.uid}>
              {index > 0 ? <RowLine /> : null}
              {/* "Can choose to hear" is said once at the top; each person's places are tags (Nova, Dec 28). */}
              <View
                accessible
                accessibilityLabel={`${person.name ?? 'Someone without a name yet'} can choose to hear about ${listNames(person.placeNames)}`}
                className='flex-row items-start gap-3 py-3'
              >
                <AlertPerson uid={person.uid} name={person.name} cid={person.cids[0] ?? null} />
                <View className='min-w-0 flex-1 gap-2'>
                  <Text className='font-sans-extrabold text-foreground text-base'>
                    {person.name ?? 'Someone without a name yet'}
                  </Text>
                  <View className='flex-row flex-wrap gap-1.5'>
                    {person.placeNames.map((place) => (
                      <View key={place} className='bg-background border-border rounded-full border-[1.5px] px-2.5 py-1'>
                        <Text className='font-sans-bold text-foreground text-[13px]'>{place}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            </View>
          ))}
        </Card>
      )}
      <QuietCircleLines view={view} />
    </>
  );
}

function ByPlace({ view, myUid, onFlip }: { view: AlertsAboutMe; myUid: string; onFlip: (place: MyAlertPlace) => void }) {
  if (view.places.length === 0)
    return (
      <Text className='text-muted-foreground font-sans text-[15px] leading-5'>
        <Copy text='No places in your circles yet. Add one on **Places**.' />
      </Text>
    );
  const groups = view.places.reduce(
    (map, place) => map.set(place.cid, [...(map.get(place.cid) ?? []), place]),
    new Map<string, MyAlertPlace[]>(),
  );
  return (
    <>
      {[...groups.values()].map((places) => (
        <View key={places[0].cid} className='gap-2'>
          <CircleHeading cid={places[0].cid} name={places[0].circleName} />
          <Card>
            {places.map((place, index) => (
              <View key={place.pid}>
                {index > 0 ? <RowLine /> : null}
                <View className='min-h-[60px] flex-row items-center gap-[10px] py-2'>
                  <View className='min-w-0 flex-1'>
                    <Text numberOfLines={2} className='font-sans-extrabold text-foreground text-base'>
                      {place.name}
                    </Text>
                    {/* Two places with one name in a circle (yours and Kai's School) say who added each, as on Kai's
                        alerts (Dec 30). */}
                    {addedByLine(place, places, myUid) ? (
                      <Text className='text-muted-foreground font-sans text-[13px]'>
                        {addedByLine(place, places, myUid)}
                      </Text>
                    ) : null}
                    <Text className='text-muted-foreground font-sans text-[13px]'>
                      {place.circleState === 'off'
                        ? 'Nobody hears while arrivals are off'
                        : place.isHeard
                          ? "People can hear when I'm here"
                          : "Nobody hears when I'm here"}
                    </Text>
                  </View>
                  <Toggle
                    isOn={place.isHeard}
                    onPress={() => onFlip(place)}
                    accessibilityLabel={`People in ${place.circleName} can hear when I'm at ${place.name}`}
                    testID={`heard-here-${place.cid}-${place.pid}`}
                  />
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}
      <QuietCircleLines view={view} />
    </>
  );
}
