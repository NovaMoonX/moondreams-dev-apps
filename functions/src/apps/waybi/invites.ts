import { readMemberRecord } from './sharingGrants.js';
import {
  MAX_CIRCLES_PER_PERSON,
  MAX_MEMBERS_PER_CIRCLE,
  type SharingStore,
} from './sharingSync.js';

// Invites to a Waybi circle: a six-character code (read out, or carried by a link), kept where only the server reads
// it. A code lasts a week and lets in a set number of people; a circle has one code at a time, so asking again gives
// the same one until it runs out. A join goes in at "Arrive & leave", and the person picks their level next.

/** The letters and digits a code is made of: none that read alike (0 and O, 1, I and L). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
/** A code that has less than this left is replaced rather than handed out again. */
const REISSUE_BEFORE_MS = 24 * 60 * 60 * 1000;
export const INVITE_USES = 20;
/** Unknown codes one person can try in an hour, so the codes can't be guessed by trying them all. */
export const MAX_MISSES_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;
const CID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const NAME_LIMIT = 60;

/** `waybi/invites/{code}`, Admin SDK only. */
export type InviteRecord = {
  cid: string;
  createdBy: string;
  inviterName: string | null;
  createdAt: number;
  expiresAt: number;
  usesLeft: number;
};

export type RefusalReason =
  | 'bad-code'
  | 'unknown'
  | 'expired'
  | 'used-up'
  | 'gone'
  | 'too-many-tries'
  | 'not-a-member'
  | 'too-many-circles'
  | 'circle-full';

type RefusalCode =
  | 'invalid-argument'
  | 'not-found'
  | 'permission-denied'
  | 'resource-exhausted'
  | 'failed-precondition';

const CODE_FOR: Record<RefusalReason, RefusalCode> = {
  'bad-code': 'invalid-argument',
  unknown: 'not-found',
  expired: 'not-found',
  'used-up': 'not-found',
  gone: 'not-found',
  'too-many-tries': 'resource-exhausted',
  'not-a-member': 'permission-denied',
  'too-many-circles': 'failed-precondition',
  'circle-full': 'failed-precondition',
};

/** A refusal the callable turns into an HttpsError, with `reason` in its details for the phone's own copy. */
export class InviteRefusal extends Error {
  readonly code: RefusalCode;
  constructor(readonly reason: RefusalReason) {
    super(`Invite refused: ${reason}`);
    this.code = CODE_FOR[reason];
  }
}

export type InviteContext = {
  store: SharingStore;
  uid: string;
  now: number;
  /** The caller's name from their sign-in, shown to the circle; null when the account has none. */
  name: string | null;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** A typed or linked code with spaces, dashes and case ignored, or null when it can't be one. */
export function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const code = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH &&
    [...code].every((char) => CODE_ALPHABET.includes(char))
    ? code
    : null;
}

export const cleanName = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 && !value.includes('@')
    ? value.trim().slice(0, NAME_LIMIT)
    : null;

function readInvite(value: unknown): InviteRecord | null {
  const r = asRecord(value);
  return typeof r.cid === 'string' &&
    typeof r.createdBy === 'string' &&
    typeof r.expiresAt === 'number' &&
    typeof r.usesLeft === 'number' &&
    typeof r.createdAt === 'number'
    ? {
        cid: r.cid,
        createdBy: r.createdBy,
        inviterName: typeof r.inviterName === 'string' ? r.inviterName : null,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        usesLeft: r.usesLeft,
      }
    : null;
}

/** A circle's current code, or the one to hand out in its place: `{ code, expiresAt }`. */
export async function issueInvite(
  { store, uid, now, name }: InviteContext,
  cid: unknown,
  randomCode: () => string,
): Promise<{ code: string; expiresAt: number }> {
  if (typeof cid !== 'string' || !CID_PATTERN.test(cid))
    throw new InviteRefusal('gone');
  const [me, meta] = await Promise.all([
    store.read(`waybi/circles/${cid}/members/${uid}`),
    store.read(`waybi/circles/${cid}/meta`),
  ]);
  if (readMemberRecord(me) === null) throw new InviteRefusal('not-a-member');
  if (meta === null) throw new InviteRefusal('gone');

  const current = asRecord(await store.read(`waybi/circleInvites/${cid}`));
  const currentCode = typeof current.code === 'string' ? current.code : null;
  const existing = currentCode
    ? readInvite(await store.read(`waybi/invites/${currentCode}`))
    : null;
  if (
    currentCode &&
    existing &&
    existing.cid === cid &&
    existing.usesLeft > 0 &&
    existing.expiresAt - now > REISSUE_BEFORE_MS
  )
    return { code: currentCode, expiresAt: existing.expiresAt };

  const invite: InviteRecord = {
    cid,
    createdBy: uid,
    inviterName: cleanName(asRecord(me).name) ?? name,
    createdAt: now,
    expiresAt: now + INVITE_LIFETIME_MS,
    usesLeft: INVITE_USES,
  };
  const code = await claimFreshCode(store, invite, randomCode);
  await store.write(`waybi/circleInvites/${cid}`, {
    code,
    expiresAt: invite.expiresAt,
  });
  if (currentCode) await store.write(`waybi/invites/${currentCode}`, null);
  return { code, expiresAt: invite.expiresAt };
}

async function claimFreshCode(
  store: SharingStore,
  invite: InviteRecord,
  randomCode: () => string,
): Promise<string> {
  const attempt = async (left: number): Promise<string> => {
    const code = randomCode();
    const claimed = await store.transaction(
      `waybi/invites/${code}`,
      (current) => (current === null ? invite : undefined),
    );
    if (claimed) return code;
    if (left <= 1) throw new Error('No free invite code after several tries');
    return attempt(left - 1);
  };
  return attempt(5);
}

/** Counts a miss for the caller, and refuses once they have missed too often this hour. */
async function countMiss(store: SharingStore, uid: string, now: number) {
  await store.transaction(`waybi/inviteMisses/${uid}`, (current) => {
    const { since, count } = asRecord(current);
    const fresh = typeof since !== 'number' || now - since >= HOUR_MS;
    return fresh
      ? { since: now, count: 1 }
      : { since, count: (typeof count === 'number' ? count : 0) + 1 };
  });
}

async function tooManyMisses(store: SharingStore, uid: string, now: number) {
  const { since, count } = asRecord(
    await store.read(`waybi/inviteMisses/${uid}`),
  );
  return (
    typeof since === 'number' &&
    now - since < HOUR_MS &&
    typeof count === 'number' &&
    count >= MAX_MISSES_PER_HOUR
  );
}

export type InviteLook = {
  cid: string;
  name: string;
  inviterName: string | null;
  memberCount: number;
  alreadyIn: boolean;
};

/** What a code leads to, without joining: the circle's name, who invited and how many are in it. */
export async function lookUpInvite(
  { store, uid, now }: InviteContext,
  rawCode: unknown,
): Promise<{ code: string; invite: InviteRecord; look: InviteLook }> {
  const code = normalizeCode(rawCode);
  if (code === null) throw new InviteRefusal('bad-code');
  if (await tooManyMisses(store, uid, now))
    throw new InviteRefusal('too-many-tries');
  const invite = readInvite(await store.read(`waybi/invites/${code}`));
  if (invite === null) {
    await countMiss(store, uid, now);
    throw new InviteRefusal('unknown');
  }
  const [meta, members] = await Promise.all([
    store.read(`waybi/circles/${invite.cid}/meta`),
    store.read(`waybi/circles/${invite.cid}/members`),
  ]);
  const { name } = asRecord(meta);
  if (typeof name !== 'string') throw new InviteRefusal('gone');
  const roster = asRecord(members);
  const look = {
    cid: invite.cid,
    name,
    inviterName: invite.inviterName,
    memberCount: Object.keys(roster).length,
    alreadyIn: Object.hasOwn(roster, uid),
  };
  if (look.alreadyIn) return { code, invite, look };
  if (invite.expiresAt <= now) throw new InviteRefusal('expired');
  if (invite.usesLeft <= 0) throw new InviteRefusal('used-up');
  return { code, invite, look };
}

/**
 * Joins the caller to the code's circle: one use of the code, then their record at "Arrive & leave" and their own
 * circle list. The sharing trigger works out the grants, and undoes a join that slipped past a cap meanwhile.
 */
export async function redeemInvite(
  context: InviteContext,
  rawCode: unknown,
): Promise<InviteLook> {
  const { store, uid, now, name } = context;
  const { code, look } = await lookUpInvite(context, rawCode);
  if (look.alreadyIn) return look;
  const myCircles = Object.keys(
    asRecord(await store.read(`waybi/userCircles/${uid}`)),
  );
  if (myCircles.length >= MAX_CIRCLES_PER_PERSON)
    throw new InviteRefusal('too-many-circles');
  if (look.memberCount >= MAX_MEMBERS_PER_CIRCLE)
    throw new InviteRefusal('circle-full');

  // The update runs again with the stored value whenever its guess was wrong, so the last run is the one committed.
  let tookAUse = false;
  const committed = await store.transaction(
    `waybi/invites/${code}`,
    (current) => {
      const invite = readInvite(current);
      tookAUse =
        invite !== null && invite.usesLeft > 0 && invite.expiresAt > now;
      if (current === null) return null;
      return tookAUse && invite
        ? { ...asRecord(current), usesLeft: invite.usesLeft - 1 }
        : undefined;
    },
  );
  if (!committed || !tookAUse) throw new InviteRefusal('used-up');
  await store.write(`waybi/circles/${look.cid}/members/${uid}`, {
    joinedAt: now,
    level: 'places',
    ...(name ? { name } : {}),
  });
  await store.write(`waybi/userCircles/${uid}/${look.cid}`, true);
  return { ...look, memberCount: look.memberCount + 1 };
}
