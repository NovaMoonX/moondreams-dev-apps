// Your own dot follows your phone, not the upload. The map used to draw you from `waybi/live/{uid}`, which the
// phone writes about every 5 minutes while you move, so on Dec 23's drive your own dot sat still for minutes
// (owner). The phone's own latest fix is read on the phone and costs nothing to send. Pure, with type imports only,
// so scripts/checkMySpot.mjs runs it.
import type { LiveSpot } from '../data/spots';

/** The phone's latest accepted fix, as tracking reports it (`TrackingStatus.lastPoint`). */
export type PhoneFix = { atMs: number; lat: number; lon: number; accuracyM: number };

/** How often the map asks tracking for its latest fix while the map is in front. */
export const MY_FIX_POLL_MS = 1_000;

/** Whichever is newer: the spot this phone uploaded, or its own latest fix. */
export function pickMySpot(uploaded: LiveSpot | null, fix: PhoneFix | null): LiveSpot | null {
  if (fix === null) return uploaded;
  if (uploaded !== null && uploaded.atMs >= fix.atMs) return uploaded;
  return { lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM, atMs: fix.atMs, updatedAt: null };
}
