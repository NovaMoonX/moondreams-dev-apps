import { Button, cn, Input, Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { Copy, GroupHeading } from '@/circles/parts';
import { Pip } from '@/onboarding/Pip';
import { circlesLine, Group, PlaceRow } from '@/places/parts';
import type { VisiblePlace } from '@/places/placeModel';
import { type PlaceCircle, usePlaces } from '@/places/usePlaces';

// Places (canvas boards "Places and alerts" and "Your places", walkthrough step 1): the person's own places first,
// then one group for each circle's places, each folded after a few rows. Built for about 5 circles of 8 places, so a
// search and a chip for each circle appear once there's more than a screenful.

const FOLD_AT = 3;
const SEARCH_FROM = 7;

type Filter = 'all' | 'mine' | string;

/** The line under a place: who it's for when it's yours, who added it when it isn't. */
function placeLine(place: VisiblePlace, circles: PlaceCircle[]): string {
  const names = place.circleIds.flatMap((cid) => {
    const name = circles.find((circle) => circle.cid === cid)?.name;
    return name ? [name] : [];
  });
  if (place.isMine)
    return names.length === 0 ? 'Only you' : `In ${circlesLine(names)}`;
  const by = place.addedByName
    ? `Added by ${place.addedByName}`
    : 'Added by someone who left';
  return names.length > 1 ? `${by} · In ${circlesLine(names)}` : by;
}

const openPlace = (place: VisiblePlace) =>
  router.push({ pathname: '/places/[key]', params: { key: place.key } });

function Section({
  title,
  places,
  circles,
  testID,
}: {
  title: string;
  places: VisiblePlace[];
  circles: PlaceCircle[];
  testID: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const shown = isOpen ? places : places.slice(0, FOLD_AT);
  const hidden = places.length - shown.length;
  return (
    <View className='gap-1.5' testID={testID}>
      <View className='flex-row items-center gap-2'>
        <GroupHeading>{title}</GroupHeading>
        <Text className='font-sans-bold text-muted-foreground border-border mt-2 rounded-full border px-2 text-xs'>
          {places.length}
        </Text>
      </View>
      <Group>
        {shown.map((place, index) => (
          <PlaceRow
            key={place.key}
            testID={`place-${place.name}`}
            kind={place.kind}
            name={place.name}
            line={placeLine(place, circles)}
            isLast={index === shown.length - 1}
            onPress={() => openPlace(place)}
          />
        ))}
      </Group>
      {hidden > 0 ? (
        <Pressable
          accessibilityRole='button'
          onPress={() => setIsOpen(true)}
          hitSlop={8}
          className='self-start py-1 pl-1'
        >
          <Text className='font-sans-bold text-primary text-sm'>
            {`Show ${hidden} more ${hidden === 1 ? 'place' : 'places'}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  isOn,
  onPress,
}: {
  label: string;
  isOn: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ selected: isOn }}
      onPress={onPress}
      className={cn(
        'h-9 justify-center rounded-full px-3.5',
        isOn ? 'bg-secondary' : 'border-border border',
      )}
    >
      <Text
        numberOfLines={1}
        className={cn(
          'font-sans-extrabold text-sm',
          isOn ? 'text-secondary-foreground' : 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function Places() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { loaded, places, circles } = usePlaces(uid);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const onPrimary = String(useCSSVariable('--color-primary-foreground') ?? '');

  const matching = useMemo(() => {
    const words = query.trim().toLowerCase();
    return words === ''
      ? places
      : places.filter((place) => place.name.toLowerCase().includes(words));
  }, [places, query]);
  const mine = matching.filter((place) => place.isMine);
  // A circle's group holds the places shared there that aren't yours; one in two circles sits under the first.
  const groups = circles.map((circle) => ({
    circle,
    places: matching.filter(
      (place) =>
        !place.isMine &&
        circles.find((each) => place.circleIds.includes(each.cid))?.cid ===
          circle.cid,
    ),
  }));
  const isEmpty = loaded && places.length === 0;

  return (
    <Screen
      inTabs
      className='gap-4 pt-6'
      footer={
        isEmpty ? null : (
          <Button size='full' onPress={() => router.push('/places/add')}>
            Add a place
          </Button>
        )
      }
    >
      <View className='flex-row items-start'>
        <View className='flex-1 gap-0.5'>
          <Text
            accessibilityRole='header'
            className='font-title text-foreground text-3xl'
          >
            Places
          </Text>
          <Text className='text-muted-foreground font-sans text-base'>
            Spots your circles care about
          </Text>
        </View>
        <Pressable
          testID='add-place'
          accessibilityRole='button'
          accessibilityLabel='Add a place'
          onPress={() => router.push('/places/add')}
          className='bg-primary size-11 items-center justify-center rounded-full'
        >
          <Plus size={22} color={onPrimary} strokeWidth={2.5} />
        </Pressable>
      </View>

      {places.length >= SEARCH_FROM ? (
        <View className='gap-2.5'>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder='Search your places'
            returnKeyType='search'
            accessibilityLabel='Search your places'
          />
          <View className='flex-row flex-wrap gap-2'>
            <Chip
              label='All'
              isOn={filter === 'all'}
              onPress={() => setFilter('all')}
            />
            <Chip
              label='Yours'
              isOn={filter === 'mine'}
              onPress={() => setFilter('mine')}
            />
            {circles.map((circle) => (
              <Chip
                key={circle.cid}
                label={circle.name}
                isOn={filter === circle.cid}
                onPress={() => setFilter(circle.cid)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {isEmpty ? (
        <View className='items-center gap-4 pt-6' testID='places-empty'>
          <View className='bg-dusk size-24 items-center justify-center rounded-full'>
            <Pip size={72} />
          </View>
          <Text className='text-foreground text-center font-sans text-base'>
            <Copy text='Save places like **Home** and **School**. Nobody sees one until you add it to a circle, and then people there can choose to hear when someone gets there or leaves.' />
          </Text>
          <Button size='full' onPress={() => router.push('/places/add')}>
            Add a place
          </Button>
        </View>
      ) : null}

      {(filter === 'all' || filter === 'mine') && mine.length > 0 ? (
        <Section
          title='Yours'
          places={mine}
          circles={circles}
          testID='places-yours'
        />
      ) : null}
      {groups
        .filter(
          ({ circle, places: list }) =>
            list.length > 0 && (filter === 'all' || filter === circle.cid),
        )
        .map(({ circle, places: list }) => (
          <Section
            key={circle.cid}
            title={`From ${circle.name}`}
            places={list}
            circles={circles}
            testID={`places-from-${circle.name}`}
          />
        ))}
      {loaded && places.length > 0 && matching.length === 0 ? (
        <Text className='text-muted-foreground font-sans text-base'>
          {`No place called "${query.trim()}".`}
        </Text>
      ) : null}
    </Screen>
  );
}
