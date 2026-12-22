import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useIsFocused, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { type Shows, memberShows } from '@/data/breakTimes';
import { type Freshness, nextChangeAtMs, personFreshness, spotTimeMs } from '@/data/freshness';
import { liveFor } from '@/data/liveFor';
import { watchPatiently } from '@/data/patientWatch';
import {
  type CircleMember,
  type CircleMeta,
  type DirectShare,
  watchCircleMembers,
  watchCircleMeta,
  watchMyCircleIds,
  watchSharesWithMe,
} from '@/data/sharing';
import { type LiveSpot, readLiveSpot, watchLiveSpot, watchServerTimeOffset } from '@/data/spots';
import { useShowError } from '@/debug/DebugDetails';

// What a person's page (src/app/person/[id].tsx) shows of someone: their name, the circle it reads them through, what
// that circle sees of them (`memberShows`, the rules' own order), and their newest spot with how fresh it is. The page
// opens from a circle on the map (`cid`), or from a push with no circle, where the circle that shows the most is used.
// A running one-to-one share to the viewer shows them Live, whatever the circle says. Nothing listens while the page
// is out of sight.

/** A spot is read again this long after a break ends, once the server's own clock has passed the end too. */
const BREAK_GRACE_MS = 5000;
const MIN_WAIT_MS = 1000;
const MAX_WAIT_MS = 60 * 60 * 1000;

/** Which circle to read someone through when none was picked: the one that shows the most of them. */
const RANK: Record<Shows, number> = { live: 0, goLive: 1, spot: 2, places: 3, onBreak: 4, nothing: 5 };

export type PersonCircle = { cid: string; meta: CircleMeta | null; member: CircleMember };

export type PersonView = {
  /** Their circles with the viewer and the one-to-one shares have loaded (or failed), so "not in a circle with you" is
   * known. */
  loaded: boolean;
  /** Their name from the circle shown, else from any other circle of the viewer's they're in; null if none has one. */
  name: string | null;
  circle: PersonCircle | null;
  /** A one-to-one share they're running to the viewer. */
  share: DirectShare | null;
  /** What the viewer sees of them now; a running one-to-one share reads as `live`. */
  shows: Shows | null;
  freshness: Freshness;
  spot: LiveSpot | null;
  /** When the spot was taken, in the server's time. */
  spotMs: number | null;
  loadingSpot: boolean;
  failedSpot: boolean;
  /** Now in the server's time, so ages match `spotMs`. */
  serverNow: number;
};

/** A member's name as the circle stores it from their sign-in; never an email address. */
function nameOf(member: CircleMember | undefined): string | null {
  const name = member?.name?.trim() ?? '';
  return name !== '' && !name.includes('@') ? name : null;
}

/** `waybi/stream/{uid}`: the Live record, rewritten at the Live pace while the person moves. */
const watchStreamSpot = (uid: string, onChange: (spot: LiveSpot | null) => void, onError: (error: Error) => void) =>
  onValue(ref(getDatabase(), `waybi/stream/${uid}`), (snapshot) => onChange(readLiveSpot(snapshot.val())), onError);

/** Whether the page is in front of the person: focused and the app not in the background. */
function useInFront(): boolean {
  const isFocused = useIsFocused();
  const [isOpen, setIsOpen] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setIsOpen(state !== 'background'));
    return () => subscription.remove();
  }, []);
  return isFocused && isOpen;
}

type Read = { spot: LiveSpot | null; failed: Error | null };
type Watch = (uid: string, onChange: (spot: LiveSpot | null) => void, onError: (error: Error) => void) => () => void;

/** One record's spot while `on`, tried again at 2, 5 and 15 seconds when refused (a grant not yet written). */
function useSpotRead(uid: string, on: boolean, watch: Watch): Read | undefined {
  const [read, setRead] = useState<{ key: string; read: Read } | null>(null);
  const key = on ? uid : '';
  useEffect(() => {
    if (key === '') return;
    return watchPatiently<LiveSpot | null>(
      (onChange, onError) => watch(key, onChange, onError),
      (spot) => setRead({ key, read: { spot, failed: null } }),
      (error) => setRead({ key, read: { spot: null, failed: error } }),
    );
  }, [key, watch]);
  return read !== null && read.key === key ? read.read : undefined;
}

export function usePerson(viewer: string | null, id: string, pickedCid: string | null): PersonView {
  const showError = useShowError();
  const inFront = useInFront();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refresh = useCallback(() => setNowMs(Date.now()), []);
  const [offset, setOffset] = useState(0);
  const [cids, setCids] = useState<string[] | null>(null);
  const [metas, setMetas] = useState<Record<string, CircleMeta | null>>({});
  const [members, setMembers] = useState<Record<string, CircleMember[] | 'failed'>>({});
  const [shares, setShares] = useState<DirectShare[] | null>(null);

  // The clock moves on whenever the app comes back to the front or the page is shown again.
  const navigation = useNavigation();
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const stopFocus = navigation.addListener('focus', refresh);
    return () => {
      subscription.remove();
      stopFocus();
    };
  }, [navigation, refresh]);

  useEffect(() => {
    if (!inFront) return;
    return watchServerTimeOffset(setOffset, (error) => showError("Couldn't check the time with Waybi.", error));
  }, [inFront, showError]);

  useEffect(() => {
    if (viewer === null || !inFront) return;
    const stopIds = watchMyCircleIds(
      viewer,
      (ids) => setCids([...ids].sort()),
      (error) => {
        setCids([]);
        showError("Couldn't load your circles.", error);
      },
    );
    const stopShares = watchSharesWithMe(viewer, setShares, (error) => {
      setShares([]);
      showError("Couldn't load who shares with you one to one.", error);
    });
    return () => {
      stopIds();
      stopShares();
    };
  }, [viewer, inFront, showError]);

  const idsKey = cids?.join(',') ?? '';
  useEffect(() => {
    if (idsKey === '' || !inFront) return;
    const stops = idsKey.split(',').flatMap((cid) => [
      watchCircleMeta(
        cid,
        (meta) => setMetas((all) => ({ ...all, [cid]: meta })),
        () => undefined,
      ),
      watchCircleMembers(
        cid,
        (list) => setMembers((all) => ({ ...all, [cid]: list })),
        // A circle just left is refused; the page goes on with the others, and says so if none is left.
        () => setMembers((all) => ({ ...all, [cid]: 'failed' })),
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [idsKey, inFront]);

  const serverNow = nowMs + offset;
  const loaded = cids !== null && cids.every((cid) => cid in members) && shares !== null;

  const found = useMemo(
    (): PersonCircle[] =>
      (cids ?? []).flatMap((cid) => {
        const list = members[cid];
        const member = list === undefined || list === 'failed' ? undefined : list.find((m) => m.uid === id);
        return member ? [{ cid, meta: metas[cid] ?? null, member }] : [];
      }),
    [cids, members, metas, id],
  );
  const circle = useMemo((): PersonCircle | null => {
    const picked = found.find((entry) => entry.cid === pickedCid);
    if (picked) return picked;
    return (
      [...found].sort((a, b) => RANK[memberShows(a.member, serverNow)] - RANK[memberShows(b.member, serverNow)])[0] ??
      null
    );
  }, [found, pickedCid, serverNow]);

  const share = shares?.find((entry) => entry.otherUid === id && entry.until > serverNow) ?? null;
  const circleShows = circle ? memberShows(circle.member, serverNow) : null;
  const shows: Shows | null = share ? 'live' : circleShows;
  const breakUntil = !share && circleShows === 'onBreak' ? (circle?.member.breakUntil ?? null) : null;
  // Just after a break ends the server may not have written the grant back yet, so the spot waits a few seconds.
  const justBack = !share && circle?.member.breakUntil != null && serverNow < circle.member.breakUntil + BREAK_GRACE_MS;
  const readsLive = (shows === 'live' || shows === 'spot') && !justBack;
  const readsStream = (shows === 'live' || shows === 'goLive') && !justBack;
  const latest = useSpotRead(id, readsLive && inFront, watchLiveSpot);
  const stream = useSpotRead(id, readsStream && inFront, watchStreamSpot);

  // The newer of the two records; a refusal is shown only when neither could be read.
  const spots = [latest?.spot, stream?.spot].filter((spot): spot is LiveSpot => spot != null);
  const spot = spots.sort((a, b) => spotTimeMs(b) - spotTimeMs(a))[0] ?? null;
  const wanted = [readsLive ? latest : null, readsStream ? stream : null].filter((read) => read !== null);
  const loadingSpot = wanted.some((read) => read === undefined) && spot === null;
  const failure =
    wanted.length > 0 && spot === null ? (wanted.every((read) => read?.failed) ? wanted[0]?.failed : null) : null;
  const failedSpot = failure != null;
  const reported = useRef(false);
  // The circle shown may hold no name for them while another of the viewer's circles does.
  const name = nameOf(circle?.member) ?? found.map((entry) => nameOf(entry.member)).find((n) => n !== null) ?? null;
  useEffect(() => {
    if (failure == null) {
      reported.current = false;
      return;
    }
    if (reported.current) return;
    reported.current = true;
    showError(`Couldn't load ${name ? `${name}'s` : 'their'} spot.`, failure);
  }, [failure, name, showError]);

  const isLiveLevel = liveFor(circle?.member, share, serverNow);
  const spotMs = spot ? spotTimeMs(spot) : null;
  const seesSpot = shows === 'live' || shows === 'spot' || shows === 'goLive';
  const freshness: Freshness =
    shows === 'onBreak'
      ? 'break'
      : seesSpot
        ? personFreshness({ atMs: spotMs, breakUntil, isLiveLevel }, serverNow)
        : 'none';

  // Redraw at the next moment anything on show changes: the spot's age, a break, a Go Live or a share ending.
  const ends = [
    breakUntil,
    circle?.member.breakUntil != null ? circle.member.breakUntil + BREAK_GRACE_MS : null,
    circle?.member.goLive?.until ?? null,
    share?.until ?? null,
  ].filter((at): at is number => at !== null && at > serverNow);
  const next = Math.min(...ends, spotMs === null ? Infinity : nextChangeAtMs(spotMs, serverNow, { isLiveLevel }));
  const waitMs = Number.isFinite(next) ? next - serverNow : null;
  useEffect(() => {
    if (!inFront || waitMs === null) return;
    const timer = setTimeout(refresh, Math.min(Math.max(waitMs, MIN_WAIT_MS), MAX_WAIT_MS));
    return () => clearTimeout(timer);
  }, [waitMs, inFront, nowMs, refresh]);

  return {
    loaded,
    name,
    circle,
    share,
    shows,
    freshness,
    spot: freshness === 'break' || !seesSpot ? null : spot,
    spotMs: freshness === 'break' || !seesSpot ? null : spotMs,
    loadingSpot: seesSpot && loadingSpot,
    failedSpot: seesSpot && failedSpot,
    serverNow,
  };
}
