import { useEffect, useMemo, useState } from 'react';

import { callFunction } from '@/lib/firebase/callable';
import type { LatLon } from '@/map/whereLine';

import { type NamedPlace, placeFor, type ShownEntry } from './dayRows';

/** The square of about 110 m a stop's street is asked and kept for. */
const cellKey = ({ lat, lon }: LatLon) => `${Math.round(lat / 0.001)}:${Math.round(lon / 0.001)}`;

// The street a day's stop is near when no saved place names it (owner, Dec 29: "Near Halsey Street"), for the day
// rows (dayRows `streetAt`). Asked of the server's street lookup (`searchWaybiPlaces`, Geoapify, a spot rounded to
// about 110 m, inside the server's daily caps), the same one the map's line uses, once per square of about 110 m, kept
// in memory for the session, and only for stops no saved place names. Nothing is saved.

/** The most squares one day view asks about; a day with more unnamed stops shows the rest as Unnamed spot. */
export const STREETS_PER_DAY = 12;

type StreetAnswer = { places: { street?: string }[]; skipped: string | null };

const known = new Map<string, string | null>();
const asking = new Set<string>();

/** The squares of a day's stops that no saved place names, in the day's order, at most STREETS_PER_DAY. */
export function unnamedStopCells(
  entries: readonly ShownEntry[],
  places: NamedPlace[],
): { key: string; spot: LatLon }[] {
  const seen = new Set<string>();
  const out: { key: string; spot: LatLon }[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'stop' || placeFor(entry, places) !== null) continue;
    const spot = { lat: entry.lat, lon: entry.lon };
    const key = cellKey(spot);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, spot });
    if (out.length >= STREETS_PER_DAY) break;
  }
  return out;
}

/** A lookup for dayRows' `streetAt`: the street each unnamed stop is near, once the server has named it. */
export function useStopStreets(
  entries: readonly ShownEntry[] | null,
  places: NamedPlace[],
): (stop: LatLon) => string | null {
  const [version, setVersion] = useState(0);
  const cells = useMemo(
    () => (entries ? unnamedStopCells(entries, places) : []),
    [entries, places],
  );
  useEffect(() => {
    let live = true;
    const todo = cells.filter(({ key }) => !known.has(key) && !asking.has(key));
    if (todo.length === 0) return;
    // One at a time: a day has a handful of stops, and the server's caps count each ask.
    (async () => {
      for (const { key, spot } of todo) {
        asking.add(key);
        try {
          const answer = await callFunction<StreetAnswer>('searchWaybiPlaces', {
            kind: 'street',
            lat: spot.lat,
            lng: spot.lon,
          });
          // A capped or failed lookup isn't kept, so a later view can ask again.
          if (answer.skipped === null)
            known.set(key, answer.places[0]?.street?.trim() || null);
        } catch {
          // No street: the stop stays Unnamed spot. Not an error to show; the day itself is fine.
        } finally {
          asking.delete(key);
        }
        if (live) setVersion((v) => v + 1);
      }
    })();
    return () => {
      live = false;
    };
  }, [cells]);
  // `version` changes the function, so the rows are worked out again once a street comes in.
  return useMemo(() => {
    void version;
    return (stop: LatLon) => known.get(cellKey(stop)) ?? null;
  }, [version]);
}
