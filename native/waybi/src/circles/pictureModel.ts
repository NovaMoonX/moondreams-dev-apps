import type { CirclePictureId } from '@shared/waybi/art';

// A circle's picture (owner, Dec 25): one of Waybi's ready-made ones, or a photo someone in the circle picked. It lives
// at `waybi/circlePicture/{cid}`, which only the circle's members read (database.rules.json): `{ pic }` names a
// ready-made one, `{ jpeg, by }` is a photo with who added it, the same small square JPEG as a person's photo.
// Nothing stored means the picture worked out from the circle's name, the same on every phone, so nobody has to pick.
// Pure: `npm run circle-picture:check` runs it. No imports but types.

/** The ready-made pictures, in the order the picker shows them, with what a screen reader calls each. */
export const PICTURE_CHOICES = [
  { id: 'pip', label: 'Pip the owl' },
  { id: 'nest', label: 'Nest' },
  { id: 'pair', label: 'Two owls' },
  { id: 'house', label: 'House' },
  { id: 'balloons', label: 'Balloons' },
  { id: 'mountains', label: 'Mountains' },
  { id: 'moon', label: 'Moon' },
  { id: 'sprout', label: 'Sprout' },
] as const satisfies readonly { id: CirclePictureId; label: string }[];

export type StoredPicture =
  | { kind: 'ready'; id: CirclePictureId }
  | { kind: 'photo'; jpeg: string; by: string };

/** What the phone writes, before the server's time is added. */
export type PictureWrite = { pic: CirclePictureId } | { jpeg: string; by: string };

const isPictureId = (value: unknown): value is CirclePictureId =>
  PICTURE_CHOICES.some(({ id }) => id === value);

/** The stored picture, or null when there is none or it's one this version doesn't know (a newer Waybi's). */
export function readCirclePicture(value: unknown): StoredPicture | null {
  if (typeof value !== 'object' || value === null) return null;
  const { pic, jpeg, by } = value as Record<string, unknown>;
  if (isPictureId(pic)) return { kind: 'ready', id: pic };
  if (typeof jpeg === 'string' && jpeg.startsWith('/9j/') && typeof by === 'string') return { kind: 'photo', jpeg, by };
  return null;
}

/** Words in a circle's name that point to a picture, first match wins. */
const NAME_HINTS: readonly [RegExp, CirclePictureId][] = [
  [/\b(us two|two of us|you (and|&) me)\b/, 'pair'],
  [/\b(room ?mates?|flat ?mates?|house ?mates?|home|house)\b/, 'house'],
  [/\b(family|fam|kids|cousins|siblings)\b/, 'nest'],
  [/\b(friends?|besties|crew|squad)\b/, 'balloons'],
  [/\b(trip|travel|vacation|holiday|road|hike|hiking|camping|ski)\b/, 'mountains'],
];

/** The picture a circle has until someone picks one: from its name, so everyone in it sees the same one. */
export function pictureFromName(name: string): CirclePictureId {
  const plain = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const hinted = NAME_HINTS.find(([pattern]) => pattern.test(plain))?.[1];
  if (hinted) return hinted;
  const sum = [...plain].reduce((total, char) => (total * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003, 7);
  return PICTURE_CHOICES[sum % PICTURE_CHOICES.length].id;
}

/** What a circle shows now. */
export const shownPicture = (stored: StoredPicture | null, name: string): StoredPicture =>
  stored ?? { kind: 'ready', id: pictureFromName(name) };

export const samePicture = (a: StoredPicture, b: StoredPicture) =>
  a.kind === 'ready' ? b.kind === 'ready' && a.id === b.id : b.kind === 'photo' && a.jpeg === b.jpeg;

export const toWrite = (picture: StoredPicture): PictureWrite =>
  picture.kind === 'ready' ? { pic: picture.id } : { jpeg: picture.jpeg, by: picture.by };

/** Who added the photo on show: "Added by you" or "Added by Kai". It leaves with them, so nobody else is ever named. */
export function addedByLine(
  picture: StoredPicture,
  members: readonly { uid: string; name: string | null }[] | null,
  myUid: string,
): string | null {
  if (picture.kind !== 'photo' || members === null) return null;
  if (picture.by === myUid) return 'Added by you';
  const name = members.find(({ uid }) => uid === picture.by)?.name?.trim() ?? '';
  return `Added by ${name !== '' && !name.includes('@') ? name : 'someone in the circle'}`;
}
