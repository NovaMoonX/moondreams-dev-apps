import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getDatabase,
  onValue,
  ref,
  remove,
  set,
  update,
} from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { callFunction } from '@/lib/firebase/callable';

import { readHistoryOff } from './historySharing';

// Who sees a person's day, and asking for one (owner, Dec 25, day history drawings 3 to 5). Day sharing stays off
// until the person says yes (`waybi/historyStart/{uid}`: the day of that first yes, and nothing before it is ever
// shared). Someone in a shared circle can ask to see their day (`askWaybiDay`); only the person's own Yes
// (`answerWaybiDay`) shares it with that one person, from that day on (`waybi/historyYes/{owner}/{viewer}`). A Not
// now is never told to the asker. The database rules and the server decide every read; this file only mirrors the
// shapes and calls the callables.

/** A yes, as `waybi/historyStart` and `waybi/historyYes` keep it: the day it counts from and when it was given. */
export type DayChoice = { day: string; at: number };

/** An ask to see someone's day (`waybi/historyAsks/{owner}/{asker}`), as the server keeps it; only the owner reads it whole. */
export type DayAsk = { askedAt: number; answer: 'yes' | 'notNow' | null };

/**
 * The asker's own view of their ask: only when they asked (`waybi/historyAsks/{owner}/{asker}/askedAt`). The rules
 * never let them read the answer, so a Not now and no answer look the same, even in the database; a Yes reaches them
 * through `waybi/historyYes/{owner}/{asker}`.
 */
export type MyAsk = { askedAt: number };

/** How long before someone can ask the same person again: the server's own limit (historyAsk.ts). */
export const DAY_ASK_GAP_MS = 7 * 24 * 60 * 60 * 1000;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

export function readDayChoice(value: unknown): DayChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const { day, at } = value as Record<string, unknown>;
  return typeof day === 'string' && DAY_KEY.test(day) && typeof at === 'number'
    ? { day, at }
    : null;
}

export function readDayAsk(value: unknown): DayAsk | null {
  if (typeof value !== 'object' || value === null) return null;
  const { askedAt, answer } = value as Record<string, unknown>;
  if (typeof askedAt !== 'number') return null;
  return {
    askedAt,
    answer: answer === 'yes' || answer === 'notNow' ? answer : null,
  };
}

export const readMyAsk = (value: unknown): MyAsk | null =>
  typeof value === 'number' ? { askedAt: value } : null;

/** Every open ask to the person, newest first: asked within the 7 days and not answered yet. */
export function openAsks(
  value: unknown,
  nowMs: number,
): { asker: string; askedAt: number }[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([asker, raw]) => {
      const ask = readDayAsk(raw);
      return ask &&
        ID.test(asker) &&
        ask.answer === null &&
        nowMs - ask.askedAt < DAY_ASK_GAP_MS
        ? [{ asker, askedAt: ask.askedAt }]
        : [];
    })
    .sort((a, b) => b.askedAt - a.askedAt);
}

/** Whether an ask still stands for the asker's button: "Asked" until the 7 days are up, whatever the answer. */
export const askStands = (ask: MyAsk | null, nowMs: number) =>
  ask !== null && nowMs - ask.askedAt < DAY_ASK_GAP_MS;

const checkId = (id: string, what: string) => {
  if (!ID.test(id)) throw new Error(`Day history: "${id}" is not a ${what} id`);
};

type Watched<T> = { value: T | undefined; error: Error | null };

function useWatch<T>(
  path: string | null,
  read: (value: unknown) => T,
): Watched<T> {
  const [state, setState] = useState<{ path: string | null } & Watched<T>>({
    path: null,
    value: undefined,
    error: null,
  });
  useEffect(() => {
    if (path === null) return;
    return onValue(
      ref(getDatabase(), path),
      (snapshot) =>
        setState({ path, value: read(snapshot.val()), error: null }),
      (error) => setState({ path, value: undefined, error }),
    );
    // `read` is a module-level function at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return state.path === path ? state : { value: undefined, error: null };
}

/** The person's own first yes to sharing their day; null while they haven't given one, undefined until read. */
export const useShareStart = (uid: string | null) =>
  useWatch(uid ? `waybi/historyStart/${uid}` : null, readDayChoice);

/** The person's own day history switches: who and which circles they turned it off for. */
export const useHistoryOff = (uid: string | null) =>
  useWatch(uid ? `waybi/historyOff/${uid}` : null, readHistoryOff);

/** The asks to see the person's day, as stored; read with `openAsks`. */
export const useAsksToMe = (uid: string | null) =>
  useWatch(uid ? `waybi/historyAsks/${uid}` : null, (value: unknown) => value);

/** When the person last asked `owner`, or null: the only part of their ask the rules let them read. */
export const useMyAsk = (uid: string | null, owner: string | null) =>
  useWatch(
    uid && owner ? `waybi/historyAsks/${owner}/${uid}/askedAt` : null,
    readMyAsk,
  );

/** A yes `owner` gave the person, or null. */
export const useYesToMe = (uid: string | null, owner: string | null) =>
  useWatch(
    uid && owner ? `waybi/historyYes/${owner}/${uid}` : null,
    readDayChoice,
  );

/**
 * The person's first yes to sharing their day, from today, with the circles they left unticked turned off. Writes the
 * switches first, so no circle they didn't pick ever gets a day in between. Days before today stay private.
 */
export async function startSharingMyDay(
  uid: string,
  today: string,
  offCircles: string[],
  onCircles: string[],
): Promise<void> {
  checkId(uid, 'person');
  if (!DAY_KEY.test(today))
    throw new Error(`Day history: "${today}" is not a YYYY-MM-DD day`);
  const changes: Record<string, true | null> = {};
  offCircles.forEach((cid) => {
    checkId(cid, 'circle');
    changes[`circles/${cid}`] = true;
  });
  onCircles.forEach((cid) => {
    checkId(cid, 'circle');
    changes[`circles/${cid}`] = null;
  });
  if (Object.keys(changes).length > 0)
    await update(ref(getDatabase(), `waybi/historyOff/${uid}`), changes);
  const start: DayChoice = { day: today, at: Date.now() };
  await set(ref(getDatabase(), `waybi/historyStart/${uid}`), start);
}

/** Ends a yes given to one person. They keep nothing: the server takes their grant back. */
export async function endYes(uid: string, viewer: string): Promise<void> {
  checkId(viewer, 'person');
  await remove(ref(getDatabase(), `waybi/historyYes/${uid}/${viewer}`));
}

/** Asks `owner` to share their day. The server keeps the limits; a refusal comes back as a `CallableError`. */
export const askToSeeDay = (owner: string) => {
  checkId(owner, 'person');
  return callFunction<{ asked: boolean }>('askWaybiDay', { to: owner });
};

/** The person's answer to `asker`'s ask: Yes shares their day with that one person, from today on. */
export const answerDayAsk = (asker: string, answer: 'yes' | 'notNow') => {
  checkId(asker, 'person');
  return callFunction<{ day: string | null }>('answerWaybiDay', {
    from: asker,
    answer,
  });
};

const nudgeKey = (uid: string) => `waybi.dayNudgeClosed.${uid}`;

/** Forgets on this phone that `uid` closed the map's "Share your day" card; signing out calls it (auth/signIn.ts). */
export const forgetDayNudge = (uid: string) =>
  AsyncStorage.removeItem(nudgeKey(uid));

/**
 * Whether the map's "Share your day" card was closed with ×: it comes once and never again on this phone (owner,
 * Dec 25). Undefined until read.
 */
export function useDayNudgeClosed(
  uid: string | null,
): [boolean | undefined, () => void] {
  const [closed, setClosed] = useState<{
    uid: string | null;
    value: boolean | undefined;
  }>({
    uid: null,
    value: undefined,
  });
  useEffect(() => {
    if (!uid) return;
    let live = true;
    AsyncStorage.getItem(nudgeKey(uid))
      .then((value) => live && setClosed({ uid, value: value === '1' }))
      .catch(() => live && setClosed({ uid, value: false }));
    return () => {
      live = false;
    };
  }, [uid]);
  const close = () => {
    if (!uid) return;
    setClosed({ uid, value: true });
    AsyncStorage.setItem(nudgeKey(uid), '1').catch(() => undefined);
  };
  return [closed.uid === uid ? closed.value : undefined, close];
}
