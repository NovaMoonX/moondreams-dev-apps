// What the alerts screens show and write, with no Firebase here, so `npm run alerts:check` runs it with plain Node.
// `src/data/alerts.ts` reads and writes the database with it.
//
// Under the database rules a viewer reads only their own `waybi/alertsFor/{viewer}`, the circles they're in (each
// member's level and break) and those circles' places; nobody reads another person's own places or quiet switches.
// So "Alerts for you" lists the places of the circles you share with that person, and "Alerts about you" shows who
// could choose to hear about you and each place's "People can hear when I'm here" switch, never who did choose.

import type { CircleMember, SharingLevel } from './sharing';

/** `waybi/alertsFor/{viewer}/{owner}/{pid}`: what the viewer asked to hear about the owner at one place. */
export type AlertChoice = { arrive: boolean; leave: boolean };
export type AlertKind = keyof AlertChoice;

const OFF: AlertChoice = { arrive: false, leave: false };

/**
 * Whether a circle at this level hears when someone comes and goes, by whether their arrivals are on there. The same
 * rule as `sharesArrivals` in src/arrivals/arrivalsModel.ts and on the server (arrivalsShared.ts), spelled out so plain
 * Node can load this file; the check compares them.
 */
export const hearsAtLevel = (level: SharingLevel, arrivalsOn: boolean): boolean =>
  level === 'places' || (level !== 'nothing' && arrivalsOn);

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** A viewer's `waybi/alertsFor/{viewer}/{owner}` value, by place id; a row with neither alert on is left out. */
export function readAlertChoices(value: unknown): Record<string, AlertChoice> {
  return Object.fromEntries(
    Object.entries(asRecord(value)).flatMap(([pid, raw]) => {
      const record = asRecord(raw);
      const choice = { arrive: record.arrive === true, leave: record.leave === true };
      return choice.arrive || choice.leave ? [[pid, choice]] : [];
    }),
  );
}

/** One alert turned on or off, the other kept as it was. */
export const toggled = (choice: AlertChoice | undefined, kind: AlertKind): AlertChoice => {
  const now = choice ?? OFF;
  return { ...now, [kind]: !now[kind] };
};

/** What goes at `waybi/alertsFor/{viewer}/{owner}/{pid}`: the choice with its stamp, or null to remove the record. */
export function alertRecord<Stamp>(
  choice: AlertChoice,
  stamp: Stamp,
): { arrive: boolean; leave: boolean; updatedAt: Stamp } | null {
  return choice.arrive || choice.leave ? { arrive: choice.arrive, leave: choice.leave, updatedAt: stamp } : null;
}

/** A circle as the screens read it: its name, members and places. */
export type CircleRead = {
  cid: string;
  name: string;
  members: CircleMember[];
  /** Who added each one (`createdBy`, `addedByName`), so two places with one name can be told apart. */
  places: {
    pid: string;
    name: string;
    kind: string;
    createdBy?: string;
    addedByName?: string | null;
    /** Where it is, to tell whether someone's spot is in it. */
    lat?: number;
    lng?: number;
    radiusM?: number;
  }[];
  /** Who has arrivals on here, by uid (`waybi/arrivalsOn/{cid}`): on, or nothing for a no and no answer alike. */
  arrivalsOn: Record<string, true>;
};

/**
 * Whether a member's circle hears when they come and go now: why not, if it doesn't. `off`: the circle sees them on
 * the map, and their arrivals are off.
 */
export type HearsState = 'hears' | 'break' | 'off' | 'nothing';

export function hearsState(member: CircleMember, arrivalsOn: boolean, nowMs: number): HearsState {
  if (member.breakUntil !== null && member.breakUntil > nowMs) return 'break';
  if (member.level === 'nothing') return 'nothing';
  return hearsAtLevel(member.level, arrivalsOn) ? 'hears' : 'off';
}

/** One shared circle on "Alerts for you": its name and whether the person's comings and goings reach it now. */
export type SharedCircle = { cid: string; name: string; state: HearsState };

/** One place on "Alerts for you", once whichever shared circles hold it (alerts are kept by place id). */
export type AlertPlace = {
  pid: string;
  name: string;
  kind: string;
  /** Who added it, as the circle's copy says: their uid and name. */
  createdBy: string | null;
  addedByName: string | null;
  circleNames: string[];
  /** Some circle holding it hears the person now; else nothing is sent until one does. */
  heard: boolean;
  /**
   * Why nothing is sent now, when `heard` is false: `break` when every circle holding it that would hear the person
   * is on a break (so the alerts start again when it ends), `off` when a circle holding it sees them on the map but
   * their arrivals are off, else `nothing`. Null while it's heard.
   */
  quietBecause: Exclude<HearsState, 'hears'> | null;
  choice: AlertChoice;
};

export type AlertsFor = { circles: SharedCircle[]; places: AlertPlace[] };

/**
 * What "Alerts for you" shows about `ownerUid`: the circles the viewer shares with them and those circles' places.
 * A place's name is the first shared circle's (by circle name), as the server picks one name per viewer. Whether the
 * person turned "People can hear when I'm here" off for a place isn't readable, so `heard` can't count it.
 */
export function alertsFor(
  ownerUid: string,
  circles: CircleRead[],
  choices: Record<string, AlertChoice>,
  nowMs: number,
): AlertsFor {
  const shared = circles
    .flatMap((circle) => {
      const owner = circle.members.find((member) => member.uid === ownerUid);
      if (!owner) return [];
      const isOn = circle.arrivalsOn[ownerUid] === true;
      // A break hides the level; whether the circle hears again once it ends is the level's own answer.
      const afterBreak = hearsAtLevel(owner.level, isOn);
      return [{ circle, state: hearsState(owner, isOn, nowMs), afterBreak, isOff: owner.level !== 'nothing' && !afterBreak }];
    })
    .sort((a, b) => a.circle.name.localeCompare(b.circle.name));
  const byPid = new Map<string, AlertPlace & { resting: boolean; isOff: boolean }>();
  shared.forEach(({ circle, state, afterBreak, isOff }) =>
    circle.places.forEach((place) => {
      const resting = state === 'break' && afterBreak;
      const known = byPid.get(place.pid);
      if (known) {
        known.circleNames.push(circle.name);
        known.heard = known.heard || state === 'hears';
        known.resting = known.resting || resting;
        known.isOff = known.isOff || isOff;
        return;
      }
      byPid.set(place.pid, {
        pid: place.pid,
        name: place.name,
        kind: place.kind,
        createdBy: place.createdBy ?? null,
        addedByName: place.addedByName ?? null,
        circleNames: [circle.name],
        heard: state === 'hears',
        quietBecause: null,
        choice: choices[place.pid] ?? OFF,
        resting,
        isOff,
      });
    }),
  );
  const places = [...byPid.values()].map(({ resting, isOff, ...row }): AlertPlace => {
    if (row.heard) return row;
    return { ...row, quietBecause: resting ? 'break' : isOff ? 'off' : 'nothing' };
  });
  return {
    circles: shared.map(({ circle, state }) => ({ cid: circle.cid, name: circle.name, state })),
    places: places.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Whether a member's circle sees their spot now (`memberShows` in breakTimes.ts: `live`, `spot` or `goLive`). */
export const showsSpot = ({ level, breakUntil, goLive }: CircleMember, nowMs: number): boolean => {
  if (level === 'nothing' || (breakUntil !== null && breakUntil > nowMs)) return false;
  return level !== 'places' || (goLive !== null && goLive.until > nowMs);
};

/** What the bell on their page hands over: the place they're at, and whether that was now or an older spot. */
export type OpenedAt = { pid: string; isOld: boolean };

/**
 * The place the alerts open on when they come from the bell on someone's page (Nova, Dec 29): the one they're at, first
 * and ready to change. Null, so the list stays as it is, unless a circle holding that place shows the viewer their spot
 * right now. So a break, Hidden, a block or Arrive & leave never says where they are, even if it starts while this is
 * open. The words come from the hand-over, since nothing here reads their spot: after `NOW_LASTS_MS` it isn't "now".
 */
export function placeNow(
  view: AlertsFor,
  ownerUid: string,
  circles: CircleRead[],
  openedAt: OpenedAt | null,
  openForMs: number,
  nowMs: number,
): { place: AlertPlace; heading: string } | null {
  if (openedAt === null) return null;
  const place = view.places.find(({ pid }) => pid === openedAt.pid);
  const isSeen = circles.some((circle) => {
    const owner = circle.members.find((member) => member.uid === ownerUid);
    if (!owner || !circle.places.some(({ pid }) => pid === openedAt.pid)) return false;
    return showsSpot(owner, nowMs);
  });
  if (!place || !isSeen) return null;
  return { place, heading: openedAt.isOld || openForMs > NOW_LASTS_MS ? 'Last seen there' : 'There now' };
}

/** Where someone is that isn't a place yet, as the bell on their page hands it over, and the circle they were seen in. */
export type FromSpot = { cid: string; lat: number; lng: number; words: string };

const EARTH_M = 6371000;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Whether a spot is in a place, by the same measure as the map's line under their name (`placeAt`). */
export function isIn(spot: { lat: number; lng: number }, place: { lat?: number; lng?: number; radiusM?: number }) {
  if (place.lat === undefined || place.lng === undefined || place.radiusM === undefined) return false;
  const h =
    Math.sin(rad(place.lat - spot.lat) / 2) ** 2 +
    Math.cos(rad(spot.lat)) * Math.cos(rad(place.lat)) * Math.sin(rad(place.lng - spot.lng) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h))) <= place.radiusM;
}

/**
 * What the alerts open on when they're somewhere the circle on the map has no place for. Another circle you share may
 * have one: `place`, and it opens on that. Otherwise `add`, for **Add this place** in the circle you saw them in. Null,
 * so the plain list, once that circle doesn't show you their spot (a break, Hidden, a block, Arrive & leave) or the
 * spot is no longer new.
 */
export function newHere(
  ownerUid: string,
  circles: CircleRead[],
  from: FromSpot | null,
  openForMs: number,
  nowMs: number,
): { place: OpenedAt } | { add: FromSpot & { circleName: string } } | null {
  if (from === null || openForMs > NOW_LASTS_MS) return null;
  const seenIn = circles.filter((circle) =>
    circle.members.some((member) => member.uid === ownerUid && showsSpot(member, nowMs)),
  );
  const circle = seenIn.find(({ cid }) => cid === from.cid);
  if (!circle) return null;
  const known = seenIn.flatMap(({ places }) => places).find((place) => isIn(from, place));
  if (known) return { place: { pid: known.pid, isOld: false } };
  return { add: { ...from, circleName: circle.name } };
}

/** How long "There now" stays true on a screen left open. */
export const NOW_LASTS_MS = 5 * 60 * 1000;

/** The rest of the places, once one is on top. */
export const withoutPlace = (view: AlertsFor, pid: string | null): AlertsFor =>
  pid === null ? view : { ...view, places: view.places.filter((place) => place.pid !== pid) };

/** A group's places with the one on top, so a second Home under it still says who added it (addedByLine). */
export const withPlaceNow = (places: AlertPlace[], now: AlertPlace | null): AlertPlace[] =>
  now === null ? places : [now, ...places];

/** One heading's places on Alerts about someone: the circle(s) they come from, or none with one shared circle. */
export type AlertPlaceGroup = { key: string; heading: string | null; cid: string | null; places: AlertPlace[] };

/**
 * The places grouped by the circle they come from when you share more than one circle with the person, so two places
 * called Home, one in each circle, can be told apart (build lane, #2020's review). A place both circles hold sits under
 * both names together ("Family and Friends"), once, since its alert is one switch. With one shared circle there is one
 * group and no heading, as before.
 */
export function placeGroups(view: AlertsFor): AlertPlaceGroup[] {
  if (view.circles.length <= 1) return [{ key: 'all', heading: null, cid: null, places: view.places }];
  const order = view.circles.map((circle) => circle.name);
  const groups = new Map<string, AlertPlaceGroup>();
  for (const place of view.places) {
    const names = [...place.circleNames].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const key = names.join('\u0000');
    const group = groups.get(key) ?? {
      key,
      heading: listNames(names),
      cid: view.circles.find((circle) => circle.name === names[0])?.cid ?? null,
      places: [],
    };
    group.places.push(place);
    groups.set(key, group);
  }
  // One circle's own places first, in the circles' order, then places held by more than one.
  return [...groups.values()].sort((a, b) => {
    const as = a.key.split('\u0000');
    const bs = b.key.split('\u0000');
    return as.length - bs.length || order.indexOf(as[0]) - order.indexOf(bs[0]);
  });
}

/**
 * The line under a place's name when another place in the same list has the same name: who added it ("Added by Kai",
 * "Added by you"), so two Homes in one circle can be told apart (#2022's alerts pictures). Null when the name is unique.
 */
export function addedByLine(
  place: Pick<AlertPlace, 'name' | 'createdBy' | 'addedByName'>,
  list: readonly Pick<AlertPlace, 'name'>[],
  myUid: string,
): string | null {
  if (list.filter((other) => other.name === place.name).length < 2) return null;
  if (place.createdBy === myUid) return 'Added by you';
  return place.addedByName ? `Added by ${place.addedByName}` : null;
}

/** "Family and Friends", "Family, Friends and Work". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The same words whether they said no or haven't answered (owner, Dec 28): the circle learns only on or off. */
export const arrivalsOffLine = (name: string) => `${name} isn't sharing arrivals right now`;

/**
 * The line under "Alerts about Kai": which circles hear when Kai comes and goes, with **bold** circle names (they
 * name other parts of the app). Never names the sharing setting.
 */
export function ownerLine(name: string, circles: SharedCircle[]): string {
  const bold = (list: SharedCircle[]) => listNames(list.map((circle) => `**${circle.name}**`));
  const hearing = circles.filter((circle) => circle.state === 'hears');
  const resting = circles.filter((circle) => circle.state === 'break');
  if (circles.length === 0) return `You're not in a circle with ${name} anymore.`;
  if (hearing.length > 0) return `${name} lets ${bold(hearing)} know when they come and go`;
  if (resting.length > 0) return `${name} is taking a break from ${bold(resting)}`;
  if (circles.some((circle) => circle.state === 'off')) return arrivalsOffLine(name);
  return `${name} shares nothing with ${bold(circles)} right now`;
}

/** Whether the line under the title is needed: only when nothing reaches you, or you share no circle anymore. */
export const saysWhyQuiet = ({ circles }: AlertsFor) => circles.every(({ state }) => state !== 'hears');

/** The heading over Kai's places: "Places in Family and Friends", or "Other places" under the one they're at. */
export const placesHeading = (circles: SharedCircle[], hasPlaceNow = false) =>
  hasPlaceNow ? 'Other places' : `Places in ${listNames(circles.map((circle) => circle.name))}`;

/**
 * Whether the line at the top (`ownerLine`) already says why no place sends anything: every circle you share is quiet, and
 * every place for that same reason. Then no place repeats it (owner, Dec 28: nothing said twice on a screen). Where some
 * circle still hears, or they're quiet for different reasons, each quiet place keeps its own line.
 */
export const quietSaidAtTop = ({ circles, places }: AlertsFor) =>
  circles.every(({ state }) => state !== 'hears' && state === circles[0].state) &&
  places.every(({ quietBecause }) => quietBecause === circles[0]?.state);

/** The line under a place that sends nothing now, from `AlertPlace.quietBecause`. */
export const quietLine = (name: string, because: Exclude<HearsState, 'hears'>) =>
  because === 'break'
    ? `Nothing reaches you until ${name}'s break ends`
    : because === 'off'
      ? arrivalsOffLine(name)
      : `Nothing reaches you until ${name} shares again`;

/** "Get an alert when Kai gets to Home" / "... leaves Home": what one chip does, for screen readers. */
export const chipLabel = (name: string, kind: AlertKind, place: string) =>
  kind === 'arrive' ? `Tell me when ${name} arrives at ${place}` : `Tell me when ${name} leaves ${place}`;

/** One place on "Alerts about you": one circle's copy, since the switch is per place and circle. */
export type MyAlertPlace = {
  cid: string;
  circleName: string;
  pid: string;
  name: string;
  kind: string;
  /** Who added it, so two places with one name in a circle can be told apart (addedByLine; Dec 30). */
  createdBy: string | null;
  addedByName: string | null;
  /** The person's own "People can hear when I'm here" switch for it (on unless `waybi/placeQuiet` holds it). */
  isHeard: boolean;
  /** The circle hears when they come and go now (not on a break, not at Nothing, and arrivals on). */
  circleState: HearsState;
};

/** One person on "Alerts about you": someone who could choose to hear about the signed-in person. */
export type Listener = {
  uid: string;
  name: string | null;
  /** The places they could hear about, by name, each once. */
  placeNames: string[];
  circleNames: string[];
  /** The circles they share with you, so their picture can be read from one (src/data/photos.ts). */
  cids: string[];
};

export type AlertsAboutMe = {
  places: MyAlertPlace[];
  listeners: Listener[];
  /** Circles that hear nothing now, and why: a break, arrivals off, or Nothing. */
  quietCircles: { cid: string; name: string; state: Exclude<HearsState, 'hears'> }[];
};

/**
 * What "Alerts about you" can show from readable data: every place of the person's circles with their switch, and
 * the people in circles that hear them who could turn alerts on there. Who actually turned them on is each viewer's
 * own record, which the rules keep from everyone else. Someone the person blocked hears nothing, so they aren't
 * listed; someone who blocked them stays, as someone Hidden would, so the list never gives a block away.
 */
export function alertsAboutMe(
  myUid: string,
  circles: CircleRead[],
  quiet: Record<string, string[]>,
  /** Your own answer, read from your settings: it counts at once, before the server has told the circles. */
  arrivals: boolean | null,
  nowMs: number,
  blocked: ReadonlySet<string>,
): AlertsAboutMe {
  const sorted = [...circles].sort((a, b) => a.name.localeCompare(b.name));
  const places: MyAlertPlace[] = [];
  const listeners = new Map<string, Listener>();
  const quietCircles: AlertsAboutMe['quietCircles'] = [];
  sorted.forEach((circle) => {
    const me = circle.members.find((member) => member.uid === myUid);
    if (!me) return;
    const circleState = hearsState(me, arrivals === true, nowMs);
    if (circleState !== 'hears') quietCircles.push({ cid: circle.cid, name: circle.name, state: circleState });
    const quietHere = new Set(quiet[circle.cid] ?? []);
    const rows = circle.places.map((place) => ({
      cid: circle.cid,
      circleName: circle.name,
      pid: place.pid,
      name: place.name,
      kind: place.kind,
      createdBy: place.createdBy ?? null,
      addedByName: place.addedByName ?? null,
      isHeard: !quietHere.has(place.pid),
      circleState,
    }));
    places.push(...rows);
    const heardNames = circleState === 'hears' ? rows.filter((row) => row.isHeard).map((row) => row.name) : [];
    if (heardNames.length === 0) return;
    circle.members
      .filter((member) => member.uid !== myUid && !blocked.has(member.uid))
      .forEach((member) => {
        const known = listeners.get(member.uid) ?? {
          uid: member.uid,
          name: member.name,
          placeNames: [],
          circleNames: [],
          cids: [],
        };
        known.name = known.name ?? member.name;
        heardNames.forEach((name) => {
          if (!known.placeNames.includes(name)) known.placeNames.push(name);
        });
        known.circleNames.push(circle.name);
        known.cids.push(circle.cid);
        listeners.set(member.uid, known);
      });
  });
  return {
    places,
    listeners: [...listeners.values()].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),
    quietCircles,
  };
}
