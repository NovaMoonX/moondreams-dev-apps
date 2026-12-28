// Telling someone, once, that they were taken out of a circle. This phone remembers the names of the circles it has
// seen the person in; one that goes without them leaving it here is one they were taken out of. Kept on the phone, so
// the server stores nothing about who was removed or when. Pure (`npm run blocks:check`).

/** Circle ids with the name each had when last seen. */
export type KnownCircles = Record<string, string>;

export type KnownState = {
  known: KnownCircles;
  /** Circles the person is leaving on this phone right now, so their going is no news. */
  leaving: string[];
};

/** Takes in the circles the person is in now, with the names read so far. The same state comes back when nothing changed. */
export function seeCircles(state: KnownState, cids: string[], names: Record<string, string>): KnownState {
  const fresh = cids.filter((cid) => names[cid] && state.known[cid] !== names[cid] && !state.leaving.includes(cid));
  // Once a circle they left is off their list, joining it again counts as new.
  const leaving = state.leaving.filter((cid) => cids.includes(cid));
  if (fresh.length === 0 && leaving.length === state.leaving.length) return state;
  return { known: { ...state.known, ...Object.fromEntries(fresh.map((cid) => [cid, names[cid]])) }, leaving };
}

/** The circles they were taken out of and haven't been told about yet. */
export const goneCircles = ({ known }: KnownState, cids: string[]) =>
  Object.keys(known)
    .filter((cid) => !cids.includes(cid))
    .map((cid) => ({ cid, name: known[cid] }));

const without = (known: KnownCircles, cid: string) =>
  Object.fromEntries(Object.entries(known).filter(([other]) => other !== cid));

/** They're leaving it themselves on this phone. */
export const leavingCircle = ({ known, leaving }: KnownState, cid: string): KnownState => ({
  known: without(known, cid),
  leaving: leaving.includes(cid) ? leaving : [...leaving, cid],
});

/** They've been told. */
export const toldAbout = ({ known, leaving }: KnownState, cid: string): KnownState => ({ known: without(known, cid), leaving });

/** What the sheet says. In other circles, they may still see some of the same people, so it doesn't say they can't. */
export const removedWords = (name: string, inOthers: boolean) => ({
  title: `You're no longer in ${name}`,
  body: inOthers
    ? `You and the people there stop seeing each other in ${name}. Your places are still in **Places**.`
    : "People there can't see you now, and you can't see them. Your places are still in **Places**.",
});
