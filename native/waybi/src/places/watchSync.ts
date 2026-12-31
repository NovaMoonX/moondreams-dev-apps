import type { ArrivalsAnswer } from '../arrivals/arrivalsModel';
import type { CirclePlace, OwnPlace } from './placeModel';
import {
  type CircleSharing,
  placesToWatch,
  type WatchedPlace,
} from './watchList';

// Keeps the phone's watched places (#1605) in step with the database: the person's circles, their own places, each
// circle's places, their level and break in each circle, and the places they turned "People can hear when I'm here"
// off for, and their answer to being asked about arrivals. Each change hands the whole list to the phone, and only when the list changed. Plain data in and out, so
// `npm run check:waybi-place-watch` runs it against made-up reads, without Firebase.

export type Stop = () => void;
type Watch<T> = (onValue: (value: T) => void, onError: (error: Error) => void) => Stop;

/** What the person is in this circle, as far as places go: null when they aren't a member (any more). */
export type Membership = { level: CircleSharing['level']; breakUntil: number | null } | null;

export type WatchSources = {
  circleIds: (uid: string) => Watch<string[]>;
  myPlaces: (uid: string) => Watch<OwnPlace[]>;
  quiet: (uid: string) => Watch<Record<string, string[]>>;
  arrivals: (uid: string) => Watch<ArrivalsAnswer>;
  circlePlaces: (cid: string) => Watch<CirclePlace[]>;
  membership: (cid: string, uid: string) => Watch<Membership>;
};

export type SyncTimers = {
  now: () => number;
  setTimeout: (run: () => void, ms: number) => unknown;
  clearTimeout: (timer: unknown) => void;
};

/** The soonest break, among these circles, that ends after `now`, or null. */
export function nextBreakEnd(sharing: CircleSharing[], now: number): number | null {
  const ends = sharing
    .map((circle) => circle.breakUntil)
    .filter((end): end is number => end !== null && end > now);
  return ends.length > 0 ? Math.min(...ends) : null;
}

type Circle = {
  stops: Stop[];
  places: CirclePlace[] | null;
  membership: Membership | undefined;
};

/**
 * Starts watching for `uid` and hands `send` the places to watch once every read has answered (a read that gave up
 * counts as answered, with nothing from it), then again whenever the list changes, and when a break ends. A circle
 * whose level or break isn't known yet hears nothing, so a slow read can only leave a place out, never report to a
 * circle that shouldn't hear.
 */
export function syncWatchedPlaces(
  uid: string,
  sources: WatchSources,
  send: (places: WatchedPlace[]) => void,
  timers: SyncTimers,
): Stop {
  let cids: string[] | null = null;
  let own: OwnPlace[] | null = null;
  let quiet: Record<string, string[]> | null = null;
  let arrivals: ArrivalsAnswer | undefined;
  const circles = new Map<string, Circle>();
  let lastSent: string | null = null;
  let breakTimer: unknown = null;
  let stopped = false;
  let quietFailed = false;

  const update = () => {
    if (stopped) return;
    if (breakTimer !== null) {
      timers.clearTimeout(breakTimer);
      breakTimer = null;
    }
    if (cids === null || own === null || quiet === null || arrivals === undefined) return;
    const all = [...circles.values()];
    if (all.some((c) => c.places === null || c.membership === undefined)) return;
    const now = timers.now();
    const sharing: CircleSharing[] = [...circles.entries()].flatMap(([cid, c]) =>
      c.membership ? [{ cid, level: c.membership.level, breakUntil: c.membership.breakUntil }] : [],
    );
    const byCircle = Object.fromEntries(
      [...circles.entries()].map(([cid, c]) => [cid, c.places ?? []]),
    );
    const allQuiet = (): Record<string, string[]> =>
      Object.fromEntries(
        [...circles.keys()].map((cid) => [
          cid,
          [...(byCircle[cid] ?? []).map((p) => p.pid), ...(own ?? []).map((p) => p.pid)],
        ]),
      );
    const list = placesToWatch({
      uid,
      own,
      byCircle,
      sharing,
      quiet: quietFailed ? allQuiet() : quiet,
      arrivals,
      now,
    });
    const key = JSON.stringify(list);
    if (key !== lastSent) {
      lastSent = key;
      send(list);
    }
    const end = nextBreakEnd(sharing, now);
    if (end !== null) breakTimer = timers.setTimeout(update, Math.min(end - now + 1, 2_000_000_000));
  };

  const startCircle = (cid: string) => {
    const circle: Circle = { stops: [], places: null, membership: undefined };
    circles.set(cid, circle);
    circle.stops.push(
      sources.circlePlaces(cid)(
        (places) => {
          circle.places = places;
          update();
        },
        () => {
          circle.places = [];
          update();
        },
      ),
      sources.membership(cid, uid)(
        (membership) => {
          circle.membership = membership;
          update();
        },
        () => {
          circle.membership = null;
          update();
        },
      ),
    );
  };

  const stopCircle = (cid: string) => {
    circles.get(cid)?.stops.forEach((stop) => stop());
    circles.delete(cid);
  };

  const stops: Stop[] = [
    sources.circleIds(uid)(
      (next) => {
        [...circles.keys()].filter((cid) => !next.includes(cid)).forEach(stopCircle);
        next.filter((cid) => !circles.has(cid)).forEach(startCircle);
        cids = next;
        update();
      },
      () => {
        // Which circles the person is in can't be read: none hears, so only their own places are watched, unheard.
        [...circles.keys()].forEach(stopCircle);
        cids = [];
        update();
      },
    ),
    sources.myPlaces(uid)(
      (places) => {
        own = places;
        update();
      },
      () => {
        own = [];
        update();
      },
    ),
    sources.quiet(uid)(
      (value) => {
        quietFailed = false;
        quiet = value;
        update();
      },
      () => {
        // Can't tell which places are quiet: every place counts as quiet, so none is reported to anyone.
        quietFailed = true;
        quiet = {};
        update();
      },
    ),
    sources.arrivals(uid)(
      (answer) => {
        arrivals = answer;
        update();
      },
      () => {
        // Their answer can't be read: it counts as no, so only a circle on Arrive & leave hears.
        arrivals = null;
        update();
      },
    ),
  ];

  return () => {
    stopped = true;
    if (breakTimer !== null) timers.clearTimeout(breakTimer);
    stops.forEach((stop) => stop());
    [...circles.keys()].forEach(stopCircle);
  };
}
