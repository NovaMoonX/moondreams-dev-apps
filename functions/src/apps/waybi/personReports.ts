import { cleanName } from './invites.js';
import type { ReportStore } from './problemReports.js';

// What a report about a person holds besides the words: who it is about, what is wrong, and their name and picture as
// the person who sent it sees them. It travels the same way as a problem report (problemReports.ts) and carries nothing
// about the phone, a place or who else is in a circle. Pure, with a store.

/** What's wrong, in the words the app offers (native/waybi/src/reports/personReport.ts). */
export const PERSON_REASONS = {
  words: 'Their name, picture or words',
  scared: 'They scare me or follow me',
  stranger: 'I don’t know them',
  other: 'Something else',
} as const;
export type PersonReason = keyof typeof PERSON_REASONS;

export type AboutPerson = {
  uid: string;
  name: string | null;
  reason: PersonReason;
};

type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : {};

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Who a report is about, from what was stored or sent, or null when it isn't about a person as it should be. */
export function readAbout(value: unknown): AboutPerson | null {
  const { uid, name, reason } = fieldsOf(value);
  if (typeof uid !== 'string' || !ID.test(uid)) return null;
  if (typeof reason !== 'string' || !Object.hasOwn(PERSON_REASONS, reason))
    return null;
  return { uid, name: cleanName(name), reason: reason as PersonReason };
}

/**
 * Their name and picture as `viewer` sees them now, read here so a changed app can't send others in their place. When
 * the two share no circle any more there is nothing to read: the name stays the one the app knew them by.
 */
export async function seenBy(
  store: Pick<ReportStore, 'read'>,
  viewer: string,
  about: AboutPerson,
): Promise<{ name: string | null; picture: string | null }> {
  const cids = Object.keys(
    fieldsOf(await store.read(`waybi/userCircles/${viewer}`)),
  ).sort();
  const seen = await Promise.all(
    cids.map(async (cid) => {
      const members = fieldsOf(await store.read(`waybi/circles/${cid}/members`));
      if (!Object.hasOwn(members, viewer) || !Object.hasOwn(members, about.uid))
        return [];
      const { jpeg } = fieldsOf(
        await store.read(`waybi/circlePhotos/${cid}/${about.uid}`),
      );
      return [
        {
          name: cleanName(fieldsOf(members[about.uid]).name),
          picture: typeof jpeg === 'string' ? jpeg : null,
        },
      ];
    }),
  );
  const all = seen.flat();
  return {
    name: all.find(({ name }) => name !== null)?.name ?? about.name,
    picture: all.find(({ picture }) => picture !== null)?.picture ?? null,
  };
}
