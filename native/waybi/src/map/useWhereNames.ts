import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MapRef } from '@maplibre/maplibre-react-native';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { watchPatiently } from '@/data/patientWatch';
import { watchCirclePlaces } from '@/data/places';
import { type CirclePlace } from '@/places/placeModel';
import { useShowError } from '@/debug/DebugDetails';
import { callFunction } from '@/lib/firebase/callable';
import {
  askServerNow,
  cellKey,
  type LatLon,
  type MapFeature,
  mergeNames,
  namesFromFeatures,
  needsServer,
  type WhereNames,
  type WherePlace,
} from '@/map/whereLine';

// Names for where each person is (#1791), for the line under their name on the map's list (src/map/whereLine.ts).
// The map on the phone first: the tiles already carry road, shop, park and town names, read with MapLibre's feature
// query around the person's pin, so nothing leaves the phone. Only where the map names no road or spot is the server
// asked (`searchWaybiPlaces`, Geoapify, a spot rounded to about 110 m), at most once per square of about 110 m, and
// every 30 seconds per person while they move, and only while the map is in front. Both kept in memory for the session.

/** The map's own layers the names are read from (src/app/(tabs)/map.tsx `mapLayers`). */
export const WHERE_LAYERS = { roads: 'where-road', spots: 'where-poi', parks: 'parks', towns: 'where-town' } as const;
/** How far around a pin, in points, the map is asked for roads and spots. */
const QUERY_RADIUS_PT = 36;
/** Lets the camera settle before the map is asked. */
const SETTLE_MS = 1500;

export type WhereAsk = { key: string; spot: LatLon; moving: boolean };

const EMPTY: WhereNames = { road: null, spot: null, town: null };
const fromMap = new Map<string, WhereNames>();
const fromServer = new Map<string, WhereNames | 'asking'>();
const lastAsk = new Map<string, number>();
/** A long drive passes thousands of squares; past this many, the oldest are let go. */
const KEEP_CELLS = 2000;
function keep<T>(cache: Map<string, T>, cell: string, value: T) {
  cache.delete(cell);
  cache.set(cell, value);
  if (cache.size > KEEP_CELLS) cache.delete(cache.keys().next().value as string);
}

type StreetAnswer = { places: { street?: string; town?: string }[]; skipped: string | null };

async function readMap(map: MapRef, spot: LatLon, size: { width: number; height: number }): Promise<WhereNames | null> {
  const [x, y] = await map.project([spot.lon, spot.lat]);
  if (x < 0 || y < 0 || x > size.width || y > size.height) return null;
  const box: [[number, number], [number, number]] = [
    [x - QUERY_RADIUS_PT, y - QUERY_RADIUS_PT],
    [x + QUERY_RADIUS_PT, y + QUERY_RADIUS_PT],
  ];
  const [roads, spots, parks, towns] = await Promise.all([
    map.queryRenderedFeatures(box, { layers: [WHERE_LAYERS.roads] }),
    map.queryRenderedFeatures(box, { layers: [WHERE_LAYERS.spots] }),
    map.queryRenderedFeatures([x, y], { layers: [WHERE_LAYERS.parks] }),
    map.queryRenderedFeatures({ layers: [WHERE_LAYERS.towns] }),
  ]);
  const read = (features: unknown[]) => features as MapFeature[];
  return namesFromFeatures(spot, { roads: read(roads), spots: read(spots), parks: read(parks), towns: read(towns) });
}

async function askServer(spot: LatLon): Promise<WhereNames> {
  const answer = await callFunction<StreetAnswer>('searchWaybiPlaces', { kind: 'street', lat: spot.lat, lng: spot.lon });
  const first = answer.places[0];
  return { road: first?.street ?? null, spot: null, town: first?.town ?? null };
}

/**
 * Names at each spot asked about, by key: null while nothing is known yet. `mapMoved` counts the camera settling, so
 * spots the map couldn't name at one zoom are read again at the next; nothing is asked before the first (the map opens
 * on the whole country, where it names no roads).
 */
export function useWhereNames(
  asks: WhereAsk[],
  map: RefObject<MapRef | null>,
  width: number,
  height: number,
  inFront: boolean,
  mapMoved: number,
): Record<string, WhereNames | null> {
  const [names, setNames] = useState<Record<string, WhereNames | null>>({});
  const asksRef = useRef(asks);
  const mounted = useRef(true);
  useEffect(() => {
    asksRef.current = asks;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const asksKey = asks.map((ask) => `${ask.key}@${cellKey(ask.spot)}${ask.moving ? '~' : ''}`).join(',');

  useEffect(() => {
    if (!inFront || asksKey === '' || mapMoved === 0) return;
    let stopped = false;
    // A server answer lands whenever it comes, even after the spots asked about have moved on: it is read against
    // the latest spots, so it never shows for someone it wasn't about.
    const publish = () => {
      if (!mounted.current) return;
      const next: Record<string, WhereNames | null> = {};
      for (const ask of asksRef.current) {
        const cell = cellKey(ask.spot);
        const mapNames = fromMap.get(cell);
        const server = fromServer.get(cell);
        const serverNames = server === 'asking' ? null : (server ?? null);
        if (mapNames && !needsServer(mapNames)) next[ask.key] = mergeNames(mapNames, serverNames);
        else if (serverNames) next[ask.key] = mergeNames(mapNames ?? EMPTY, serverNames);
        else if (server === 'asking' || mapNames === undefined) next[ask.key] = null;
        else next[ask.key] = mapNames;
      }
      setNames(next);
    };
    const timer = setTimeout(async () => {
      for (const ask of asksRef.current) {
        if (stopped) return;
        const cell = cellKey(ask.spot);
        const known = fromMap.get(cell);
        if (map.current && (known === undefined || needsServer(known))) {
          try {
            const read = await readMap(map.current, ask.spot, { width, height });
            // A spot off screen is left for the server; one on screen with no names is kept, so it isn't asked twice.
            if (read) keep(fromMap, cell, mergeNames(read, known ?? null));
          } catch (error) {
            // The map couldn't be asked (still loading its style): the server is asked instead.
            console.warn('Waybi could not read names from the map', error);
          }
        }
        const mapNames = fromMap.get(cell) ?? EMPTY;
        const now = Date.now();
        const shouldAsk = askServerNow({
          askedCell: fromServer.has(cell),
          moving: ask.moving,
          lastAskMs: lastAsk.get(ask.key) ?? null,
          nowMs: now,
        });
        if (needsServer(mapNames) && shouldAsk) {
          keep(fromServer, cell, 'asking');
          lastAsk.set(ask.key, now);
          askServer(ask.spot)
            .then((found) => keep(fromServer, cell, found))
            .catch((error: unknown) => {
              // No name from the server this time: the line says what it can without one.
              keep(fromServer, cell, EMPTY);
              console.warn('Waybi could not look up a street name', error);
            })
            .finally(publish);
        } else if (!fromMap.has(cell) && !fromServer.has(cell)) {
          // Moving between server lookups, off screen: worded with no names until the next one.
          keep(fromMap, cell, EMPTY);
        }
      }
      publish();
    }, SETTLE_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [asksKey, inFront, mapMoved, map, width, height]);

  return names;
}

/** The places of the circle on show, for "At Home"; an empty list until they're read. */
export function useCirclePlaces(cid: string | null, inFront: boolean): WherePlace[] {
  const showError = useShowError();
  const [places, setPlaces] = useState<{ cid: string; list: WherePlace[] } | null>(null);
  useEffect(() => {
    if (cid === null || !inFront) return;
    // Patient, as the map's other circle reads are: leaving a circle, being taken out of it or deleting the account
    // refuses its places a moment before the list of circles drops it, and that change stops this watch before anyone
    // is told. A refusal that lasts through the waits, in a circle that's still theirs, still shows.
    return watchPatiently<CirclePlace[]>(
      (onValue, onError) => watchCirclePlaces(cid, onValue, onError),
      (list) => setPlaces({ cid, list }),
      (error) => showError("Couldn't load this circle's places.", error),
    );
  }, [cid, inFront, showError]);
  return places !== null && places.cid === cid ? places.list : [];
}

const HINT_KEY = 'waybi:map-hint-seen';
let hintSeen: boolean | null = null;

/**
 * Whether to show the one-time "tap someone" hint: on this phone's first visit to a map with someone on it, then never
 * again. It stays up for the rest of that visit once shown.
 */
export function useFirstMapHint(hasSomeone: boolean): boolean {
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    if (!hasSomeone || showing || hintSeen === true) return;
    let stopped = false;
    const show = () => {
      if (stopped) return;
      hintSeen = true;
      setShowing(true);
      AsyncStorage.setItem(HINT_KEY, 'true').catch((error) => {
        // The hint shows once more next time; nothing else depends on it.
        console.warn('Waybi could not remember that the map hint was shown', error);
      });
    };
    if (hintSeen === false) show();
    else
      AsyncStorage.getItem(HINT_KEY)
        .then((value) => {
          hintSeen = value === 'true';
          if (!hintSeen) show();
        })
        .catch((error) => {
          // Unreadable storage skips the hint: it is only a hint.
          console.warn('Waybi could not read whether the map hint was shown', error);
          hintSeen = true;
        });
    return () => {
      stopped = true;
    };
  }, [hasSomeone, showing]);
  return showing;
}
