// Asking each person once whether their circles may be notified when they arrive at or leave a place (owner, Dec 28:
// nobody is notified until they say yes, and no answer counts as no). Plain data with no Firebase here, so
// `npm run -s arrivals:check` runs it. The words follow docs/conventions/telling-people.md.

/** `waybi/settings/{uid}/arrivals`: yes, no, or null while they haven't answered. */
export type ArrivalsAnswer = boolean | null;

// The same values as `SharingLevel` in src/data/sharing.ts, spelled out so a plain check can load this file.
type Level = 'stream' | 'live' | 'places' | 'nothing';

/**
 * Whether a circle may be notified, by what it sees of the person and their answer. The server decides with the same
 * rule (functions/src/apps/waybi/arrivalsShared.ts): Arrive & leave already says the circle is notified, so picking it
 * is the yes for that circle; Live and On the map need the answer; Hidden never.
 */
export const sharesArrivals = (level: Level, answer: ArrivalsAnswer): boolean =>
  level === 'places' || ((level === 'stream' || level === 'live') && answer === true);

/** A circle as the question reads it. */
export type AskCircle = {
  name: string;
  /** The person's own level and break there. */
  level: Level;
  breakUntil: number | null;
  /** How many others are in it. */
  others: number;
  placeNames: string[];
};

/** Whether the answer decides anything in this circle: it sees them on the map, and isn't Arrive & leave or Hidden. */
const isDecided = (circle: AskCircle) => circle.level === 'stream' || circle.level === 'live';

/** The circles the question is about now: someone else there, a place saved, and no break running. */
export const circlesToAskAbout = (circles: AskCircle[], nowMs: number): AskCircle[] =>
  circles
    .filter(
      (circle) =>
        isDecided(circle) &&
        circle.others > 0 &&
        circle.placeNames.length > 0 &&
        !(circle.breakUntil !== null && circle.breakUntil > nowMs),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

/** The row on Sharing shows while the answer decides something in any circle, places or not. */
export const hasArrivalsRow = (circles: AskCircle[]): boolean => circles.some(isDecided);

/** A question nobody touches counts as a no after this long. */
export const ASK_LASTS_MS = 14 * 24 * 60 * 60 * 1000;

export type AskState = 'none' | 'ask' | 'ranOut';

/**
 * Whether the card shows. `answer` undefined: not read yet. `shownAtMs`: when this phone first showed it. `isBannerUp`:
 * the map says a permission is missing, which comes before any question (telling-people.md).
 */
export function askState(input: {
  answer: ArrivalsAnswer | undefined;
  circles: AskCircle[];
  shownAtMs: number | null;
  isBannerUp: boolean;
  nowMs: number;
}): AskState {
  const { answer, circles, shownAtMs, isBannerUp, nowMs } = input;
  if (isBannerUp || answer !== null || circlesToAskAbout(circles, nowMs).length === 0) return 'none';
  return shownAtMs !== null && nowMs - shownAtMs >= ASK_LASTS_MS ? 'ranOut' : 'ask';
}

const bold = (names: string[]) => names.map((name) => `**${name}**`);
const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "**Family**", "**Family** and **Friends**", or "Your circles" for three or more. */
const circleNames = (circles: AskCircle[]) =>
  circles.length === 0 || circles.length > 2 ? 'Your circles' : list(bold(circles.map((circle) => circle.name)));

/** What the screen says first: whose places these are, and what a yes lets people do. */
export function askLine(circles: AskCircle[]): string {
  const places = [...new Set(circles.flatMap((circle) => circle.placeNames))];
  const who = circles.length === 1 ? `people in **${circles[0].name}**` : 'people there';
  if (circles.length === 0)
    return 'When a circle has places saved, like **Home**, and you say yes, people there can choose to be notified when you arrive at or leave them.';
  const has = circles.length === 1 ? 'has' : 'have';
  const saved =
    places.length === 1 ? `a place saved, **${places[0]}**` : `places saved, like ${list(bold(places.slice(0, 2)))}`;
  return `${circleNames(circles)} ${has} ${saved}. If you say yes, ${who} can choose to be notified when you arrive at or leave ${places.length === 1 ? 'it' : 'them'}.`;
}

/** The same, once it's on. */
export const onLine = (circles: AskCircle[]): string =>
  `This is on. ${circles.length === 1 ? `People in **${circles[0].name}**` : 'People in your circles'} can choose to be notified when you arrive at or leave a place you share.`;

/** What a no brings, said before they pick (owner, Dec 28: circles may see that arrivals are off). */
export const IF_NO = 'Your circles can see that arrivals are off, but not why.';

export const YES_SAVED = 'Your circles can be notified now. Change it any time on Sharing.';

/** Names the circles, since one on Arrive & leave is still notified. */
export function noSaved(circles: AskCircle[]): string {
  if (circles.length === 1) return `${circles[0].name} won't be notified. You can change this on Sharing.`;
  if (circles.length === 2)
    return `${circles[0].name} and ${circles[1].name} won't be notified. You can change this on Sharing.`;
  return "Circles that see you on the map won't be notified. You can change this on Sharing.";
}
