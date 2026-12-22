import {
  Button,
  Screen,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import {
  BackButton,
  Copy,
  goBack,
  GroupHeading,
  useAndroidBack,
} from '@/circles/parts';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import {
  removeLeftPlace,
  removePlace,
  savePlace,
  setHeardHere,
} from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { CircleSwitches } from '@/places/CircleSwitches';
import { circlesLine, Group, SwitchRow } from '@/places/parts';
import { PlaceMap } from '@/places/PlaceMap';
import {
  canChangePlace,
  sizeLabel,
  type VisiblePlace,
} from '@/places/placeModel';
import { type PlaceCircle, usePlaces } from '@/places/usePlaces';

// One place (walkthrough steps 7 and 8). The person's own: which circles get it, changing it and removing it. A
// circle's: who added it, and the person's own "People can hear when I'm here" switch, on to start (owner, Dec 21).
// Alerts on a place are #1606.

const failureLine = (failure: unknown, fallback: string) =>
  failure instanceof OfflineError ? OFFLINE_LINE : fallback;

const sizeWords = (meters: number) => {
  const label = sizeLabel(meters);
  return label
    ? `${label}: ${meters} m from the middle to the edge`
    : `${meters} m from the middle to the edge`;
};

function OwnPlace({
  place,
  circles,
  uid,
}: {
  place: VisiblePlace;
  circles: PlaceCircle[];
  uid: string;
}) {
  const { user } = useAuth();
  const { own, byCircle, myCircleIds } = usePlaces(uid);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const [isBusy, setIsBusy] = useState(false);

  const setCircle = async (cid: string, isOn: boolean) => {
    const before = place.circleIds;
    const after = isOn
      ? [...before, cid]
      : before.filter((each) => each !== cid);
    const circleName = circles.find((circle) => circle.cid === cid)?.name ?? '';
    try {
      await savePlace({
        uid,
        pid: place.pid,
        fields: place,
        circlesBefore: before,
        circlesAfter: after,
        myCircleIds,
        circlesWithCopy: myCircleIds.filter((each) =>
          (byCircle[each] ?? []).some(
            (copy) => copy.pid === place.pid && copy.createdBy === uid,
          ),
        ),
        addedByName: (user && memberName(user)) ?? 'Someone',
        isNew: false,
      });
    } catch (failure) {
      showError(
        failureLine(
          failure,
          isOn
            ? `Couldn't add ${place.name} to ${circleName}. Try again.`
            : `Couldn't take ${place.name} out of ${circleName}. Try again.`,
        ),
        failure,
      );
    }
  };

  const remove = async () => {
    const names = circles
      .filter((circle) => place.circleIds.includes(circle.cid))
      .map((circle) => circle.name);
    const sure = await confirm({
      title: `Remove ${place.name}?`,
      message:
        names.length === 0
          ? 'It goes from your places.'
          : `It goes from your places and from ${names.join(', ')}, and nobody there hears about it any more.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!sure) return;
    setIsBusy(true);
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

  const ownCopy = own.find((each) => each.pid === place.pid);
  return (
    <>
      <GroupHeading>Who hears when you get here or leave</GroupHeading>
      <CircleSwitches
        circles={circles}
        uid={uid}
        placeName={place.name}
        chosen={place.circleIds}
        countIn={(cid) => (byCircle[cid] ?? []).length}
        disabled={isBusy}
        onChange={setCircle}
      />
      <View className='gap-2 pt-2'>
        <Button
          variant='secondary'
          size='full'
          disabled={isBusy}
          onPress={() =>
            router.push({
              pathname: '/places/edit',
              params: {
                mode: 'own',
                pid: place.pid,
                name: place.name,
                kind: place.kind,
                lat: String(ownCopy?.lat ?? place.lat),
                lng: String(ownCopy?.lng ?? place.lng),
                radiusM: String(place.radiusM),
              },
            })
          }
        >
          {`Change ${place.name}`}
        </Button>
        <Button
          variant='tertiary'
          className='w-full'
          disabled={isBusy}
          loading={isBusy}
          onPress={remove}
        >
          {`Remove ${place.name}`}
        </Button>
      </View>
    </>
  );
}

function CirclePlace({
  place,
  circles,
  uid,
}: {
  place: VisiblePlace;
  circles: PlaceCircle[];
  uid: string;
}) {
  const { quiet } = usePlaces(uid);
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
  const maker = place.addedByName ?? 'Whoever added it';
  const makerIsGone =
    first !== undefined &&
    canChangePlace(
      uid,
      place,
      first.members.map((member) => member.uid),
    );
  const myLevelIsNothing =
    first?.members.find((member) => member.uid === uid)?.level === 'nothing';

  const setHeard = async (value: boolean) => {
    try {
      await Promise.all(
        inCircles.map((circle) =>
          setHeardHere(uid, circle.cid, place.pid, value),
        ),
      );
    } catch (failure) {
      showError(
        failureLine(failure, "Couldn't change that. Try again."),
        failure,
      );
    }
  };

  const remove = async () => {
    if (!first) return;
    const sure = await confirm({
      title: `Remove ${place.name} from ${first.name}?`,
      message: `${maker} left it with ${first.name}, so anyone there can remove it. It goes for everyone in ${first.name}.`,
      confirmText: 'Remove',
      destructive: true,
    });
    if (!sure) return;
    setIsBusy(true);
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

  return (
    <>
      <Group>
        <SwitchRow
          testID='heard-here'
          title="People can hear when I'm here"
          line={
            myLevelIsNothing
              ? `**${first?.name ?? ''}** doesn't hear when you come and go right now, since they don't see you. This keeps your visits to **${place.name}** to yourself later too.`
              : `Turn off to keep your visits to **${place.name}** to yourself.`
          }
          value={isHeard}
          onChange={setHeard}
          isLast
        />
      </Group>
      {makerIsGone && first ? (
        <>
          <Text className='text-muted-foreground font-sans text-sm'>
            <Copy
              text={`${maker} left **${place.name}** with **${first.name}**, so anyone there can change it.`}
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
                  },
                })
              }
            >
              {`Change ${place.name}`}
            </Button>
            <Button
              variant='tertiary'
              className='w-full'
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
          {`Only ${maker} can rename or move this place.`}
        </Text>
      )}
    </>
  );
}

export default function PlaceScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { places, circles, loaded } = usePlaces(uid);
  const showError = useShowError();
  const place = places.find((each) => each.key === key) ?? null;
  useAndroidBack(goBack);

  // Removed, or no longer shared with the person: there is nothing left to show, so the screen goes back. A place
  // that was never found says why.
  const wasHere = useRef(false);
  useEffect(() => {
    if (place) wasHere.current = true;
    if (!loaded || place) return;
    if (!wasHere.current)
      showError(
        "This place isn't shared with you any more.",
        new Error(`No place ${key} among ${places.length}`),
      );
    goBack();
  }, [loaded, place, key, places.length, showError]);

  if (!place) return <Screen className='pt-14'>{null}</Screen>;
  const names = circles
    .filter((circle) => place.circleIds.includes(circle.cid))
    .map((circle) => circle.name);
  const subline = place.isMine
    ? names.length === 0
      ? 'Only you see it'
      : `In ${circlesLine(names)}`
    : `Added by ${place.addedByName ?? 'someone who left'} · In ${circlesLine(names)}`;

  return (
    <Screen className='gap-4 pt-14'>
      <BackButton />
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[35px]'
        >
          {place.name}
        </Text>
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
        {sizeWords(place.radiusM)}
      </Text>
      {place.isMine ? (
        <OwnPlace place={place} circles={circles} uid={uid} />
      ) : (
        <CirclePlace place={place} circles={circles} uid={uid} />
      )}
    </Screen>
  );
}
