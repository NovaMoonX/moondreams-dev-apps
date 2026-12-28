import {
  Button,
  Screen,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, Copy, goBack, useAndroidBack } from '@/circles/parts';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import { savePlace } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { CircleSwitches } from '@/places/CircleSwitches';
import { PLACE_KINDS, type PlaceKind } from '@/places/placeModel';
import { usePlaces } from '@/places/usePlaces';

// The last step of adding a place (walkthrough step 6): which circles get it. All start off, since nobody sees a
// place until the person picks (owner, Dec 21), and each switch says what turning it on means.

type Params = {
  pid: string;
  name: string;
  kind: string;
  lat: string;
  lng: string;
  radiusM: string;
  address?: string;
};

const listNames = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

export default function PlaceCircles() {
  const params = useLocalSearchParams<Params>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { circles, byCircle, myCircleIds, arrivals, loaded } = usePlaces(uid);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const [chosen, setChosen] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const name = params.name;

  const leave = useCallback(async () => {
    const sure = await confirm({
      title: 'Discard this place?',
      message: "The place won't be saved.",
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    });
    if (sure) router.dismissTo('/places');
  }, [confirm]);
  useAndroidBack(goBack);

  const save = async () => {
    setIsSaving(true);
    try {
      await savePlace({
        uid,
        pid: params.pid,
        fields: {
          name,
          kind: PLACE_KINDS.includes(params.kind as PlaceKind)
            ? (params.kind as PlaceKind)
            : 'pin',
          lat: Number(params.lat),
          lng: Number(params.lng),
          radiusM: Number(params.radiusM),
          address: params.address ?? '',
        },
        circlesBefore: [],
        circlesAfter: chosen,
        myCircleIds,
        circlesWithCopy: [],
        addedByName: (user && memberName(user)) ?? 'Someone',
        isNew: true,
      });
      const names = circles
        .filter((circle) => chosen.includes(circle.cid))
        .map((circle) => circle.name);
      addToast(
        names.length === 0
          ? {
              title: `${name} is saved`,
              description:
                'Only you see it. You can add it to a circle any time from the place.',
              type: 'success',
            }
          : {
              title: `${name} is in ${listNames(names)} now`,
              description:
                'People there can choose to hear when someone gets there or leaves.',
              type: 'success',
            },
      );
      router.dismissTo('/places');
    } catch (failure) {
      setIsSaving(false);
      showError(
        failure instanceof OfflineError
          ? OFFLINE_LINE
          : `Couldn't save ${name}. Try again.`,
        failure,
      );
    }
  };

  return (
    <Screen
      className='gap-4 pt-3'
      footer={
        <View className='gap-2'>
          <Button
            size='full'
            testID='save-place'
            disabled={!loaded || isSaving}
            loading={isSaving}
            onPress={save}
          >
            Save place
          </Button>
          <Text className='text-muted-foreground text-center font-sans text-[13px]'>
            You can change this any time from the place.
          </Text>
        </View>
      }
    >
      <View className='flex-row items-center gap-3'>
        <BackButton />
        <View className='flex-1' />
        <Button variant='tertiary' size='sm' onPress={leave}>
          Discard
        </Button>
      </View>
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[28px] leading-[33px]'
        >
          {`Add ${name} to your circles?`}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          <Copy
            text={`People in a circle you pick see **${name}**${params.address ? ` and its address, ${params.address},` : ''} on their map and can choose to hear when someone in that circle gets there or leaves. Nobody sees it until you pick.`}
          />
        </Text>
      </View>
      <CircleSwitches
        circles={circles}
        uid={uid}
        placeName={name}
        arrivals={arrivals}
        chosen={chosen}
        countIn={(cid) => (byCircle[cid] ?? []).length}
        disabled={isSaving}
        emptyLine={`You're not in a circle yet. Once you are, you can add **${name}** to one from the place in **Places**.`}
        onChange={(cid, isOn) =>
          setChosen((all) =>
            isOn ? [...all, cid] : all.filter((each) => each !== cid),
          )
        }
      />
    </Screen>
  );
}
