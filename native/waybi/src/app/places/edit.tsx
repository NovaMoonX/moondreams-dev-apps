import {
  Button,
  cn,
  Input,
  Screen,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack, useAndroidBack } from '@/circles/parts';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import { changeLeftPlace, newPlaceId, savePlace } from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { formatDistance } from '@/lib/distance';
import { useDistanceUnit } from '@/lib/distanceUnit';
import { PlaceMap } from '@/places/PlaceMap';
import {
  cleanPlaceName,
  defaultRadius,
  kindForName,
  PLACE_KINDS,
  type PlaceKind,
  QUICK_PLACE_NAMES,
  type Spot,
  sizeLabel,
} from '@/places/placeModel';
import { SizeSlider } from '@/places/SizeSlider';
import { usePlaces } from '@/places/usePlaces';

// Putting the pin, naming the place and setting its size (walkthrough step 5). The pin stays in the middle and the
// map moves under it. A new place goes on to which circles get it; a change to an existing one saves here.

type Params = {
  /** `new`: a place being added; `own`: one of the person's own; `left`: one its maker left with a circle. */
  mode: 'new' | 'own' | 'left';
  lat: string;
  lng: string;
  name?: string;
  kind?: string;
  radiusM?: string;
  pid?: string;
  cid?: string;
  /** Waybi had no spot for the person, so the pin starts on a map of the whole country. */
  noSpot?: string;
};

const MAP_HEIGHT = 240;

const asKind = (value: string | undefined): PlaceKind =>
  PLACE_KINDS.includes(value as PlaceKind) ? (value as PlaceKind) : 'pin';

export default function EditPlace() {
  const params = useLocalSearchParams<Params>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { own, myCircleIds, byCircle, loaded } = usePlaces(uid);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const start: Spot = { lat: Number(params.lat), lng: Number(params.lng) };
  const [center, setCenter] = useState<Spot>(start);
  const [name, setName] = useState(params.name ?? '');
  const unit = useDistanceUnit();
  const startRadius = Number(params.radiusM) || defaultRadius(unit);
  const [radiusM, setRadiusM] = useState(startRadius);
  const [isSaving, setIsSaving] = useState(false);
  // A new place's id is made once for the whole flow, so a save that's retried after timing out rewrites the same
  // place instead of making a second one.
  const [newPid] = useState(newPlaceId);
  const isNew = params.mode === 'new';
  const cleanName = cleanPlaceName(name);
  const isChanged =
    center.lat !== start.lat ||
    center.lng !== start.lng ||
    name !== (params.name ?? '') ||
    radiusM !== startRadius;

  // Leaving with changes asks first (owner, Dec 18: a flow that could lose work asks to confirm).
  const leave = useCallback(async () => {
    if (!isChanged) return goBack();
    const sure = await confirm({
      title: isNew ? 'Discard this place?' : 'Discard your changes?',
      message: isNew
        ? "The place won't be saved."
        : `${params.name ?? 'The place'} stays as it was.`,
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    });
    if (sure) goBack();
  }, [isChanged, isNew, confirm, params.name]);
  useAndroidBack(leave);

  const fields = () => ({
    name: cleanName ?? '',
    kind:
      params.kind && name === params.name
        ? asKind(params.kind)
        : kindForName(name),
    lat: center.lat,
    lng: center.lng,
    radiusM,
  });

  const next = () =>
    router.push({
      pathname: '/places/circles',
      params: {
        pid: newPid,
        name: cleanName ?? '',
        kind: kindForName(name),
        lat: String(center.lat),
        lng: String(center.lng),
        radiusM: String(radiusM),
      },
    });

  const save = async () => {
    if (!cleanName || !params.pid) return;
    const place = own.find((each) => each.pid === params.pid);
    if (params.mode === 'own' && !place) {
      showError(
        `Couldn't find ${params.name ?? 'this place'} to save it. It may have been removed.`,
        new Error(`No own copy of ${params.pid} among ${own.length}`),
      );
      return;
    }
    setIsSaving(true);
    try {
      if (params.mode === 'left' && params.cid) {
        await changeLeftPlace(uid, params.cid, params.pid, fields());
      } else {
        await savePlace({
          uid,
          pid: params.pid,
          fields: fields(),
          circlesBefore: place?.circleIds ?? [],
          circlesAfter: place?.circleIds ?? [],
          myCircleIds,
          circlesWithCopy: myCircleIds.filter((cid) =>
            (byCircle[cid] ?? []).some((copy) => copy.pid === params.pid),
          ),
          addedByName: (user && memberName(user)) ?? 'Someone',
          isNew: false,
        });
      }
      addToast({ title: `${cleanName} is saved`, type: 'success' });
      goBack();
    } catch (failure) {
      setIsSaving(false);
      showError(
        failure instanceof OfflineError
          ? OFFLINE_LINE
          : `Couldn't save ${cleanName}. Try again.`,
        failure,
      );
    }
  };

  const label = sizeLabel(radiusM);

  return (
    <Screen
      // The map takes drags; a page that scrolls would take them first on Android.
      scroll={false}
      className='gap-4 pt-14'
      footer={
        <Button
          size='full'
          testID='place-next'
          disabled={!cleanName || isSaving || (!isNew && !loaded)}
          loading={isSaving}
          onPress={isNew ? next : save}
        >
          {isNew ? 'Next' : 'Save'}
        </Button>
      }
    >
      <View className='flex-row items-center gap-3'>
        <BackButton onPress={leave} />
        <Text
          accessibilityRole='header'
          numberOfLines={1}
          className='font-title text-foreground flex-1 text-2xl'
        >
          {isNew ? 'Name this place' : `Change ${params.name ?? 'place'}`}
        </Text>
      </View>

      <View className='overflow-hidden rounded-[20px]'>
        <PlaceMap
          testID='place-map'
          center={center}
          radiusM={radiusM}
          height={MAP_HEIGHT}
          onCenterChange={setCenter}
          startZoomedOut={params.noSpot === '1'}
        />
        <View
          pointerEvents='none'
          className='bg-popover absolute top-2.5 right-2.5 left-2.5 rounded-xl px-3 py-1.5'
        >
          <Text className='text-muted-foreground font-sans text-xs'>
            {params.noSpot === '1'
              ? 'Zoom in and move the map to put the pin on the spot.'
              : 'Move the map to put the pin on the spot.'}
          </Text>
        </View>
      </View>

      <View className='gap-2'>
        <Input
          testID='place-name'
          value={name}
          onChangeText={setName}
          placeholder='Name it, like Home'
          maxLength={40}
          accessibilityLabel='Place name'
        />
        <View className='flex-row flex-wrap gap-2'>
          {QUICK_PLACE_NAMES.map((quick) => {
            const isOn = name.trim().toLowerCase() === quick.name.toLowerCase();
            return (
              <Pressable
                key={quick.name}
                accessibilityRole='button'
                accessibilityState={{ selected: isOn }}
                onPress={() => setName(quick.name)}
                className={cn(
                  'h-11 justify-center rounded-full px-4',
                  isOn ? 'bg-secondary' : 'border-border border',
                )}
              >
                <Text
                  className={cn(
                    'font-sans-extrabold text-sm',
                    isOn
                      ? 'text-secondary-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {quick.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className='gap-1'>
        <View className='flex-row items-baseline'>
          <Text className='font-sans-extrabold text-foreground flex-1 text-base'>
            How big is this place?
          </Text>
          <Text className='text-muted-foreground font-sans text-sm'>
            {label
              ? `${label}, ${formatDistance(radiusM, unit)}`
              : formatDistance(radiusM, unit)}
          </Text>
        </View>
        <SizeSlider value={radiusM} unit={unit} onChange={setRadiusM} />
        <Text className='text-muted-foreground font-sans text-[13px]'>
          Tap a size or slide in between. You count as here once you&apos;re
          inside the circle.
        </Text>
      </View>
    </Screen>
  );
}
