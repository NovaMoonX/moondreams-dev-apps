import { Button, cn, Screen, Sheet } from '@moondreams/native-ui';
import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, Copy, goBack, useAndroidBack } from '@/circles/parts';
import { CircleSwitches } from '@/places/CircleSwitches';
import { Group, PlaceIcon } from '@/places/parts';
import type { VisiblePlace } from '@/places/placeModel';
import { type PlaceCircle, usePlaces } from '@/places/usePlaces';
import { usePutInCircle } from '@/places/usePutInCircle';

// Your places (canvas board "Your places and who hears"): each of the person's own places with the circles that hear
// about it, and a sheet to change which ones. Reached from the **Yours** group on **Places**. The sheet's note about
// someone's alert on a place ("Ash has an alert for when you leave Work") comes with alerts (#1606, #1708).

const FOLD_AT = 3;
/** A fold that would hide this few rows shows them instead. */
const FOLD_HIDES_AT_LEAST = 2;
/** Circle pills shown on a row before the rest fold into "+N". */
const PILLS_AT = 2;

function Pill({ label, isOn }: { label: string; isOn: boolean }) {
  return (
    <View
      className={cn(
        'max-w-[160px] rounded-full px-2.5 py-0.5',
        isOn ? 'bg-secondary' : 'border-border border',
      )}
    >
      <Text
        numberOfLines={1}
        className={cn(
          'font-sans-bold text-xs',
          isOn ? 'text-secondary-foreground' : 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
    </View>
  );
}

function PlaceWithCircles({
  place,
  circles,
  isLast,
  onPress,
}: {
  place: VisiblePlace;
  circles: PlaceCircle[];
  isLast: boolean;
  onPress: () => void;
}) {
  const inCircles = circles.filter((circle) =>
    place.circleIds.includes(circle.cid),
  );
  const names = inCircles.map((circle) => circle.name);
  const shown = inCircles.slice(0, PILLS_AT);
  const more = names.length - shown.length;
  return (
    <Pressable
      testID={`your-place-${place.name}`}
      accessibilityRole='button'
      accessibilityLabel={`${place.name}. ${names.length === 0 ? 'Only you' : `Heard by ${names.join(', ')}`}`}
      accessibilityHint='Opens who hears when you get here or leave'
      onPress={onPress}
      className={cn(
        'border-border min-h-[64px] flex-row items-center gap-3 py-3',
        !isLast && 'border-b',
      )}
    >
      <PlaceIcon kind={place.kind} size={40} />
      <View className='min-w-0 flex-1 gap-1.5'>
        <Text
          numberOfLines={1}
          className='font-sans-extrabold text-foreground text-base'
        >
          {place.name}
        </Text>
        <View className='flex-row flex-wrap gap-1.5'>
          {names.length === 0 ? <Pill label='Only you' isOn={false} /> : null}
          {shown.map((circle) => (
            <Pill key={circle.cid} label={circle.name} isOn />
          ))}
          {more > 0 ? <Pill label={`+${more}`} isOn={false} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function YourPlaces() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const view = usePlaces(uid);
  const { loaded, places, circles, byCircle } = view;
  const putInCircle = usePutInCircle(view, uid);
  const [isOpen, setIsOpen] = useState(false);
  // The sheet's place, kept while it slides closed so its title doesn't go blank.
  const [sheet, setSheet] = useState<{
    key: string;
    name: string;
    isOpen: boolean;
  } | null>(null);
  const close = () =>
    setSheet((now) => (now ? { ...now, isOpen: false } : now));
  const [busy, setBusy] = useState(false);
  const primary = String(useCSSVariable('--color-primary') ?? '');
  useAndroidBack(goBack);

  const mine = places.filter((place) => place.isMine);
  const canFold = mine.length - FOLD_AT >= FOLD_HIDES_AT_LEAST;
  const shown = canFold && !isOpen ? mine.slice(0, FOLD_AT) : mine;
  const hidden = mine.length - shown.length;
  // The sheet follows the place as it changes; a place removed elsewhere closes it.
  const opened = sheet?.isOpen
    ? (mine.find((place) => place.key === sheet.key) ?? null)
    : null;

  return (
    <Screen className='gap-4 pt-14'>
      <BackButton />
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[35px]'
        >
          Your places
        </Text>
        <Text className='text-muted-foreground font-sans text-[15px]'>
          You decide which circles hear about each one.
        </Text>
      </View>

      {!loaded ? (
        <Text className='text-muted-foreground font-sans text-base'>
          Loading your places…
        </Text>
      ) : mine.length === 0 ? (
        <Text className='text-muted-foreground font-sans text-base'>
          <Copy text="You haven't saved a place yet. Add one from **Places**." />
        </Text>
      ) : (
        <Group>
          {shown.map((place, index) => (
            <PlaceWithCircles
              key={place.key}
              place={place}
              circles={circles}
              isLast={index === shown.length - 1 && !canFold}
              onPress={() =>
                setSheet({ key: place.key, name: place.name, isOpen: true })
              }
            />
          ))}
          {canFold ? (
            <Pressable
              accessibilityRole='button'
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setIsOpen((open) => !open)}
              className='min-h-11 flex-row items-center gap-1.5 py-2'
            >
              <Text className='font-sans-bold text-primary text-sm'>
                {isOpen ? 'Show fewer' : `Show ${hidden} more places`}
              </Text>
              <ChevronDown
                size={16}
                color={primary}
                strokeWidth={2.5}
                style={
                  isOpen ? { transform: [{ rotate: '180deg' }] } : undefined
                }
              />
            </Pressable>
          ) : null}
        </Group>
      )}

      <Sheet
        isOpen={opened !== null}
        onClose={close}
        title={opened?.name ?? sheet?.name ?? ''}
        footer={
          <Button testID='your-place-done' size='full' onPress={close}>
            Done
          </Button>
        }
      >
        {opened ? (
          <View className='gap-3 pb-2'>
            <Text className='text-muted-foreground font-sans text-base'>
              Who hears when you get here or leave
            </Text>
            <CircleSwitches
              circles={circles}
              uid={uid}
              placeName={opened.name}
              chosen={opened.circleIds}
              countIn={(cid) => (byCircle[cid] ?? []).length}
              disabled={busy}
              onChange={async (cid, isOn) => {
                setBusy(true);
                try {
                  await putInCircle(opened, cid, isOn);
                } finally {
                  setBusy(false);
                }
              }}
              emptyLine={`Once you're in a circle, you can add **${opened.name}** to it here.`}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
