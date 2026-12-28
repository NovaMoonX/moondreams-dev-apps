import AsyncStorage from '@react-native-async-storage/async-storage';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { useEffect, useRef, useState } from 'react';

import { watchPatiently } from '@/data/patientWatch';
import { watchCirclePlaces } from '@/data/places';
import { type CirclePlace } from '@/places/placeModel';
import { useShowError } from '@/debug/DebugDetails';
import {
  kindsAround,
  type LatLon,
  type MapFeature,
  NAME_ZOOM,
  namesFromTiles,
  type TileFeatures,
  type TileId,
  tileAt,
  tileKey,
  tilesFor,
  TOWN_ZOOM,
  type WhereNames,
  type WherePlace,
} from '@/map/whereLine';

// Names for where each person is (#1791), for the line under their name on the map's list (src/map/whereLine.ts).
// They come from the map data around each person's spot at one fixed zoom (src/map/whereLine.ts, `tilesFor`), so the same spot
// gets the same name on every phone, at every zoom and screen size. The phone fetches those tiles from the map
// service itself, the same tiles the map draws, and nothing about the spot goes to our server or to Geoapify. Each
// tile is fetched once per session, only for people the viewer can see where they are, and only while the map is in
// front; a pin moving inside a tile fetches nothing. With no signal the line says only how far away they are (or "Their spot is on the map") and
// fills in once the tile comes; it never shows a stand-in name that changes later.

/** The map's tiles (the same source as the map's style, src/app/(tabs)/map.tsx). */
export const MAP_TILES_URL = 'https://tiles.openfreemap.org/planet';
/** A tile that failed (no signal) is tried again after this long. */
const RETRY_MS = 30 * 1000;

export type WhereAsk = { key: string; spot: LatLon; moving: boolean };

const tiles = new Map<string, TileFeatures>();
const fetching = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
/** A long drive passes many tiles; past this many, the oldest are let go. */
const KEEP_TILES = 200;
let template: Promise<string> | null = null;

/** The tile address pattern, from the map service's own description (its version changes). */
function tileTemplate(): Promise<string> {
  template ??= fetch(MAP_TILES_URL)
    .then((response) => response.json() as Promise<{ tiles?: string[] }>)
    .then((json) => {
      const first = json.tiles?.[0];
      if (!first) throw new Error('The map service listed no tiles');
      return first;
    })
    .catch((error: unknown) => {
      template = null;
      throw error;
    });
  return template;
}

const LAYERS = { roads: 'transportation_name', spots: 'poi', parks: 'park', places: 'place' } as const;

function readTile(buffer: ArrayBuffer, id: TileId): TileFeatures {
  const tile = new VectorTile(new PbfReader(new Uint8Array(buffer)));
  const read = (name: string): MapFeature[] => {
    const layer = tile.layers[name];
    if (!layer) return [];
    const out: MapFeature[] = [];
    for (let i = 0; i < layer.length; i += 1) out.push(layer.feature(i).toGeoJSON(id.x, id.y, id.z) as MapFeature);
    return out;
  };
  const named = (name: string) =>
    read(name).map((f) => ({ ...f, properties: { ...(f.properties ?? {}), layerName: name } }));
  return {
    roads: read(LAYERS.roads),
    spots: read(LAYERS.spots),
    parks: read(LAYERS.parks),
    places: read(LAYERS.places),
    areas: [...named('landuse'), ...named('aeroway')],
  };
}

/** Fetches a tile unless it's here, on its way, or failed less than RETRY_MS ago. */
function fetchTile(id: TileId): Promise<void> {
  const key = tileKey(id);
  if (tiles.has(key)) return Promise.resolve();
  const onTheWay = fetching.get(key);
  if (onTheWay) return onTheWay;
  const failed = failedAt.get(key);
  if (failed !== undefined && Date.now() - failed < RETRY_MS) return Promise.resolve();
  const job = tileTemplate()
    .then((pattern) =>
      fetch(pattern.replace('{z}', String(id.z)).replace('{x}', String(id.x)).replace('{y}', String(id.y))),
    )
    .then((response) => {
      if (!response.ok) throw new Error(`The map service answered ${response.status}`);
      return response.arrayBuffer();
    })
    .then((buffer) => {
      tiles.set(key, readTile(buffer, id));
      failedAt.delete(key);
      if (tiles.size > KEEP_TILES) tiles.delete(tiles.keys().next().value as string);
    })
    .catch((error: unknown) => {
      failedAt.set(key, Date.now());
      console.warn('Waybi could not read the map around a spot', error);
    })
    .finally(() => fetching.delete(key));
  fetching.set(key, job);
  return job;
}

/** Names at a spot from the tiles here, or null while any of them is missing. */
function namesNow(spot: LatLon): WhereNames | null {
  const near = tilesFor(spot).map((id) => tiles.get(tileKey(id)));
  if (near.some((tile) => tile === undefined)) return null;
  const nameTiles = near as TileFeatures[];
  const hasTown = nameTiles.some((tile) =>
    tile.places.some((f) => ['city', 'town', 'village', 'hamlet'].includes(String(f.properties?.class ?? ''))),
  );
  if (hasTown) return namesFromTiles(spot, nameTiles, null);
  const townTile = tiles.get(tileKey(tileAt(spot, TOWN_ZOOM)));
  if (townTile === undefined) return null;
  return namesFromTiles(spot, nameTiles, townTile);
}

/**
 * What the map says is at a spot, from tiles already on the phone (the viewer's own spot is always asked for names,
 * so its tiles come with the map): null while any is missing. For place suggestions only; nothing is fetched here.
 */
export function kindsAtSpot(spot: LatLon) {
  const near = tilesFor(spot).map((id) => tiles.get(tileKey(id)));
  if (near.some((tile) => tile === undefined)) return null;
  return kindsAround(spot, near as TileFeatures[]);
}

/** The tiles a spot still needs: its own at NAME_ZOOM, then the town tile only if those name no town. */
function missingFor(spot: LatLon): TileId[] {
  const nameTiles = tilesFor(spot, NAME_ZOOM);
  const missing = nameTiles.filter((id) => !tiles.has(tileKey(id)));
  if (missing.length > 0) return missing;
  return namesNow(spot) === null ? [tileAt(spot, TOWN_ZOOM)] : [];
}

/** Names at each spot asked about, by key: null while its map data is on its way. */
export function useWhereNames(asks: WhereAsk[], inFront: boolean): Record<string, WhereNames | null> {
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
  // A pin moving inside its tiles changes only the names, worked out again from tiles already here.
  const asksKey = asks
    .map((ask) => `${ask.key}@${ask.spot.lat.toFixed(5)},${ask.spot.lon.toFixed(5)}`)
    .join(',');

  useEffect(() => {
    if (!inFront || asksKey === '') return;
    let stopped = false;
    const publish = () => {
      if (stopped || !mounted.current) return;
      const next: Record<string, WhereNames | null> = {};
      for (const ask of asksRef.current) next[ask.key] = namesNow(ask.spot);
      setNames(next);
    };
    const load = async () => {
      for (let round = 0; round < 2 && !stopped; round += 1) {
        const wanted = new Map<string, TileId>();
        for (const ask of asksRef.current) for (const id of missingFor(ask.spot)) wanted.set(tileKey(id), id);
        if (wanted.size === 0) break;
        await Promise.all([...wanted.values()].map(fetchTile));
      }
      publish();
    };
    publish();
    void load();
    // Without signal a tile fails; it's tried again while the map stays in front.
    const retry = setInterval(() => void load(), RETRY_MS);
    return () => {
      stopped = true;
      clearInterval(retry);
    };
  }, [asksKey, inFront]);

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

/**
 * Development builds only (the map-zooms screens flow): whether the map service hands over the map's data under a
 * spot at a zoom, with at least one feature in it. The map engine can't be asked what it drew (it once closed Waybi,
 * scripts/checkMapNeverAsked.mjs), so "tiles drawn" asks the service the map reads from instead.
 */
export async function mapDataAt(spot: LatLon, zoom: number): Promise<boolean> {
  const id = tileAt(spot, Math.max(0, Math.min(14, Math.floor(zoom))));
  try {
    const pattern = await tileTemplate();
    const response = await fetch(
      pattern.replace('{z}', String(id.z)).replace('{x}', String(id.x)).replace('{y}', String(id.y)),
    );
    if (!response.ok) return false;
    const tile = new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer())));
    return Object.values(tile.layers).some((layer) => layer.length > 0);
  } catch {
    return false;
  }
}
