import {
  Button,
  Input,
  Screen,
  Sheet,
  useBringToTop,
} from '@moondreams/native-ui';
import { router } from 'expo-router';
import {
  ChevronRight,
  LocateFixed,
  Lock,
  Map as MapIcon,
  MapPin,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import {
  PageHeader,
  Copy,
  goBack,
  GroupHeading,
  useAndroidBack,
} from '@/circles/parts';
import { type FoundAddress, searchAddresses, streetAt } from '@/data/places';
import { type LiveSpot, watchLiveSpot } from '@/data/spots';
import { useShowError } from '@/debug/DebugDetails';
import { formatAccuracy } from '@/lib/units';
import { useUnits } from '@/lib/useUnits';
import { Group, PlaceRow, SearchRow } from '@/places/parts';
import {
  MAX_OWN_PLACES,
  addressOf,
  kindForCategory,
  pinAddress,
  placesAt,
  type Spot,
  type VisiblePlace,
} from '@/places/placeModel';
import { type PlaceCircle, usePlaces } from '@/places/usePlaces';

// Adding a place (walkthrough steps 2 to 4): where the person is now first, since it is the quickest, then a search,
// then a pin dropped by hand. Search goes through our server (owner, Dec 21), after three letters and a pause.

const SEARCH_AFTER = 3;
const PAUSE_MS = 350;
/** A spot older than this is still offered, but said to be the last one Waybi has. */
const FRESH_MS = 10 * 60_000;
/** Where a pin starts when Waybi has no spot for the person at all. */
const NO_SPOT: Spot = { lat: 39.5, lng: -98.5 };

const toSpot = (spot: LiveSpot): Spot => ({ lat: spot.lat, lng: spot.lon });

const openEdit = (params: Record<string, string>) =>
  router.push({ pathname: '/places/edit', params: { mode: 'new', ...params } });

const openPlace = (place: VisiblePlace) =>
  router.replace({ pathname: '/places/[key]', params: { key: place.key } });

function useMySpot(uid: string) {
  const showError = useShowError();
  const [spot, setSpot] = useState<LiveSpot | null | undefined>(undefined);
  useEffect(() => {
    if (!uid) return;
    return watchLiveSpot(uid, setSpot, (error) => {
      setSpot(null);
      showError("Couldn't read where you are.", error);
    });
  }, [uid, showError]);
  return spot;
}

/** "Near" what's at the person's spot (`pinAddress`), asked once per spot; null while asking or when nothing has a name. */
function useStreet(spot: Spot | null) {
  const [street, setStreet] = useState<{ key: string; name: string } | null>(
    null,
  );
  const key = spot ? `${spot.lat.toFixed(3)},${spot.lng.toFixed(3)}` : '';
  useEffect(() => {
    if (!spot || key === '') return;
    let current = true;
    streetAt(spot)
      .then((answer) => {
        const first = answer.places[0];
        const line = pinAddress(first);
        if (current && line) setStreet({ key, name: line });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
    // The street is asked again only when the spot moves by about 100 m.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return street?.key === key ? street.name : null;
}

type SearchState =
  | { kind: 'idle' }
  | { kind: 'searching'; query: string }
  | { kind: 'found'; query: string; places: FoundAddress[] }
  | { kind: 'failed'; query: string };

function useAddressSearch(query: string, near: Spot | null): SearchState {
  const showError = useShowError();
  const [state, setState] = useState<SearchState>({ kind: 'idle' });
  // Each kind of failure is told once while the screen is up; the line under the field says it each time.
  const [told] = useState(() => new Set<string>());
  const tell = (kind: string, line: string, error: unknown) => {
    if (told.has(kind)) return;
    told.add(kind);
    showError(line, error);
  };
  const typed = query.trim();
  useEffect(() => {
    if (typed.length < SEARCH_AFTER) return;
    let current = true;
    const timer = setTimeout(() => {
      setState({ kind: 'searching', query: typed });
      searchAddresses(typed, near)
        .then((answer) => {
          if (!current) return;
          if (answer.skipped !== null) {
            setState({ kind: 'failed', query: typed });
            tell(
              answer.skipped,
              "Address search isn't working right now. You can drop a pin instead.",
              new Error(`The search answered with nothing: ${answer.skipped}`),
            );
            return;
          }
          setState({ kind: 'found', query: typed, places: answer.places });
        })
        .catch((error: unknown) => {
          if (!current) return;
          setState({ kind: 'failed', query: typed });
          tell(
            'call',
            "Couldn't search for addresses. Check your connection, or drop a pin instead.",
            error,
          );
        });
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // `near` is rounded to about 11 km on the server, so a small move needn't search again; `tell` only reports.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  if (typed.length < SEARCH_AFTER) return { kind: 'idle' };
  return state.kind !== 'idle' && state.query === typed
    ? state
    : { kind: 'searching', query: typed };
}

/** "Near Maple Avenue, Sample town", or how fresh the spot is when Waybi can't name the street. */
function spotLine(spot: LiveSpot, street: string | null, now: number) {
  const where = street ?? 'Your spot on the map';
  return now - spot.atMs > FRESH_MS
    ? `${where} · the last spot Waybi has`
    : where;
}

function circleName(circles: PlaceCircle[], cid: string) {
  return circles.find((circle) => circle.cid === cid)?.name ?? '';
}

export default function AddPlace() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { places, circles, own, loaded } = usePlaces(uid);
  const live = useMySpot(uid);
  const mySpot = live ? toSpot(live) : null;
  const street = useStreet(mySpot);
  const [query, setQuery] = useState('');
  const search = useAddressSearch(query, mySpot);
  // While the person types, the search field goes to the top of the screen so its answers show above the keyboard;
  // on a short screen (a folded Fold 8, large text) they otherwise sat behind it (#1843).
  const searchSpot = useBringToTop();
  const [typing, setTyping] = useState(false);
  const [here, setHere] = useState<VisiblePlace[] | null>(null);
  const [now] = useState(() => Date.now());
  const unit = useUnits();
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const mutedInk = String(useCSSVariable('--color-muted-foreground') ?? '');
  useAndroidBack(goBack);

  const isFull = loaded && own.length >= MAX_OWN_PLACES;
  const typed = query.trim().toLowerCase();
  const fromCircles = useMemo(
    () =>
      typed.length < SEARCH_AFTER
        ? []
        : places.filter(
            (place) =>
              !place.isMine && place.name.toLowerCase().includes(typed),
          ),
    [places, typed],
  );
  // Once per time the field has focus: when answers first show. After that the page stays where the person puts it,
  // so scrolling up to read or tap something near the top is never pulled back.
  const hasAnswers = search.kind !== 'idle' || fromCircles.length > 0;
  const searching = typing && hasAnswers;
  const broughtUp = useRef(false);
  const { bringToTop } = searchSpot;
  useEffect(() => {
    if (!typing) broughtUp.current = false;
    else if (hasAnswers && !broughtUp.current) {
      broughtUp.current = true;
      bringToTop();
    }
  }, [typing, hasAnswers, bringToTop]);

  const useWhereIAm = () => {
    if (!mySpot || !live) return;
    const inside = placesAt(mySpot, places);
    if (inside.length > 0) {
      setHere(inside);
      return;
    }
    openEdit({
      lat: String(mySpot.lat),
      lng: String(mySpot.lng),
      address: street ?? '',
    });
  };

  const first = here?.[0] ?? null;
  const firstCircle = first?.circleIds[0]
    ? circleName(circles, first.circleIds[0])
    : '';

  return (
    <Screen className='gap-4 pt-3' link={searchSpot.link}>
      <PageHeader title='Add a place' />

      {isFull ? (
        <View className='gap-3'>
          <Text className='text-foreground font-sans text-base'>
            {`You have ${MAX_OWN_PLACES} places, the most Waybi keeps for one person. Remove one to add another.`}
          </Text>
          <Button variant='secondary' size='full' onPress={goBack}>
            See your places
          </Button>
        </View>
      ) : (
        <>
          <View onLayout={searchSpot.onLayout}>
            <SearchRow
              isTyping={typing}
              onCancel={() => {
                setQuery('');
                searchSpot.backToTop();
              }}
              field={
                <Input
                  testID='place-search'
                  value={query}
                  onChangeText={setQuery}
                  placeholder='Search an address or place'
                  returnKeyType='search'
                  autoCorrect={false}
                  accessibilityLabel='Search an address or place'
                  onFocus={() => setTyping(true)}
                  onBlur={() => setTyping(false)}
                />
              }
            />
          </View>

          {fromCircles.length > 0 ? (
            <View className='gap-1.5'>
              <GroupHeading>Already in your circles</GroupHeading>
              <Group>
                {fromCircles.map((place) => (
                  <PlaceRow
                    key={place.key}
                    kind={place.kind}
                    name={place.name}
                    line={`In **${circleName(circles, place.circleIds[0])}**${place.addedByName ? `, added by ${place.addedByName}` : ''}`}
                    onPress={() => openPlace(place)}
                  />
                ))}
              </Group>
            </View>
          ) : null}

          {search.kind === 'failed' ? (
            <Text className='text-muted-foreground font-sans text-sm'>
              <Copy text="Search isn't working right now. You can **Drop a pin on the map** instead." />
            </Text>
          ) : null}
          {search.kind === 'searching' ? (
            <Text className='text-muted-foreground font-sans text-sm'>
              Searching…
            </Text>
          ) : null}
          {search.kind === 'found' ? (
            <View className='gap-1.5' testID='address-results'>
              <GroupHeading>Addresses</GroupHeading>
              {search.places.length === 0 ? (
                <Text className='text-muted-foreground font-sans text-sm'>
                  {`Nothing found for "${search.query}". Try a street and town, or drop a pin.`}
                </Text>
              ) : (
                <Group>
                  {search.places.map((found) => (
                    <PlaceRow
                      key={found.id}
                      kind={kindForCategory(found.category) ?? 'pin'}
                      name={found.name}
                      line={found.detail || ' '}
                      onPress={() =>
                        openEdit({
                          lat: String(found.lat),
                          lng: String(found.lng),
                          name: found.name.slice(0, 40),
                          address: addressOf(found),
                          ...(found.category
                            ? { category: found.category }
                            : {}),
                        })
                      }
                    />
                  ))}
                </Group>
              )}
              <Text className='text-muted-foreground text-center font-sans text-[11px]'>
                Search by Geoapify · © OpenStreetMap
              </Text>
            </View>
          ) : null}

          {/* The other two ways in, as matching rows under the search (owner, Dec 24, the new layout). While a search
              has answers they step aside, so the answers sit right under the field, above the keyboard (#1843);
              Cancel brings them back. */}
          {searching ? null : (
            <View className='gap-1.5'>
              <GroupHeading>Or add it another way</GroupHeading>
              <View className='bg-muted rounded-[20px]'>
                <Pressable
                  testID='use-where-i-am'
                  accessibilityRole='button'
                  disabled={!live || !loaded}
                  onPress={useWhereIAm}
                  className='flex-row items-center gap-3 px-4 py-3.5'
                >
                  <View className='bg-secondary size-10 items-center justify-center rounded-xl'>
                    <LocateFixed size={20} color={ink} strokeWidth={2} />
                  </View>
                  <View className='min-w-0 flex-1'>
                    <Text className='font-sans-extrabold text-foreground text-base'>
                      Use where I am now
                    </Text>
                    <Text
                      numberOfLines={1}
                      className='text-muted-foreground font-sans text-[13px]'
                    >
                      {live
                        ? spotLine(live, street, now)
                        : live === null
                          ? "Waybi doesn't have your spot yet. Search instead."
                          : 'Finding your spot…'}
                    </Text>
                    {live && now - live.atMs <= FRESH_MS ? (
                      <Text className='text-muted-foreground font-sans text-[13px]'>
                        {`Accurate to ${(formatAccuracy(live.accuracyM, unit) ?? '').replace(/^About /, 'about ')}`}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight size={18} color={mutedInk} strokeWidth={2} />
                </Pressable>
                {/* Spacing, not a line, between the two ways in (owner, Dec 25: agents over-suggest dividers). */}
                <Pressable
                  testID='drop-a-pin'
                  accessibilityRole='button'
                  onPress={() => {
                    const start = mySpot ?? NO_SPOT;
                    openEdit({
                      lat: String(start.lat),
                      lng: String(start.lng),
                      ...(mySpot ? {} : { noSpot: '1' }),
                    });
                  }}
                  className='flex-row items-center gap-3 px-4 py-3.5'
                >
                  <View className='bg-secondary size-10 items-center justify-center rounded-xl'>
                    <MapIcon size={20} color={ink} strokeWidth={2} />
                  </View>
                  <View className='min-w-0 flex-1'>
                    <Text className='font-sans-extrabold text-foreground text-base'>
                      Drop a pin on the map
                    </Text>
                    <Text className='text-muted-foreground font-sans text-[13px]'>
                      For a spot with no address
                    </Text>
                  </View>
                  <ChevronRight size={18} color={mutedInk} strokeWidth={2} />
                </Pressable>
              </View>
              <View className='mt-2 flex-row items-center gap-2'>
                <Lock size={14} color={mutedInk} strokeWidth={2} />
                <Text className='text-muted-foreground min-w-0 flex-1 font-sans text-[13px]'>
                  Only you see a new place until you add it to a circle.
                </Text>
              </View>
            </View>
          )}
        </>
      )}

      <Sheet
        isOpen={here !== null}
        onClose={() => setHere(null)}
        footer={
          first ? (
            <View className='gap-2'>
              <Button
                size='full'
                onPress={() => {
                  setHere(null);
                  openPlace(first);
                }}
              >
                {`Open ${first.name}`}
              </Button>
              <Button
                variant='tertiary'
                className='w-full'
                onPress={() => {
                  setHere(null);
                  if (mySpot)
                    openEdit({
                      lat: String(mySpot.lat),
                      lng: String(mySpot.lng),
                      address: street ?? '',
                    });
                }}
              >
                {first.isMine
                  ? 'Save another place here'
                  : 'Save my own place here'}
              </Button>
            </View>
          ) : null
        }
      >
        {first ? (
          <View
            className='flex-row items-center gap-3 pb-1'
            testID='already-here'
          >
            {/* A place's pin, not Pip: Pip is Waybi's mascot and never stands for a person (owner, Dec 25). */}
            <View className='bg-secondary size-14 items-center justify-center rounded-full'>
              <MapPin color={ink} size={28} />
            </View>
            <View className='min-w-0 flex-1 gap-0.5'>
              <Text className='font-title text-foreground text-xl'>
                <Copy
                  text={
                    first.isMine
                      ? `You're at **${first.name}**`
                      : `**${firstCircle}** already has **${first.name}** here`
                  }
                />
              </Text>
              <Text className='text-muted-foreground font-sans text-sm'>
                <Copy
                  text={
                    first.isMine
                      ? "It's one of your places already."
                      : `${first.addedByName ? `Added by ${first.addedByName}. ` : ''}It's under **From ${firstCircle}** in **Places** already, so there's no need to save it again.`
                  }
                />
              </Text>
            </View>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
