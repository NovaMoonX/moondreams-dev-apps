import { hasBlockedWord } from '../../vendor/waybiWords/words.js';
import { readMemberRecord } from './sharingGrants.js';
import {
  MAX_CIRCLES_PER_PERSON,
  MAX_MEMBERS_PER_CIRCLE,
  removeCircleInvites,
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
/** Wrong codes one person can try in an hour, so the codes can't be guessed by trying them all. */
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

/** The sharing store, plus a multi-path update that lands every path together or none. */
export type InviteStore = SharingStore & {
  update: (values: Record<string, unknown>) => Promise<void>;
};

export type InviteContext = {
  store: InviteStore;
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

/**
 * The name others are shown: none when it has a word Waybi doesn't allow. A report about a person keeps the name as it
 * is (personReports.ts), since the name can be what's wrong.
 */
export const nameForOthers = (value: unknown): string | null => {
  const name = cleanName(value);
  return name === null || hasBlockedWord(name) ? null : name;
};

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
  const inviterName = cleanName(asRecord(me).name) ?? name;

  const attempt = async (
    left: number,
  ): Promise<{ code: string; expiresAt: number }> => {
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
      inviterName,
      createdAt: now,
      expiresAt: now + INVITE_LIFETIME_MS,
      usesLeft: INVITE_USES,
    };
    const code = await claimFreshCode(store, invite, randomCode);
    // Two members asking at once each claim a code; only one finds the circle's entry as it read it (or empty).
    const won = await store.transaction(
      `waybi/circleInvites/${cid}`,
      (stored) => {
        const storedCode = asRecord(stored).code;
        return typeof storedCode !== 'string' || storedCode === currentCode
          ? { code, expiresAt: invite.expiresAt }
          : undefined;
      },
    );
    if (!won) {
      await store.write(`waybi/invites/${code}`, null);
      if (left <= 1) throw new Error("The circle's code kept changing");
      return attempt(left - 1);
    }
    if (currentCode) await store.write(`waybi/invites/${currentCode}`, null);
    const [stillMeta, stillMe] = await Promise.all([
      store.read(`waybi/circles/${cid}/meta`),
      store.read(`waybi/circles/${cid}/members/${uid}`),
    ]);
    // A circle removed meanwhile takes its code with it, as its removal does.
    if (stillMeta === null) {
      await removeCircleInvites(store, cid);
      throw new InviteRefusal('gone');
    }
    // Someone taken out of the circle meanwhile never gets a code that would let them back in.
    if (readMemberRecord(stillMe) === null) {
      await withdrawCode(store, cid, code);
      throw new InviteRefusal('not-a-member');
    }
    return { code, expiresAt: invite.expiresAt };
  };
  return attempt(3);
}

/** Takes one code back, leaving the circle's entry alone when a newer code has replaced it. */
async function withdrawCode(store: SharingStore, cid: string, code: string) {
  await store.write(`waybi/invites/${code}`, null);
  await store.transaction(`waybi/circleInvites/${cid}`, (stored) =>
    stored === null || asRecord(stored).code === code ? null : undefined,
  );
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

/**
 * Takes one of the caller's tries for the hour, in one transaction with the check, before any code is read, so calls
 * made at once can't all pass a check that read the count before any of them added to it. False once they're used up.
 */
function takeATry(store: SharingStore, uid: string, now: number) {
  return store.transaction(`waybi/inviteMisses/${uid}`, (current) => {
    const { since, count } = asRecord(current);
    if (typeof since !== 'number' || now - since >= HOUR_MS)
      return { since: now, count: 1 };
    const used = typeof count === 'number' ? count : 0;
    return used >= MAX_MISSES_PER_HOUR ? undefined : { since, count: used + 1 };
  });
}

/** Gives back a try that found a code, so only wrong codes count toward the limit. */
function giveBackATry(store: SharingStore, uid: string, now: number) {
  return store.transaction(`waybi/inviteMisses/${uid}`, (current) => {
    if (current === null) return null;
    const { since, count } = asRecord(current);
    return typeof since === 'number' &&
      now - since < HOUR_MS &&
      typeof count === 'number' &&
      count > 0
      ? { since, count: count - 1 }
      : undefined;
  });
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
  if (!(await takeATry(store, uid, now)))
    throw new InviteRefusal('too-many-tries');
  const invite = readInvite(await store.read(`waybi/invites/${code}`));
  if (invite === null) throw new InviteRefusal('unknown');
  await giveBackATry(store, uid, now);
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
 * circle list in one update. The sharing trigger works out the grants, and undoes a join that slipped past a cap meanwhile.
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
  // One update, so the person is never in the circle without it on their own list, or the other way round.
  await store.update({
    [`waybi/circles/${look.cid}/members/${uid}`]: {
      joinedAt: now,
      level: 'places',
      ...(name ? { name } : {}),
    },
    [`waybi/userCircles/${uid}/${look.cid}`]: true,
  });
  return { ...look, memberCount: look.memberCount + 1 };
}
