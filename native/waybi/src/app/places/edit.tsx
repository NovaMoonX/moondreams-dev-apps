import {
  Button,
  cn,
  Input,
  Screen,
  ScrollFade,
  useActionModal,
  useScrollFade,
  useToast,
} from '@moondreams/native-ui';
import { hasBlockedWord, NOT_ALLOWED_NAME } from '@shared/waybi/words';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';

import { useAuth } from '@/auth/AuthProvider';
import { goBack, PageHeader, useAndroidBack } from '@/circles/parts';
import { memberName, OFFLINE_LINE, OfflineError } from '@/data/circles';
import {
  changeLeftPlace,
  newPlaceId,
  savePlace,
  streetAt,
} from '@/data/places';
import { useShowError } from '@/debug/DebugDetails';
import { formatDistance } from '@/lib/units';
import { useUnits } from '@/lib/useUnits';
import { KindRow, KindSheet } from '@/places/KindPicker';
import { PlaceMap } from '@/places/PlaceMap';
import {
  cleanPlaceName,
  defaultRadius,
  distanceM,
  kindWhileNaming,
  pinAddress,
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
  /** What kind of place the address search found (`commercial.supermarket`), for its picture. */
  category?: string;
  /** The place's address so far: what the search found, or the street a pin is near. */
  address?: string;
  /** A new place where someone else is now: them, and the one circle it goes in (`circles` isn't asked then). */
  forUid?: string;
  forCid?: string;
  /** Waybi had no spot for the person, so the pin starts on a map of the whole country. */
  noSpot?: string;
};

const MAP_HEIGHT = 240;
/** With large text or a short screen the map gives up some height, so the name and size still fit above Next. */
const MAP_HEIGHT_SMALL = 140;
/** At large text the hint sits under the map instead of on it, so the map can be shorter still and keep the labels in view. */
const MAP_HEIGHT_LARGE_TEXT = 112;

/** An address stays with a pin moved this little; a pin moved further gets the street it's near instead. */
const ADDRESS_HOLDS_M = 75;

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
  const unit = useUnits();
  const startRadius = Number(params.radiusM) || defaultRadius(unit);
  const [radiusM, setRadiusM] = useState(startRadius);
  const [isSaving, setIsSaving] = useState(false);
  // The icon the person picked here, if any; until then it follows the name (kindWhileNaming).
  const [picked, setPicked] = useState<PlaceKind | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  // A new place's id is made once for the whole flow, so a save that's retried after timing out rewrites the same
  // place instead of making a second one.
  const [newPid] = useState(newPlaceId);
  const isNew = params.mode === 'new';
  const cleanName = cleanPlaceName(name);
  const kind = kindWhileNaming({
    picked,
    savedKind: isNew || !params.kind ? undefined : asKind(params.kind),
    savedName: isNew ? undefined : params.name,
    name,
    category: params.category,
  });
  const isUnkind = hasBlockedWord(name);
  const isChanged =
    center.lat !== start.lat ||
    center.lng !== start.lng ||
    name !== (params.name ?? '') ||
    (picked !== null && picked !== asKind(params.kind)) ||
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

  // The address goes with the place to everyone who sees it, so it has to match where the pin ends up.
  const addressNow = async (): Promise<string> => {
    const startAddress = params.address ?? '';
    const isNear = distanceM(start, center) <= ADDRESS_HOLDS_M;
    if (startAddress && isNear) return startAddress;
    try {
      const answer = await streetAt(center);
      return pinAddress(answer.places[0]);
    } catch {
      return isNear ? startAddress : '';
    }
  };

  const fields = (address: string) => ({
    name: cleanName ?? '',
    kind,
    lat: center.lat,
    lng: center.lng,
    radiusM,
    address,
  });

  const next = async () => {
    setIsSaving(true);
    const address = await addressNow();
    setIsSaving(false);
    const place = {
      pid: newPid,
      name: cleanName ?? '',
      kind,
      lat: String(center.lat),
      lng: String(center.lng),
      radiusM: String(radiusM),
      address,
    };
    if (params.forUid && params.forCid)
      router.push({
        pathname: '/places/from-spot',
        params: { ...place, uid: params.forUid, cid: params.forCid },
      });
    else router.push({ pathname: '/places/circles', params: place });
  };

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
      const address = await addressNow();
      if (params.mode === 'left' && params.cid) {
        await changeLeftPlace(uid, params.cid, params.pid, fields(address));
      } else {
        await savePlace({
          uid,
          pid: params.pid,
          fields: fields(address),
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
  // At the OnePlus 12's largest text (1.3) the size labels sat under Next with no way to scroll to them (Dec 25).
  const { height, fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.15;
  const mapHeight = largeText
    ? MAP_HEIGHT_LARGE_TEXT
    : height < 720
      ? MAP_HEIGHT_SMALL
      : MAP_HEIGHT;
  const hint =
    params.noSpot === '1'
      ? 'Zoom in and move the map to put the pin on the spot.'
      : 'Move the map to put the pin on the spot.';
  // While the keyboard is open the map folds away, so the name field and its chips have room above Next (on a
  // 792 dp tall phone the part under the map was left 0 to 40 dp). It folds, not unmounts, so it keeps its pin and zoom.
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const { fade, scrollProps } = useScrollFade();

  return (
    <Screen
      // The map takes drags; a page that scrolls would take them first on Android.
      scroll={false}
      className='gap-4 pt-3'
      footer={
        <Button
          size='full'
          testID='place-next'
          disabled={!cleanName || isUnkind || isSaving || (!isNew && !loaded)}
          loading={isSaving}
          onPress={isNew ? next : save}
        >
          {isNew ? 'Next' : 'Save'}
        </Button>
      }
    >
      <PageHeader
        title={isNew ? 'Name this place' : `Change ${params.name ?? 'place'}`}
        onBack={leave}
      />

      <View
        testID='place-map-fold'
        style={keyboardOpen ? styles.folded : undefined}
      >
        <View className='overflow-hidden rounded-[20px]'>
          <PlaceMap
            testID='place-map'
            center={center}
            radiusM={radiusM}
            height={mapHeight}
            onCenterChange={setCenter}
            startZoomedOut={params.noSpot === '1'}
            kind={kind}
          />
          {largeText ? null : (
            <View
              pointerEvents='none'
              className='bg-popover absolute top-2.5 right-2.5 left-2.5 rounded-xl px-3 py-1.5'
            >
              <Text className='text-muted-foreground font-sans text-xs'>
                {hint}
              </Text>
            </View>
          )}
        </View>
        {/* At large text the hint wraps and covered the pin on the shorter map, so it sits under the map instead. */}
        {largeText ? (
          <Text className='text-muted-foreground pt-1.5 font-sans text-xs'>
            {hint}
          </Text>
        ) : null}
      </View>

      {/* Only the part under the map scrolls, so a drag on the map still moves the pin. */}
      <View className='flex-1'>
        <ScrollView
          className='flex-1'
          contentContainerClassName='gap-4'
          keyboardShouldPersistTaps='handled'
          {...scrollProps}
        >
          <View className='gap-2'>
            <Input
              testID='place-name'
              value={name}
              onChangeText={setName}
              placeholder='Name it, like Home'
              maxLength={40}
              accessibilityLabel='Place name'
              errorMessage={isUnkind ? NOT_ALLOWED_NAME : undefined}
            />
            <View className='flex-row flex-wrap gap-2'>
              {QUICK_PLACE_NAMES.map((quick) => {
                const isOn =
                  name.trim().toLowerCase() === quick.name.toLowerCase();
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

          <KindRow kind={kind} onChange={() => setIsPicking(true)} />

          <View className='gap-1'>
            {/* The size goes under the heading when both don't fit on one line, with a gap when they do (Dec 30: at the
                largest text they touched, "How big is this place?Block, 500 ft"). */}
            <View className='flex-row flex-wrap items-baseline justify-between gap-x-3'>
              <Text className='font-sans-extrabold text-foreground text-base'>
                How big is this place?
              </Text>
              <Text className='text-muted-foreground font-sans text-sm'>
                {label
                  ? `${label}, ${formatDistance(radiusM, unit) ?? ''}`
                  : (formatDistance(radiusM, unit) ?? '')}
              </Text>
            </View>
            {/* No hint under it: the size's name above and the ring on the map show what it does (owner: no helper text
                for what the screen already shows; the hint was cut on the folded Fold, Dec 28). */}
            <SizeSlider value={radiusM} unit={unit} onChange={setRadiusM} />
          </View>
        </ScrollView>
        <ScrollFade fade={fade} />
      </View>
      <KindSheet
        isOpen={isPicking}
        kind={kind}
        onPick={(each) => {
          setPicked(each);
          setIsPicking(false);
        }}
        onClose={() => setIsPicking(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  folded: { height: 0, overflow: 'hidden' },
});
