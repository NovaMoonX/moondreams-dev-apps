import { useCallback, useEffect, useRef, useState } from 'react';

import { callFunction } from '@/lib/firebase/callable';

import {
  afterSaying,
  type InView,
  LOOK_AFTER_MS,
  type LookKind,
  looksDue,
  type Said,
  shouldSay,
  stillInView,
} from './lookedModel';
import { markTold, useTold } from './told';

/**
 * Tells the server whose spot this person looked at (#1771), from the map: `seen` is everyone in clear view now, and
 * `openUid` whose page is open, with a spot on it. The server decides what counts.
 *
 * Nothing is said before the person has been told that people can see when they look: `isTelling` is true the first
 * time a look would count, on the map or by opening someone, until they close the message (LookedTold.tsx). A look that
 * couldn't be sent is dropped, never sent later, since it would be counted at the wrong time.
 */
export function useLooks({
  me,
  inFront,
  seen,
  openUid,
}: {
  me: string | null;
  inFront: boolean;
  seen: string[];
  openUid: string | null;
}): { isTelling: boolean; onTold: () => void } {
  const told = useTold(me);
  const said = useRef<Said>({});
  const inView = useRef<InView>({});

  // Another account on this phone starts with a clean slate.
  const account = useRef(me);
  useEffect(() => {
    if (account.current === me) return;
    account.current = me;
    said.current = {};
    inView.current = {};
  }, [me]);

  const say = useCallback((uids: string[], kind: LookKind) => {
    const people = uids.filter((uid) => shouldSay(said.current, uid, kind, Date.now()));
    if (people.length === 0) return;
    said.current = afterSaying(said.current, people, kind, Date.now());
    callFunction('noteWaybiLooks', { people, kind }).catch((error: unknown) =>
      console.warn("Waybi couldn't say whose spot was looked at", error),
    );
  }, []);

  const isLooking = told !== null && inFront && me !== null;
  const isOn = isLooking && told;
  // Not told yet, and someone was in clear view long enough for a look: the message is due, and stays until it's read.
  const [wouldCount, setWouldCount] = useState<string | null>(null);
  const seenKey = isLooking ? [...seen].sort().join(',') : '';
  useEffect(() => {
    inView.current = stillInView(inView.current, seenKey ? seenKey.split(',') : [], Date.now());
    let timer: ReturnType<typeof setTimeout> | null = null;
    const next = () => {
      const { due, waitMs } = looksDue(inView.current, said.current, Date.now());
      if (due.length > 0 && !isOn) {
        setWouldCount(me);
        return;
      }
      if (due.length > 0) say(due, 'seen');
      const wait = due.length > 0 ? looksDue(inView.current, said.current, Date.now()).waitMs : waitMs;
      timer = wait === null ? null : setTimeout(next, Math.max(wait, 250));
    };
    next();
    return () => {
      if (timer !== null) clearTimeout(timer);
    };
  }, [seenKey, isOn, me, say]);

  // Opening someone is a look at once. Coming back to Waybi with them still open is one after 5 seconds.
  const openedBefore = useRef<string | null>(null);
  useEffect(() => {
    if (!isOn || openUid === null) {
      if (openUid === null) openedBefore.current = null;
      return undefined;
    }
    if (openedBefore.current !== openUid) {
      openedBefore.current = openUid;
      say([openUid], 'opened');
      return undefined;
    }
    const timer = setTimeout(() => say([openUid], 'opened'), LOOK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isOn, openUid, say]);

  return {
    isTelling: told === false && inFront && (openUid !== null || (wouldCount !== null && wouldCount === me)),
    onTold: () => {
      if (me !== null) markTold(me);
    },
  };
}
