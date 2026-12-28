import { Button, Screen } from '@moondreams/native-ui';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { ChevronDown } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { AlertChip, AlertPerson, Card, Note, RowLine } from '@/alerts/AlertParts';
import { useAuth } from '@/auth/AuthProvider';
import { BackButton, Copy, goBack, GroupHeading, useAndroidBack } from '@/circles/parts';
import { setAlertChoice, useAlertChoices, useMyCircles, useMinuteClock, useNotificationsAllowed } from '@/data/alerts';
import {
  type AlertKind,
  type AlertPlace,
  alertsFor,
  chipLabel,
  ownerLine,
  placesHeading,
  quietLine,
  toggled,
} from '@/data/alertsModel';
import { useShowError } from '@/debug/DebugDetails';

/** Places shown before "Show N more places", as the board draws three. */
const FIRST_PLACES = 3;

// Alerts for you about one person (MVP 16, boards AlertsFor and DarkAlertsFor): for each place of the circles you
// share with them, whether you get a message when they get there and when they leave. Only the places of shared
// circles are listed: the rules keep a person's own places to themselves.
export default function AlertsForScreen() {
  const { uid: ownerUid = '' } = useLocalSearchParams<{ uid: string }>();
  const { user } = useAuth();
  const myUid = user?.uid ?? '';
  // Nobody hears about themselves (the rules refuse a viewer's record about their own uid), so a link to your own
  // page opens Alerts about you instead.
  const isMe = myUid !== '' && ownerUid === myUid;
  const showError = useShowError();
  const { circles, error: circlesError } = useMyCircles(myUid);
  const { choices, error: choicesError } = useAlertChoices(myUid, isMe ? '' : ownerUid);
  const { notifications, turnOn } = useNotificationsAllowed();
  const [showAll, setShowAll] = useState(false);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const nowMs = useMinuteClock();
  useAndroidBack(goBack);

  const error = circlesError ?? choicesError;
  useEffect(() => {
    if (error) showError("Couldn't load these alerts. Try again.", error);
  }, [error, showError]);

  const view = useMemo(
    () => (circles && choices ? alertsFor(ownerUid, circles, choices, nowMs) : null),
    [circles, choices, ownerUid, nowMs],
  );
  const name = useMemo(
    () => circles?.flatMap((circle) => circle.members).find((member) => member.uid === ownerUid)?.name ?? 'this person',
    [circles, ownerUid],
  );

  const flip = (place: AlertPlace, kind: AlertKind) =>
    setAlertChoice(myUid, ownerUid, place.pid, toggled(place.choice, kind)).catch((failure: unknown) =>
      showError(`Couldn't change the alert for ${place.name}. Try again.`, failure),
    );

  const places = view?.places ?? [];
  const shown = showAll ? places : places.slice(0, FIRST_PLACES);
  const hidden = places.length - shown.length;
  const circleNames = view?.circles.map((circle) => `**${circle.name}**`) ?? [];

  if (isMe) return <Redirect href='/alerts' />;

  return (
    <Screen className='gap-[14px] pt-14'>
      <View testID='alerts-for-screen' className='gap-[14px]'>
        <BackButton />
        <View className='flex-row items-center gap-[14px]'>
          <AlertPerson uid={ownerUid} name={name} cid={view?.circles[0]?.cid ?? null} />
          <View className='min-w-0 flex-1'>
            <Text accessibilityRole='header' className='font-title text-foreground text-[26px] leading-[30px]'>
              {view ? `Alerts about ${name}` : ' '}
            </Text>
            <Text className='text-muted-foreground font-sans text-sm'>
              {view ? <Copy text={ownerLine(name, view.circles)} /> : ' '}
            </Text>
          </View>
        </View>

        {notifications === 'not-asked' || notifications === 'off' ? (
          <View className='bg-secondary gap-3 rounded-[20px] p-4' testID='alerts-notifications-off'>
            <Text className='text-secondary-foreground font-sans text-[15px] leading-5'>
              {notifications === 'not-asked'
                ? 'Turn on notifications so these messages can reach you.'
                : "Notifications are off on this phone, so these messages can't reach you."}
            </Text>
            <Button
              size='full'
              onPress={() =>
                turnOn().catch((failure: unknown) => showError("Couldn't turn on notifications. Try again.", failure))
              }
            >
              Turn on notifications
            </Button>
          </View>
        ) : null}

        {view && view.circles.length > 0 ? (
          <>
            <GroupHeading>{placesHeading(name, view.circles)}</GroupHeading>
            {places.length === 0 ? (
              <Text className='text-muted-foreground font-sans text-[15px] leading-5'>
                <Copy
                  text={`No places in ${circleNames.join(' or ')} yet. Once someone adds one on **Places**, you can choose to hear about it here.`}
                />
              </Text>
            ) : (
              <Card>
                {shown.map((place, index) => (
                  <View key={place.pid}>
                    {index > 0 ? <RowLine /> : null}
                    <PlaceRow place={place} name={name} onFlip={(kind) => flip(place, kind)} />
                  </View>
                ))}
                {hidden > 0 ? (
                  <>
                    <RowLine />
                    <Pressable
                      accessibilityRole='button'
                      onPress={() => setShowAll(true)}
                      className='h-11 flex-row items-center gap-[6px]'
                    >
                      <Text className='font-sans-bold text-muted-foreground text-sm'>
                        {`Show ${hidden} more ${hidden === 1 ? 'place' : 'places'}`}
                      </Text>
                      <ChevronDown size={14} color={muted} strokeWidth={2.5} />
                    </Pressable>
                  </>
                ) : null}
              </Card>
            )}
            <Note
              icon='eye'
              // Nova, Dec 27: the quiet switch stays private, with this line under the setting ("Yes to both").
              text={`Alerts only come from places they share. ${name} can turn off messages for any place, and you won't be told. None reach you while ${name} takes a break.`}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function PlaceRow({ place, name, onFlip }: { place: AlertPlace; name: string; onFlip: (kind: AlertKind) => void }) {
  return (
    <View className='min-h-[58px] flex-row items-center gap-2 py-2'>
      <View className='min-w-0 flex-1'>
        <Text numberOfLines={1} className='font-sans-extrabold text-foreground text-base'>
          {place.name}
        </Text>
        {place.quietBecause ? (
          <Text className='text-muted-foreground font-sans text-[13px]'>{quietLine(name, place.quietBecause)}</Text>
        ) : null}
      </View>
      <AlertChip
        label='Arrives'
        isOn={place.choice.arrive}
        onPress={() => onFlip('arrive')}
        accessibilityLabel={chipLabel(name, 'arrive', place.name)}
        testID={`alert-arrive-${place.pid}`}
      />
      <AlertChip
        label='Leaves'
        isOn={place.choice.leave}
        onPress={() => onFlip('leave')}
        accessibilityLabel={chipLabel(name, 'leave', place.name)}
        testID={`alert-leave-${place.pid}`}
      />
    </View>
  );
}
