import {
  Button,
  Screen,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { sharesArrivals } from '@/arrivals/arrivalsModel';
import { useAuth } from '@/auth/AuthProvider';
import {
  PageHeader,
  Copy,
  goBack,
  GroupHeading,
  useAndroidBack,
} from '@/circles/parts';
import { OFFLINE_LINE, OfflineError } from '@/data/circles';
import { removeLeftPlace, removePlace, setHeardHere } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { formatDistance, type Units } from '@/lib/units';
import { useUnits } from '@/lib/useUnits';
import { CircleSwitches } from '@/places/CircleSwitches';
import { circlesLine, Group, SwitchRow } from '@/places/parts';
import { PlaceMap } from '@/places/PlaceMap';
import { sizeLabel, spotLine, type VisiblePlace } from '@/places/placeModel';
import { rememberNewPlaceShown } from '@/places/suggestionsStore';
import { type PlacesView, usePlaces } from '@/places/usePlaces';
import { usePutInCircle } from '@/places/usePutInCircle';

// One place (walkthrough steps 7 and 8). The person's own: which circles get it, changing it and removing it. A
// circle's: who added it, and the person's own "People can hear when I'm here" switch, on to start (owner, Dec 21).
// Presence ("Kai is here") comes with arrival detection (#1605), and alerts on a place with #1606.

const failureLine = (failure: unknown, fallback: string) =>
  failure instanceof OfflineError ? OFFLINE_LINE : fallback;

const sizeWords = (meters: number, unit: Units) => {
  const label = sizeLabel(meters);
  return `You count as here within ${formatDistance(meters, unit) ?? ''} of the middle${label ? ` (${label})` : ''}.`;
};

type PartProps = {
  place: VisiblePlace;
  view: PlacesView;
  uid: string;
  /** Marks that the person themselves made the place go, so the screen doesn't say it vanished. */
  onRemoving: () => void;
};

function OwnPlace({ place, view, uid, onRemoving }: PartProps) {
  const { circles, own, byCircle, myCircleIds, arrivals, loaded } = view;
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const [isBusy, setIsBusy] = useState(false);
  const ownCopy = own.find((each) => each.pid === place.pid);

  const putInCircle = usePutInCircle(view, uid);
  const setCircle = (cid: string, isOn: boolean) =>
    putInCircle(place, cid, isOn);

  const remove = async () => {
    const names = circles
      .filter((circle) => place.circleIds.includes(circle.cid))
      .map((circle) => circle.name);
    const sure = await confirm({
      title: `Remove ${place.name}?`,
      message:
        names.length === 0
          ? 'It goes from your places.'
          : `It goes from your places and from ${names.join(', ')}, and nobody there sees it any more.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!sure) return;
    setIsBusy(true);
    onRemoving();
    try {
      // Once it's gone the screen goes back by itself.
      await removePlace(uid, place.pid, place.circleIds, myCircleIds);
      addToast({ title: `${place.name} is removed`, type: 'success' });
    } catch (failure) {
      setIsBusy(false);
      showError(
        failureLine(failure, `Couldn't remove ${place.name}. Try again.`),
        failure,
      );
    }
  };

  return (
    <>
      <GroupHeading>Who hears when you get here or leave</GroupHeading>
      <Text className='text-muted-foreground -mt-2 font-sans text-[13px]'>
        {place.address
          ? 'People in a circle you add it to see its name and address.'
          : 'People in a circle you add it to see its name and where it is.'}
      </Text>
      <CircleSwitches
        circles={circles}
        uid={uid}
        placeName={place.name}
        arrivals={arrivals}
        chosen={place.circleIds}
        countIn={(cid) => (byCircle[cid] ?? []).length}
        disabled={isBusy || !loaded}
        onChange={setCircle}
        emptyLine="Once you're in a circle, you can add this place to it here."
      />
      <View className='gap-2 pt-2'>
        <Button
          variant='secondary'
          size='full'
          disabled={isBusy || !ownCopy}
          onPress={() =>
            ownCopy &&
            router.push({
              pathname: '/places/edit',
              params: {
                mode: 'own',
                pid: place.pid,
                name: place.name,
                kind: place.kind,
                lat: String(ownCopy.lat),
                lng: String(ownCopy.lng),
                radiusM: String(ownCopy.radiusM),
                address: ownCopy.address,
              },
            })
          }
        >
          {`Change ${place.name}`}
        </Button>
        <Button
          variant='destructive'
          size='full'
          disabled={isBusy || !loaded}
          loading={isBusy}
          onPress={remove}
        >
          {`Remove ${place.name}`}
        </Button>
      </View>
    </>
  );
}

function CirclePlace({ place, view, uid, onRemoving }: PartProps) {
  const { circles, quiet, arrivals } = view;
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const [isBusy, setIsBusy] = useState(false);
  const inCircles = circles.filter((circle) =>
    place.circleIds.includes(circle.cid),
  );
  const first = inCircles[0];
  const isHeard = inCircles.every(
    (circle) => !(quiet[circle.cid] ?? []).includes(place.pid),
  );
  const maker = place.addedByName;
  const unseenIn = inCircles.filter(
    (circle) =>
      circle.members.find((member) => member.uid === uid)?.level === 'nothing',
  );

  // Circles that see them on the map while arrivals are off: nobody there is notified, whatever this switch says.
  const offIn = inCircles.filter((circle) => {
    const level = circle.members.find((member) => member.uid === uid)?.level;
    return level !== undefined && level !== 'nothing' && !sharesArrivals(level, arrivals);
  });

  const setHeard = (value: boolean) =>
    Promise.all(
      inCircles.map((circle) =>
        setHeardHere(uid, circle.cid, place.pid, value),
      ),
    ).catch((failure: unknown) =>
      showError(
        failureLine(failure, "Couldn't change that. Try again."),
        failure,
      ),
    );

  const remove = async () => {
    if (!first) return;
    const sure = await confirm({
      title: `Remove ${place.name} from ${first.name}?`,
      message: `${maker ? `${maker} left it` : 'It was left'} with ${first.name}, so anyone there can remove it. It goes for everyone in ${first.name}.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!sure) return;
    setIsBusy(true);
    onRemoving();
    try {
      await removeLeftPlace(first.cid, place.pid);
      addToast({
        title: `${place.name} is removed from ${first.name}`,
        type: 'success',
      });
    } catch (failure) {
      setIsBusy(false);
      showError(
        failureLine(failure, `Couldn't remove ${place.name}. Try again.`),
        failure,
      );
    }
  };

  const unseenLine =
    unseenIn.length > 0
      ? `${circlesLine(unseenIn.map((circle) => circle.name))} ${unseenIn.length === 1 ? "doesn't" : "don't"} see you right now, so nobody there hears when you come and go. You still see where they are. Turn this off to keep your visits to **${place.name}** to yourself if you share with them again.`
      : offIn.length === inCircles.length && offIn.length > 0
        ? 'Arrivals are off, so nobody is notified when you come and go. You can turn them on from **Sharing**.'
        : `Turn off to keep your visits to **${place.name}** to yourself.`;

  return (
    <>
      <Group>
        <SwitchRow
          testID='heard-here'
          title="People can hear when I'm here"
          line={unseenLine}
          value={isHeard}
          onChange={setHeard}
        />
      </Group>
      {place.isLeft && first ? (
        <>
          <Text className='text-muted-foreground font-sans text-sm'>
            <Copy
              text={
                place.createdBy === uid
                  ? `You left **${place.name}** with **${first.name}** before, so anyone there can change it.`
                  : `${maker ?? 'The person who added it'} left **${place.name}** with **${first.name}**, so anyone there can change it.`
              }
            />
          </Text>
          <View className='gap-2'>
            <Button
              variant='secondary'
              size='full'
              disabled={isBusy}
              onPress={() =>
                router.push({
                  pathname: '/places/edit',
                  params: {
                    mode: 'left',
                    pid: place.pid,
                    cid: first.cid,
                    name: place.name,
                    kind: place.kind,
                    lat: String(place.lat),
                    lng: String(place.lng),
                    radiusM: String(place.radiusM),
                    address: place.address,
                  },
                })
              }
            >
              {`Change ${place.name}`}
            </Button>
            <Button
              variant='destructive'
              size='full'
              disabled={isBusy}
              loading={isBusy}
              onPress={remove}
            >
              {`Remove from ${first.name}`}
            </Button>
          </View>
        </>
      ) : (
        <Text className='text-muted-foreground text-center font-sans text-sm'>
          {maker
            ? `Only ${maker} can rename or move this place.`
            : 'Only the person who added it can rename or move this place.'}
        </Text>
      )}
    </>
  );
}

export default function PlaceScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const view = usePlaces(uid);
  const unit = useUnits();
  const { places, circles, loaded } = view;
  const { addToast } = useToast();
  const showError = useShowError();
  const isFocused = useIsFocused();
  const place = places.find((each) => each.key === key) ?? null;
  const removing = useRef(false);
  const wasHere = useRef<string | null>(null);
  const left = useRef(false);
  useAndroidBack(goBack);

  // Seen here (from the notification that it was added, say), so the map doesn't tell them about it as new as well.
  const seenKey = place && !place.isMine ? place.key : null;
  useEffect(() => {
    if (seenKey) void rememberNewPlaceShown(seenKey);
  }, [seenKey]);

  // Gone (removed, here or by someone else, or no longer shared with the person): this screen goes back by itself,
  // but only while it's in front, so a screen opened over it is never popped.
  useEffect(() => {
    if (place) wasHere.current = place.name;
    if (!loaded || place || !isFocused || left.current) return;
    left.current = true;
    if (wasHere.current === null)
      showError(
        "This place isn't shared with you any more.",
        new Error(`No place ${key} among ${places.length}`),
      );
    else if (!removing.current)
      addToast({ title: `${wasHere.current} isn't shared with you any more` });
    goBack();
  }, [loaded, place, isFocused, key, places.length, showError, addToast]);

  if (!place) return <Screen className='pt-3'>{null}</Screen>;
  const names = circles
    .filter((circle) => place.circleIds.includes(circle.cid))
    .map((circle) => circle.name);
  const subline = place.isMine
    ? names.length === 0
      ? 'Only you see it'
      : `In ${circlesLine(names)}`
    : `${place.addedByName ? `Added by ${place.addedByName}` : 'Added by someone in the circle'} · In ${circlesLine(names)}`;
  const parts: PartProps = {
    place,
    view,
    uid,
    onRemoving: () => {
      removing.current = true;
    },
  };

  return (
    <Screen className='gap-4 pt-3'>
      <View className='gap-1'>
        <PageHeader title={place.name} />
        {/* With no address, the spot's map numbers, labelled so nobody wonders what they are. Long-press copies the
            address or just the numbers, for a map app. */}
        {place.address ? (
          <Text
            testID='place-address'
            selectable
            className='text-foreground font-sans text-[15px]'
          >
            {place.address}
          </Text>
        ) : (
          <View
            className='flex-row flex-wrap items-baseline gap-x-1.5'
            accessible
            accessibilityLabel={`Map position, latitude and longitude: ${spotLine(place)}`}
          >
            <Text className='text-muted-foreground font-sans text-sm'>
              Map position
            </Text>
            <Text
              testID='place-address'
              selectable
              className='text-foreground font-sans text-[15px]'
            >
              {spotLine(place)}
            </Text>
          </View>
        )}
        <Text className='text-muted-foreground font-sans text-sm'>
          <Copy text={subline} />
        </Text>
      </View>
      <View className='overflow-hidden rounded-[20px]'>
        <PlaceMap
          center={place}
          radiusM={place.radiusM}
          height={180}
          testID='place-preview'
        />
      </View>
      <Text className='text-muted-foreground -mt-2 font-sans text-[13px]'>
        {sizeWords(place.radiusM, unit)}
      </Text>
      {place.isMine ? <OwnPlace {...parts} /> : <CirclePlace {...parts} />}
    </Screen>
  );
}
