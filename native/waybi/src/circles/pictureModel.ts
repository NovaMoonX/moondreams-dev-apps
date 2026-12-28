import type { CirclePictureId } from '@shared/waybi/art';

// A circle's picture (owner, Dec 25): one of Waybi's ready-made ones, or a photo its maker picked. It lives
// at `waybi/circlePicture/{cid}`, which only the circle's members read (database.rules.json): `{ pic }` names a
// ready-made one, `{ jpeg, by }` is a photo with who added it, the same small square JPEG as a person's photo.
// Nothing stored means the picture worked out from the circle's name, the same on every phone, so nobody has to pick.
// Only the person who made the circle changes it (`canChangePicture`), until circles have roles.
// Pure: `npm run circle-picture:check` runs it. No imports but types.

/** The ready-made pictures, in the order the picker shows them, with what a screen reader calls each. */
export const PICTURE_CHOICES = [
  { id: 'pair', label: 'Two owls and a heart' },
  { id: 'family', label: 'Three owls in a nest' },
  { id: 'parents', label: 'A big owl and two small ones' },
  { id: 'siblings', label: 'Three matching owls in a stack' },
  { id: 'branch', label: 'Three matching owls on a branch' },
  { id: 'friends', label: 'Five owls close together' },
  { id: 'ring', label: 'Five owls in a ring' },
  { id: 'home', label: 'An owl at its front door' },
  { id: 'rooms', label: 'Four owls sharing a house' },
  { id: 'work', label: 'An owl with a briefcase' },
  { id: 'trip', label: 'An owl by the mountains' },
  { id: 'team', label: 'Three owls in team jerseys' },
  { id: 'pip', label: 'Pip the owl' },
] as const satisfies readonly { id: CirclePictureId; label: string }[];

/**
 * Who may change a circle's picture: for now, only the person who made it (owner, Dec 25: "only the person who created
 * the circle. We'll eventually introduce roles, so those like Admins can"). A role goes here and in the one `.write`
 * line of `circlePicture` in database.rules.json. Once the maker leaves, nobody can; the picture stays as it was.
 */
export const canChangePicture = (circle: { createdBy: string } | null, uid: string): boolean =>
  uid !== '' && circle?.createdBy === uid;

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

/** Words in a circle's name that point to a picture, first match wins: what the circle is for before who is in it. */
const NAME_HINTS: readonly [RegExp, CirclePictureId][] = [
  [/\b(us two|two of us|you (and|&) me|couple|hubby|wifey)\b/, 'pair'],
  [/\b(trip|travel|vacation|holiday|road|hike|hiking|camping|ski)\b/, 'trip'],
  [/\b(work|office|coworkers?|colleagues?|job)\b/, 'work'],
  [/\b(team|league|soccer|football|basketball|baseball|softball|volleyball|hockey)\b/, 'team'],
  [/\b(room ?mates?|flat ?mates?|house ?mates?|home|house|apartment)\b/, 'home'],
  [/\b(family|fam|cousins)\b/, 'family'],
  [/\b(siblings?|sisters?|brothers?)\b/, 'siblings'],
  [/\b((grand)?parents|mom|mum|dad|grandma|grandpa)\b/, 'parents'],
  [/\b(friends?|besties|crew|squad|gang)\b/, 'friends'],
];

/**
 * The picture a circle has until its maker picks one: from its name, so everyone in it sees the same one. A name that
 * says nothing about the circle gets Pip, never a guess such as a briefcase.
 */
export function pictureFromName(name: string): CirclePictureId {
  const plain = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return NAME_HINTS.find(([pattern]) => pattern.test(plain))?.[1] ?? 'pip';
}

/** What a circle shows now. */
export const shownPicture = (stored: StoredPicture | null, name: string): StoredPicture =>
  stored ?? { kind: 'ready', id: pictureFromName(name) };

export const samePicture = (a: StoredPicture, b: StoredPicture) =>
  a.kind === 'ready' ? b.kind === 'ready' && a.id === b.id : b.kind === 'photo' && a.jpeg === b.jpeg;

export const toWrite = (picture: StoredPicture): PictureWrite =>
  picture.kind === 'ready' ? { pic: picture.id } : { jpeg: picture.jpeg, by: picture.by };
