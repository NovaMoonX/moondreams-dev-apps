import { Button, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PlaceNowCard } from '@/alerts/PlaceNowCard';
import { useAuth } from '@/auth/AuthProvider';
import { Copy, goBack, GroupHeading, PageHeader, useAndroidBack } from '@/circles/parts';
import { setAlertChoice, useAlertChoices, useMyCircles } from '@/data/alerts';
import { type AlertChoice, toggled } from '@/data/alertsModel';
import { OFFLINE_LINE } from '@/data/circles';
import { addPlaceFromSpot } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';
import { fromSpotLine, refusalLine } from '@/places/fromSpot';
import { MAX_OWN_PLACES, MAX_PLACES_PER_CIRCLE, PLACE_KINDS, type PlaceKind } from '@/places/placeModel';

// The last step of adding a place where someone is now (Nova, Dec 29), opened from the alerts about them. It goes in the
// one circle you saw them in, so there's nothing to pick but the alerts you came for, both on. The server saves it and
// notifies the person together (src/data/places.ts, `addPlaceFromSpot`).

type Params = {
  uid: string;
  cid: string;
  pid: string;
  name: string;
  kind: string;
  lat: string;
  lng: string;
  radiusM: string;
  address?: string;
};

const MOST = { inCircle: MAX_PLACES_PER_CIRCLE, own: MAX_OWN_PLACES };
const CANT_REACH = ['functions/unavailable', 'functions/deadline-exceeded'];

export default function PlaceFromSpot() {
  const params = useLocalSearchParams<Params>();
  const { uid: person, cid, pid, name } = params;
  const { user } = useAuth();
  const myUid = user?.uid ?? '';
  const { circles } = useMyCircles(myUid);
  const { choices } = useAlertChoices(myUid, person);
  const { addToast } = useToast();
  const showError = useShowError();
  const [picked, setPicked] = useState<AlertChoice | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  useAndroidBack(goBack);

  const circle = circles?.find((each) => each.cid === cid) ?? null;
  const personName = circle?.members.find((member) => member.uid === person)?.name ?? 'This person';
  const kind = PLACE_KINDS.includes(params.kind as PlaceKind) ? (params.kind as PlaceKind) : 'pin';
  // One of your own places can have alerts about them already, from another circle.
  const choice = picked ?? choices?.[pid] ?? { arrive: true, leave: true };

  const save = async () => {
    if (!circle) return;
    setIsSaving(true);
    try {
      await addPlaceFromSpot({
        cid,
        pid,
        uid: person,
        place: {
          name,
          kind,
          lat: Number(params.lat),
          lng: Number(params.lng),
          radiusM: Number(params.radiusM),
          address: params.address ?? '',
        },
      });
    } catch (failure) {
      setIsSaving(false);
      const known = failure instanceof CallableError ? failure : null;
      const cantReach = known !== null && CANT_REACH.includes(known.code);
      showError(
        cantReach
          ? OFFLINE_LINE
          : (refusalLine(known?.details?.reason, personName, circle.name, MOST) ?? `Couldn't save ${name}. Try again.`),
        failure,
      );
      return;
    }
    // The place is in either way; the alerts screen it goes back to shows whether these are on.
    setAlertChoice(myUid, person, pid, choice).catch((failure: unknown) =>
      showError(`${name} is saved, but your alerts there aren't on yet. Turn them on again.`, failure),
    );
    addToast({
      title: `${name} is in ${circle.name} now`,
      description: `${personName} is notified that you added it.`,
      type: 'success',
    });
    router.dismissTo({ pathname: '/alerts/[uid]', params: { uid: person, at: pid, seen: 'now' } });
  };

  return (
    <Screen
      className='gap-4 pt-3'
      footer={
        <Button size='full' testID='save-place-here' disabled={!circle || isSaving} loading={isSaving} onPress={save}>
          Save place
        </Button>
      }
    >
      <View testID='place-from-spot' className='gap-4'>
        <PageHeader title={`Add ${name}`} />
        {circle ? (
          <>
            <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>
              <Copy text={fromSpotLine(personName, circle.name, name, Boolean(params.address))} />
            </Text>
            <GroupHeading>{`Alerts about ${personName}`}</GroupHeading>
            <PlaceNowCard
              place={{ pid, name, kind, choice }}
              name={personName}
              onFlip={(flipped) => setPicked(toggled(choice, flipped))}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}
