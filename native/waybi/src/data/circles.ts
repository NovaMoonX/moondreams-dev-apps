import type { User } from '@react-native-firebase/auth';
import {
  getDatabase,
  onValue,
  push,
  ref,
  serverTimestamp,
  update,
} from '@react-native-firebase/database';
import { useEffect, useState } from 'react';
import { Share } from 'react-native';

import { INVITE_CODE_CHARS, inviteMessage, inviteUrl } from '@shared/waybi/invite';
import { hasBlockedWord } from '@shared/waybi/words';

import { forgetKnownCircle } from '@/circles/knownCirclesStore';
import { makeInviteCache } from '@/data/inviteCache';
import { dropWaitingChoices, sendChoice } from '@/data/pendingChoices';
import { watchPatiently } from '@/data/patientWatch';
import { CallableError, callFunction } from '@/lib/firebase/callable';

import {
  type CircleMember,
  type CircleMeta,
  MAX_CIRCLES_PER_PERSON,
  MAX_MEMBERS_PER_CIRCLE,
  type SharingLevel,
  watchCircleMembers,
  watchCircleMeta,
  watchMyCircleIds,
} from './sharing';

// Making, joining and leaving circles. A circle is made by the phone (the rules let a person make one with only
// themselves in it); joining goes through the invite callables, which keep the codes where nobody else reads them;
// leaving removes the person's own record, and the database rules stop every read through the circle at once.

/** The names offered under the name field on **Name your circle**. */
export const CIRCLE_NAME_SUGGESTIONS = [
  'Us two',
  'Family',
  'Friends',
  'Roommates',
] as const;

export const CIRCLE_NAME_LIMIT = 60;

/**
 * The four choices for what a circle sees, in the words of the canvas (never the level's own name). The last one
 * leads with what the person keeps, seeing their people, as well as what the circle no longer sees (owner, Dec 22).
 */
export const LEVEL_CHOICES: readonly {
  level: SharingLevel;
  title: string;
  body: string;
  chip: string;
}[] = [
  {
    level: 'stream',
    title: 'They see you move, live',
    body: 'Your dot moves with you, every few seconds while you travel. Uses more battery.',
    chip: 'Live',
  },
  {
    level: 'live',
    title: 'They see you on the map',
    body: 'Your dot moves as you do, whenever they look.',
    chip: 'On the map',
  },
  {
    level: 'places',
    title: 'They hear when you come and go',
    body: "No dot. They're notified when you get to or leave places you share, like home.",
    chip: 'Arrive & leave',
  },
  {
    level: 'nothing',
    title: "You see them, they don't see you",
    body: 'You stay in the circle and still see what they share with you, like their dot on the map.',
    chip: 'Hidden',
  },
];

/**
 * The name a circle shows for the signed-in person: their sign-in name, never an email address, and none when it has a
 * word Waybi doesn't allow (the server does the same when they join one).
 */
export function memberName(user: User): string | null {
  const name = user.displayName?.trim() ?? '';
  return name.length > 0 && !name.includes('@') && !hasBlockedWord(name)
    ? name.slice(0, CIRCLE_NAME_LIMIT)
    : null;
}

const CONNECT_WAIT_MS = 5_000;
const WRITE_WAIT_MS = 15_000;

/** A change that couldn't reach the database: nothing was sent, or what was sent wasn't confirmed in time. */
export class OfflineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OfflineError';
  }
}

export const OFFLINE_LINE =
  "Couldn't reach Waybi. Check your connection and try again.";

/**
 * Resolves once the phone is connected to the database, or rejects after a few seconds. Offline, the database would
 * queue a write and send it whenever the phone is back, long after the person was told it failed or gave up on it.
 */
export function whenConnected(): Promise<void> {
  return new Promise((resolve, reject) => {
    const state = { settled: false, said: 'gave no answer', stop: () => {} };
    const settle = (finish: () => void) => {
      if (state.settled) return;
      state.settled = true;
      clearTimeout(timer);
      state.stop();
      finish();
    };
    const timer = setTimeout(
      () =>
        settle(() =>
          reject(
            new OfflineError(
              // For the error's details: a phone out of touch and a phone that never heard back need different fixes.
              `Not connected to the database after ${CONNECT_WAIT_MS / 1000} s (it ${state.said})`,
            ),
          ),
        ),
      CONNECT_WAIT_MS,
    );
    state.stop = onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
      if (snapshot.val() === true) settle(resolve);
      else state.said = 'said it was offline';
    });
    if (state.settled) state.stop();
  });
}

/** `write`, or an `OfflineError` once it has gone unconfirmed for a while; the write itself still lands later. */
export const confirmedWithin = <T>(
  write: Promise<T>,
  what: string,
): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new OfflineError(
            `${what} wasn't confirmed within ${WRITE_WAIT_MS / 1000} s`,
          ),
        ),
      WRITE_WAIT_MS,
    );
    write.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

/** A circle being made: its id, and the write that makes it, which the caller waits on with `confirmedWithin`. */
export type CircleInTheMaking = { cid: string; written: Promise<void> };

/**
 * Starts making a circle with only the signed-in person in it, at the level they picked, once the phone is connected
 * (offline it refuses, so nothing is queued to land later).
 */
export async function startCircle(
  user: User,
  name: string,
  level: SharingLevel,
  circleCount: number,
): Promise<CircleInTheMaking> {
  if (circleCount >= MAX_CIRCLES_PER_PERSON)
    throw new Error(
      `Already in ${circleCount} circles; the most is ${MAX_CIRCLES_PER_PERSON}`,
    );
  await whenConnected();
  const db = getDatabase();
  const cid = push(ref(db, 'waybi/circles')).key;
  if (!cid) throw new Error('The database gave no id for a new circle');
  const myName = memberName(user);
  const written = update(ref(db, 'waybi'), {
    [`circles/${cid}/meta`]: {
      name: name.trim().slice(0, CIRCLE_NAME_LIMIT),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    },
    [`circles/${cid}/members/${user.uid}`]: {
      joinedAt: serverTimestamp(),
      level,
      ...(myName ? { name: myName } : {}),
    },
    [`userCircles/${user.uid}/${cid}`]: true,
  });
  return { cid, written };
}

/** Waits for a circle's write, telling the person when it takes too long. */
export const circleMade = ({ written }: CircleInTheMaking) =>
  confirmedWithin(written, 'Making the circle');

/**
 * Changes what one circle sees of the signed-in person. `was` is what it had before; the pick is kept on the phone
 * until the server has it, so a change made with no signal isn't lost if Waybi closes (#1832).
 */
export const setMyLevel = (uid: string, cid: string, level: SharingLevel, was: SharingLevel) =>
  sendChoice(uid, { cid, field: 'level', value: level, was, atMs: Date.now() });

/**
 * Leaves a circle: the person's record and their own list entry go together, so nobody there sees them after.
 * Refused offline; a leave sent just before the connection dropped still finishes once it's back.
 */
export async function leaveCircle(
  uid: string,
  cid: string,
  /** More writes under `waybi` that go in the same update, such as what happens to the person's places there. */
  alsoWrite: Record<string, unknown> = {},
) {
  await whenConnected();
  // Their own leaving isn't news: only being taken out is told (src/circles/RemovedFromCircle.tsx).
  await forgetKnownCircle(uid, cid);
  await confirmedWithin(
    update(ref(getDatabase(), 'waybi'), {
      ...alsoWrite,
      [`circles/${cid}/members/${uid}`]: null,
      [`userCircles/${uid}/${cid}`]: null,
    }),
    'Leaving the circle',
  );
  // A change still waiting for this circle has nowhere to go now.
  await dropWaitingChoices(uid, cid);
}

/** A code as people read it: K7Q-4MD. */
export const formatCode = (code: string) =>
  code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;

/** What someone typed or a link carried, as the six characters of a code; spaces, dashes and case don't matter. */
export const cleanCode = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

const CODE_CHARS = INVITE_CODE_CHARS;
const PASTED_CODE = [
  /JOIN\/([A-Z0-9]{6})(?![A-Z0-9])/,
  new RegExp(
    `(?:^|[^A-Z0-9])([${CODE_CHARS}]{3}-[${CODE_CHARS}]{3})(?![A-Z0-9])`,
  ),
  new RegExp(
    `(?:^|[^A-Z0-9])((?=[${CODE_CHARS}]*\\d)[${CODE_CHARS}]{6})(?![A-Z0-9])`,
  ),
];

/** What was typed into the code field: the code inside a pasted message or link, or the characters typed. */
export function codeFromText(value: string): string {
  if (value.length <= 8) return cleanCode(value);
  const upper = value.toUpperCase();
  const found = PASTED_CODE.map((pattern) => pattern.exec(upper)?.[1]).find(
    (match) => match !== undefined,
  );
  return cleanCode(found ?? value);
}

/**
 * The link that opens **Join with an invite** with the code filled in: an https link on the site (a tappable link in
 * any messaging app), which opens the app where it's installed and the invite page where it isn't.
 */
export const inviteLink = (code: string) => inviteUrl(code);

export type Invite = { code: string; expiresAt: number };

const invites = makeInviteCache((cid) =>
  callFunction<Invite>('createWaybiInvite', { cid }),
);

/**
 * The circle's invite code: the one already out, or a new one once that runs out. A request already on its way, or a
 * code fetched in the last few minutes, is reused (`inviteCache.ts`).
 */
export const getInvite = (cid: string) => invites.get(cid);

/** Starts fetching a circle's code for the screen that shows it next (a new circle's ready screen, Invite). */
export const prefetchInvite = (cid: string) => invites.prefetch(cid);

/** Drops the code this phone holds for a circle, once taking someone out has ended it on the server. */
export const forgetInvite = (cid: string) => invites.forget(cid);

export type InviteLook = {
  cid: string;
  name: string;
  inviterName: string | null;
  memberCount: number;
  alreadyIn: boolean;
};

/** What a code leads to, without joining. */
export const lookUpInvite = (code: string) =>
  callFunction<InviteLook>('redeemWaybiInvite', { code, preview: true });

/** Joins the code's circle; it lets the person in at "Arrive & leave", which the next screen offers to change. */
export const joinWithInvite = (code: string) =>
  callFunction<InviteLook>('redeemWaybiInvite', { code });

/**
 * Opens the phone's share sheet with the link and the code, for someone without the app to read too. It promises
 * nothing about what they'll see: each person chooses that once they're in.
 */
export const shareInvite = (circleName: string, code: string) =>
  Share.share({
    message: inviteMessage(circleName, code),
  });

/** A refusal the server gave a reason for (a wrong or ended code): trying the same again won't help. */
export const isInviteRefusal = (error: unknown) =>
  error instanceof CallableError && typeof error.details?.reason === 'string';

/** The line shown when an invite can't be used, from the server's reason (never its message). */
export function inviteFailure(error: unknown, fallback: string): string {
  if (error instanceof OfflineError) return OFFLINE_LINE;
  if (!(error instanceof CallableError)) return fallback;
  switch (error.details?.reason) {
    case 'unknown':
    case 'bad-code':
      return "That code didn't match a circle. Check it with the person who sent it.";
    case 'expired':
      return 'That code has ended. Ask for a new one.';
    case 'used-up':
      return 'That code has been used as many times as it can. Ask for a new one.';
    case 'gone':
      return 'That circle is no longer there.';
    case 'too-many-tries':
      return 'Too many codes tried. Wait an hour, then try again.';
    case 'too-many-circles':
      return `You're in ${MAX_CIRCLES_PER_PERSON} circles, the most there can be. Leave one to join this one.`;
    case 'circle-full':
      return `That circle has ${MAX_MEMBERS_PER_CIRCLE} people, the most it can hold.`;
    case 'not-a-member':
      return "You're no longer in this circle.";
  }
  if (
    error.code === 'functions/unavailable' ||
    error.code === 'functions/deadline-exceeded'
  )
    return OFFLINE_LINE;
  return fallback;
}

/** The signed-in person's circle ids; null until the first read. */
export function useMyCircleIds(uid: string | null): {
  cids: string[] | null;
  error: Error | null;
} {
  const [state, setState] = useState<{
    uid: string | null;
    cids: string[] | null;
    error: Error | null;
  }>({ uid: null, cids: null, error: null });
  useEffect(() => {
    if (!uid) return;
    return watchMyCircleIds(
      uid,
      (cids) => setState({ uid, cids, error: null }),
      (error) => setState({ uid, cids: null, error }),
    );
  }, [uid]);
  return state.uid === uid
    ? { cids: state.cids, error: state.error }
    : { cids: null, error: null };
}

export type CircleView = {
  meta: CircleMeta | null;
  members: CircleMember[] | null;
  error: Error | null;
};

const NO_CIRCLE: CircleView = { meta: null, members: null, error: null };

/** One circle's name and members, as its members read them; both null until read. */
export function useCircle(cid: string): CircleView {
  const [state, setState] = useState<CircleView & { cid: string | null }>({
    cid: null,
    meta: null,
    members: null,
    error: null,
  });
  useEffect(() => {
    const change = (part: Partial<CircleView>) =>
      setState((now) => ({
        ...(now.cid === cid ? now : NO_CIRCLE),
        ...part,
        cid,
      }));
    const failed = (error: Error) => change({ error });
    // Patient, like the map: a refused first read (just put back in the circle, a grant not written yet) is tried
    // again before the screen shows an error.
    const stopMeta = watchPatiently<CircleMeta | null>(
      (onValue, onError) => watchCircleMeta(cid, onValue, onError),
      (meta) => change({ meta }),
      failed,
    );
    const stopMembers = watchPatiently<CircleMember[]>(
      (onValue, onError) => watchCircleMembers(cid, onValue, onError),
      (members) => change({ members }),
      failed,
    );
    return () => {
      stopMeta();
      stopMembers();
    };
  }, [cid]);
  return state.cid === cid
    ? { meta: state.meta, members: state.members, error: state.error }
    : { meta: null, members: null, error: null };
}
