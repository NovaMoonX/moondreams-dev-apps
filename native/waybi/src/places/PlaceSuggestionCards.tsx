import { Button } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { MapPin, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import {
  getPointsBetween,
  getRecentPoints,
  isTrackingAvailable,
} from '../../modules/waybi-tracking';
import { onBreak } from '@/data/breakTimes';
import { devPlacesRead } from '@/map/devLook';
import type { CircleMember } from '@/data/sharing';
import { kindsAtSpot } from '@/map/useWhereNames';
import type { VisiblePlace } from '@/places/placeModel';

import {
  areaCells,
  currentStay,
  FIRST_STAY_MS,
  MAX_STAY_GAP_MS,
  newPlaceHere,
  shouldSuggestPlace,
  spotKind,
  stopToKeep,
  type QuietSpan,
  type Spot,
  type TimedSpot,
} from './suggestions';
import {
  loadSuggestionMemory,
  applyPlaceIdeasChoice,
  noteQuiet,
  onSuggestionMemory,
  quietSpans,
  rememberAsked,
  rememberNewPlaceShown,
  rememberNotHere,
  rememberStop,
  type SuggestionMemory,
} from './suggestionsStore';
import { stayPoints } from './stayPoints';
import { useTrialStay } from './trialStay';

// The two quiet place offers on the map (owner, Dec 28), on this phone only and never a notification:
// "You've been here a while" above the people list, and "You're at a new place" for a place someone else in a circle
// made in the last 7 days. The rules are in ./suggestions.ts; what the phone keeps is in ./suggestionsStore.ts.

/** How far back the phone's own kept points are read: one long stay plus the gap a stay may run across. */
/** What place ideas make of the stay going on now. */
type StayAnswer = {
  stayAt: { lat: number; lng: number; points: number } | null;
  waitsForTiles: boolean;
  keep: ReturnType<typeof stopToKeep>;
  answer: ReturnType<typeof shouldSuggestPlace>;
};

const LOOK_BACK_MS = FIRST_STAY_MS + MAX_STAY_GAP_MS + 60 * 60 * 1000;

export type PlaceOffers = {
  stay: { spot: Spot } | null;
  newPlace: {
    key: string;
    lat: number;
    lng: number;
    name: string;
    by: string;
    circle: string;
    daysAgo: number;
  } | null;
  /** Development builds' readout (the map's place-offer-why line): why the stay offer is up or not. */
  why: string;
  addStay: () => void;
  notHere: () => void;
  closeNewPlace: () => void;
};

/** Whether the person is Hidden or on a break in any circle: then nothing they do counts toward a suggestion. */
export const isQuiet = (mine: readonly CircleMember[], now: number) =>
  mine.some((me) => me.level === 'nothing' || onBreak(me.breakUntil, now));

/** Dev readout: where the stay was and the nearest place to it, so "a-place" or "too-soon" says which. */
function devWhere(at: { lat: number; lng: number; points: number } | null, places: readonly VisiblePlace[]) {
  if (!at) return ', no stay';
  const near = places
    .map((p) => ({ p, m: Math.hypot((p.lat - at.lat) * 111320, (p.lng - at.lng) * 111320 * Math.cos((at.lat * Math.PI) / 180)) }))
    .sort((a, b) => a.m - b.m)[0];
  const where = `${at.lat.toFixed(4)},${at.lng.toFixed(4)} from ${at.points} points`;
  return near ? `, stay ${where}, nearest ${near.p.key} ${Math.round(near.m)} meters, radius ${near.p.radiusM} meters` : `, stay ${where}`;
}

/** How many times, 2 s apart, a stay waits for its spot's map data before giving up until the map is opened again. */
const TILES_TRIES = 30;

export function usePlaceOffers(input: {
  uid: string | null;
  inFront: boolean;
  now: number;
  mine: readonly CircleMember[];
  places: readonly VisiblePlace[];
  here: Spot | null;
  /** Who this person blocked; null until read, and nobody's new place is told about before then. */
  blocked: ReadonlySet<string> | null;
  circleName: (cid: string) => string;
}): PlaceOffers {
  const { uid, inFront, now, mine, places, here, blocked, circleName } = input;
  const [memory, setMemory] = useState<SuggestionMemory | null>(null);
  const [version, setVersion] = useState(0);
  // Bumped while a stay waits for its spot's map data, so the offer is decided again once the data is in (the map's
  // clock only moves on a redraw, which can be minutes away; #2022's place-ideas run waited 90 s for nothing).
  const [tilesTry, setTilesTry] = useState(0);
  const quietNow = isQuiet(mine, now);
  // A pretend stay from the debug Details or a screens flow stands in for the phone's own points (./trialStay.ts).
  const trial = useTrialStay();
  // A minute is fine-grained enough for hours-long stays, and keeps this from running on every redraw.
  const minute = Math.floor(now / 60000);
  // The Account switch for place ideas changes the memory while the map may be open.
  const [settingTick, setSettingTick] = useState(0);
  useEffect(() => onSuggestionMemory(() => setSettingTick((v) => v + 1)), []);

  useEffect(() => {
    if (!uid || mine.length === 0) return;
    // An account that turned place ideas off finds them off again after signing in, before anything is kept.
    void applyPlaceIdeasChoice(uid)
      .then(() => noteQuiet(quietNow, Date.now()))
      .then(() => setVersion((v) => v + 1));
  }, [uid, quietNow, mine.length, settingTick]);

  useEffect(() => {
    if (!uid || !inFront) return;
    let stopped = false;
    void loadSuggestionMemory().then((read) => {
      if (!stopped) setMemory({ ...read });
    });
    return () => {
      stopped = true;
    };
  }, [uid, inFront, version, settingTick]);

  // Worked out after the map is drawn, never while it is: reading the phone's points takes a moment (Dec 31, going back
  // to the map was slow every time). The points are read again only once the phone has kept a newer one.
  const [newAnswer, setStayAnswer] = useState<StayAnswer | null>(null);
  const pointsRead = useRef<{ key: string; points: TimedSpot[] } | null>(null);
  // The newest page or pages of the phone's points for the stay going on at `at`; read again only when the phone has
  // kept a point since the last read.
  const readStayPoints = (at: number, quiet: readonly QuietSpan[]): TimedSpot[] => {
    const key = `${getRecentPoints(1)[0]?.atMs ?? 0}:${quiet.length}`;
    const cached = pointsRead.current;
    const points =
      cached && cached.key === key
        ? cached.points
        : stayPoints(
            (limit) => getRecentPoints(limit).map((p) => ({ lat: p.lat, lng: p.lon, at: p.atMs })),
            at - LOOK_BACK_MS,
            at,
            quiet,
          );
    pointsRead.current = { key, points };
    return points.filter((p) => p.at >= at - LOOK_BACK_MS && p.at <= at);
  };
  const compute = (readPoints: (at: number, quiet: readonly QuietSpan[]) => TimedSpot[]): StayAnswer | null => {
    if (!uid || !inFront || !memory || memory.ideasOff || (!isTrackingAvailable && !trial)) return null;
    const at = trial ? Math.max(minute * 60000, trial.points[trial.points.length - 1].at) : minute * 60000;
    const quiet = quietSpans(memory, at);
    const points = trial ? trial.points : readPoints(at, quiet);
    const stay = currentStay(points, quiet);
    const kinds = stay
      ? kindsAtSpot({ lat: stay.spot.lat, lon: stay.spot.lng })
      : null;
    return {
      // For the dev readout only: the stay's spot and how long it ran.
      stayAt: stay ? { lat: stay.spot.lat, lng: stay.spot.lng, points: points.length } : null,
      waitsForTiles: !!stay && kinds === null,
      keep: stopToKeep(stay, new Date(at).getTimezoneOffset()),
      answer: shouldSuggestPlace({
        now: at,
        spots: points,
        places: places.filter((p) => p.isMine || !p.isLeft),
        declinedCells: new Set(memory.declinedCells),
        lastAskedAt: trial ? null : memory.lastAskedAt,
        // Tiles not here yet: wait, rather than ask at what may be a shop.
        kind:
          stay && kinds === null
            ? 'skip'
            : stay && kinds
              ? spotKind(stay.spot, kinds.points, kinds.areas)
              : 'unknown',
        quiet,
        past: trial ? [...memory.stops, ...trial.past] : memory.stops,
        offsetMinutes: new Date(at).getTimezoneOffset(),
      }),
    };
  };
  // Development builds only: 0.1.8's way, every point of the last 17 hours read while the map draws, so a check can
  // time it beside the new way in one build (waybi://dev/look?places=all, .maestro/timing/map-return-seeded.yaml).
  const oldWay = devPlacesRead() === 'all';
  const oldAnswer = useMemo(
    () =>
      oldWay
        ? compute((at) =>
            getPointsBetween(at - LOOK_BACK_MS, at).map((p) => ({ lat: p.lat, lng: p.lon, at: p.atMs })),
          )
        : null,
    [oldWay, uid, inFront, memory, minute, places, trial, tilesTry], // eslint-disable-line react-hooks/exhaustive-deps -- tilesTry reads the map data again
  );
  useEffect(() => {
    if (oldWay) return;
    // After this commit, so the map's first frame never waits for it.
    const timer = setTimeout(() => setStayAnswer(compute(readStayPoints)), 0);
    return () => clearTimeout(timer);
  }, [oldWay, uid, inFront, memory, minute, places, trial, tilesTry]); // eslint-disable-line react-hooks/exhaustive-deps -- tilesTry reads the map data again
  const stayAnswer = oldWay ? oldAnswer : newAnswer;
  const waitsForTiles = stayAnswer?.waitsForTiles === true;
  // Only with the map in front, and 30 tries at most (a minute); the next time the map comes to the front starts over.
  // Each try reads map data already on the phone (kindsAtSpot); fetching it is useWhereNames' job.
  const triesLeft = useRef(TILES_TRIES);
  useEffect(() => {
    if (!inFront) triesLeft.current = TILES_TRIES;
  }, [inFront]);
  useEffect(() => {
    if (!waitsForTiles || !inFront || triesLeft.current <= 0) return undefined;
    const timer = setTimeout(() => {
      triesLeft.current -= 1;
      setTilesTry((n) => n + 1);
    }, 2000);
    return () => clearTimeout(timer);
  }, [waitsForTiles, inFront, tilesTry]);

  const keep = stayAnswer?.keep ?? null;
  useEffect(() => {
    // A pretend stay is never kept as a real one.
    if (keep && !quietNow && !trial) void rememberStop(keep, Date.now());
  }, [keep?.since, keep?.stayedMs, quietNow]); // eslint-disable-line react-hooks/exhaustive-deps

  const fresh =
    uid && memory && !quietNow && blocked !== null
      ? newPlaceHere({
          now,
          me: uid,
          here,
          places: places
            .filter((p) => !p.isMine)
            .map((p) => ({
              key: p.key,
              lat: p.lat,
              lng: p.lng,
              radiusM: p.radiusM,
              createdAt: p.createdAt,
              createdBy: p.createdBy,
            })),
          shownKeys: new Set(memory.shownNewPlaces),
          blocked,
        })
      : null;
  const freshPlace = fresh
    ? (places.find((p) => p.key === fresh.key) ?? null)
    : null;

  // Each card counts as shown the moment it appears (one ask a day; one telling per place). The memory read for this
  // visit to the map isn't read again for that, so the card stays up until it is answered or closed, or the map is
  // left; the next visit reads the new memory and leaves it out.
  const [answered, setAnswered] = useState<string | null>(null);
  const askNow =
    !quietNow && stayAnswer?.answer.ask ? stayAnswer.answer.spot : null;
  const why = quietNow
    ? 'quiet'
    : !stayAnswer
      ? `not read${memory ? '' : ', no memory'}${memory?.ideasOff ? ', place ideas off' : ''}${inFront ? '' : ', not in front'}`
      : stayAnswer.waitsForTiles
        ? `waiting for map data (try ${tilesTry})`
        : stayAnswer.answer.ask
          ? 'ask'
          : `${stayAnswer.answer.why}${devWhere(stayAnswer.stayAt, places)}`;
  const askKey = askNow ? areaCells(askNow)[4] : null;
  const stay = askNow && askKey !== answered ? askNow : null;
  const place = freshPlace && freshPlace.key !== answered ? freshPlace : null;
  useEffect(() => {
    if (askKey) void rememberAsked(Date.now());
  }, [askKey]);
  const placeKey = place?.key ?? null;
  useEffect(() => {
    if (placeKey) void rememberNewPlaceShown(placeKey);
  }, [placeKey]);

  return {
    why: `offer: ${why}`,
    stay: stay ? { spot: stay } : null,
    newPlace: place
      ? {
          key: place.key,
          lat: place.lat,
          lng: place.lng,
          name: place.name,
          by: place.addedByName ?? 'Someone',
          circle: circleName(place.circleIds[0] ?? ''),
          daysAgo: Math.floor((now - place.createdAt) / (24 * 60 * 60 * 1000)),
        }
      : null,
    addStay: () => {
      setAnswered(askKey);
      router.push('/places/add');
    },
    notHere: () => {
      if (!stay) return;
      setAnswered(askKey);
      void rememberNotHere(areaCells(stay), Date.now());
    },
    closeNewPlace: () => setAnswered(placeKey),
  };
}

/** "You've been here a while": the first thing in the people list while it applies. */
export function StayCard({ offers }: { offers: PlaceOffers }) {
  const ink = String(useCSSVariable('--color-primary') ?? '');
  if (!offers.stay) return null;
  return (
    <View
      testID='place-suggestion'
      className='bg-accent my-2 gap-3 rounded-[20px] p-4'
    >
      <View className='flex-row items-start gap-3'>
        <MapPin size={24} color={ink} strokeWidth={2} />
        <View className='min-w-0 flex-1 gap-1'>
          <Text className='font-title text-foreground text-lg'>
            {"You've been here a while"}
          </Text>
          <Text className='text-muted-foreground font-sans text-[15px]'>
            Want to make this spot a place? Only you see this.
          </Text>
        </View>
      </View>
      <View className='flex-row flex-wrap gap-2'>
        <Button
          testID='place-suggestion-add'
          size='sm'
          onPress={offers.addStay}
        >
          Add as a place
        </Button>
        <Button
          testID='place-suggestion-not-here'
          size='sm'
          variant='outline'
          onPress={offers.notHere}
        >
          Not here
        </Button>
      </View>
    </View>
  );
}

const whenLine = (daysAgo: number) =>
  daysAgo <= 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;

/**
 * "You're at a new place": shown once per place, closed with ×. A tap on its words shows the place close up, where
 * places are drawn (places show only from a zoom in, bearings.ts' PLACES_MIN_ZOOM once #2000 is in).
 */
export function NewPlaceCard({ offers, onShow }: { offers: PlaceOffers; onShow: (spot: Spot) => void }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const place = offers.newPlace;
  if (!place) return null;
  return (
    <View
      testID='new-place-card'
      className='bg-popover border-border w-full max-w-[560px] flex-row items-center gap-1 rounded-[20px] border py-2 pr-0.5 pl-4'
    >
      <Pressable
        testID='new-place-card-show'
        accessibilityRole='button'
        accessibilityLabel={`Show ${place.name} on the map`}
        onPress={() => onShow({ lat: place.lat, lng: place.lng })}
        className='min-h-11 min-w-0 flex-1 justify-center active:opacity-80'
      >
        <Text className='font-sans-extrabold text-foreground text-[15px]'>
          {"You're at a new place"}
        </Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>
          {place.by} added <Text className='font-sans-bold'>{place.name}</Text>{' '}
          for {place.circle} {whenLine(place.daysAgo)}.
        </Text>
      </Pressable>
      <Pressable
        testID='new-place-card-close'
        accessibilityRole='button'
        accessibilityLabel={`Close, you're at ${place.name}`}
        onPress={offers.closeNewPlace}
        className='size-12 shrink-0 items-center justify-center active:opacity-80'
      >
        <X size={18} color={muted} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}
