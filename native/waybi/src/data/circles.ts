import type { User } from '@react-native-firebase/auth';
import {
  getDatabase,
  push,
  ref,
  serverTimestamp,
  update,
} from '@react-native-firebase/database';
import { useEffect, useState } from 'react';
import { Share } from 'react-native';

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

/** The three choices for what a circle sees, in the words of the canvas (never the level's own name). */
export const LEVEL_CHOICES: readonly {
  level: SharingLevel;
  title: string;
  body: string;
  chip: string;
}[] = [
  {
    level: 'live',
    title: 'They see you on the map',
    body: 'Your dot moves as you do, whenever they look.',
    chip: 'On the map',
  },
  {
    level: 'places',
    title: 'They hear when you come and go',
    body: 'No dot. They get a note when you get to or leave places you share, like home.',
    chip: 'Arrive & leave',
  },
  {
    level: 'nothing',
    title: "They don't see where you are",
    body: 'You stay in the circle and can still see them.',
    chip: 'Hidden',
  },
];

/** The name a circle shows for the signed-in person: their sign-in name, never an email address. */
export function memberName(user: User): string | null {
  const name = user.displayName?.trim() ?? '';
  return name.length > 0 && !name.includes('@')
    ? name.slice(0, CIRCLE_NAME_LIMIT)
    : null;
}

/** Makes a circle with only the signed-in person in it, at the level they picked. Resolves to its id. */
export async function createCircle(
  user: User,
  name: string,
  level: SharingLevel,
  circleCount: number,
): Promise<string> {
  if (circleCount >= MAX_CIRCLES_PER_PERSON)
    throw new Error(
      `Already in ${circleCount} circles; the most is ${MAX_CIRCLES_PER_PERSON}`,
    );
  const db = getDatabase();
  const cid = push(ref(db, 'waybi/circles')).key;
  if (!cid) throw new Error('The database gave no id for a new circle');
  const myName = memberName(user);
  await update(ref(db, 'waybi'), {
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
  return cid;
}

/** Changes what one circle sees of the signed-in person. */
export const setMyLevel = (uid: string, cid: string, level: SharingLevel) =>
  update(ref(getDatabase(), `waybi/circles/${cid}/members/${uid}`), { level });

/** Leaves a circle: the person's record and their own list entry go together, so nobody there sees them after. */
export const leaveCircle = (uid: string, cid: string) =>
  update(ref(getDatabase(), 'waybi'), {
    [`circles/${cid}/members/${uid}`]: null,
    [`userCircles/${uid}/${cid}`]: null,
  });

/** A code as people read it: K7Q-4MD. */
export const formatCode = (code: string) =>
  code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;

/** What someone typed or a link carried, as the six characters of a code; spaces, dashes and case don't matter. */
export const cleanCode = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

/** The link that opens **Join with an invite** with the code filled in. */
export const inviteLink = (code: string) => `waybi://join/${code}`;

export type Invite = { code: string; expiresAt: number };

/** The circle's invite code: the one already out, or a new one once that runs out. */
export const getInvite = (cid: string) =>
  callFunction<Invite>('createWaybiInvite', { cid });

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

/** Opens the phone's share sheet with the link and the code, for someone without the app to read too. */
export const shareInvite = (circleName: string, code: string) =>
  Share.share({
    message: `Join ${circleName} on Waybi, so we can see where each other are. Open ${inviteLink(code)} on your phone, or type the code ${formatCode(code)} in Waybi.`,
  });

/** The line shown when an invite can't be used, from the server's reason (never its message). */
export function inviteFailure(error: unknown, fallback: string): string {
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
    return "Couldn't reach Waybi. Check your connection and try again.";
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
    const stopMeta = watchCircleMeta(cid, (meta) => change({ meta }), failed);
    const stopMembers = watchCircleMembers(
      cid,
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

/** "7 people", "Just you", "You and Ash". */
export function peopleLine(members: CircleMember[], myUid: string): string {
  if (members.length <= 1) return 'Just you';
  if (members.length === 2) {
    const other = members.find((member) => member.uid !== myUid);
    return other?.name ? `You and ${other.name}` : '2 people';
  }
  return `${members.length} people`;
}
