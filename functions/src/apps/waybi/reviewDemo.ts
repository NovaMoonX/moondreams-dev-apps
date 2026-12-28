import type { SharingStore } from './sharingSync.js';

// The made-up person that Google's and Apple's reviewers see in Waybi (#1937). Reviewers sign in with a test phone
// number the owner sets up in Firebase; the made-up person is a second test number, which the owner also signs in as
// to film the store video. Every few minutes this gives the made-up person a made-up spot that moves a little, in each
// circle the two of them share, so a review never finds an empty or old map. It never makes an account or a circle,
// it acts only on these two accounts, and it does nothing if either is missing or the switch is off.

/** Firebase's fictional numbers, set up by the owner (Authentication → Sign-in method → Phone → test numbers). */
export const REVIEWER_PHONE = '+16505550123';
export const PRETEND_PHONE = '+16505550124';
/** `true` here (set in the Firebase console) stops the job at once; nothing else reads it. */
export const OFF_SWITCH_PATH = 'waybi/serverConfig/reviewDemoOff';

/** Golden Gate Park, San Francisco: a public place, nobody's home. The spot wanders about 100 yards around it. */
const CENTER = { lat: 37.7694, lon: -122.4862 };
const WANDER_DEGREES = 0.0008;

export type ReviewDemoDeps = {
  store: Pick<SharingStore, 'read' | 'write'>;
  /** The account with this phone number, or null when there is none. */
  uidForPhone: (phone: string) => Promise<string | null>;
  now: number;
};

export type ReviewDemoResult =
  | { done: 'off' }
  | { done: 'missing'; reviewer: boolean; pretend: boolean }
  | { done: 'no-shared-circle' }
  | { done: 'moved'; circles: number };

/** The made-up spot at a given time: a slow loop around the park, so it moves a little between runs. */
export function madeUpSpot(now: number) {
  const turn = (now / (60 * 60 * 1000)) * 2 * Math.PI;
  return {
    lat: Number((CENTER.lat + WANDER_DEGREES * Math.sin(turn)).toFixed(6)),
    lon: Number((CENTER.lon + WANDER_DEGREES * Math.cos(turn)).toFixed(6)),
  };
}

export async function runReviewDemo({ store, uidForPhone, now }: ReviewDemoDeps): Promise<ReviewDemoResult> {
  if ((await store.read(OFF_SWITCH_PATH)) === true) return { done: 'off' };
  const [reviewer, pretend] = await Promise.all([uidForPhone(REVIEWER_PHONE), uidForPhone(PRETEND_PHONE)]);
  if (!reviewer || !pretend || reviewer === pretend)
    return { done: 'missing', reviewer: Boolean(reviewer), pretend: Boolean(pretend) };
  const circlesOf = async (uid: string) =>
    Object.keys(((await store.read(`waybi/userCircles/${uid}`)) as Record<string, unknown> | null) ?? {});
  const [theirs, mine] = await Promise.all([circlesOf(reviewer), circlesOf(pretend)]);
  const shared = mine.filter((cid) => theirs.includes(cid));
  if (shared.length === 0) return { done: 'no-shared-circle' };
  await store.write(`waybi/live/${pretend}`, {
    ...madeUpSpot(now),
    accuracyM: 12,
    atMs: now,
    updatedAt: now,
    source: 'FUSED',
  });
  return { done: 'moved', circles: shared.length };
}
