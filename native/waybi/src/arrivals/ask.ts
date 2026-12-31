import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { useMyCircles } from '@/data/alerts';
import type { CircleRead } from '@/data/alertsModel';
import { saveArrivalsAnswer, useArrivalsAnswer } from '@/data/arrivals';
import { arrivalsHold as hold } from '@/news/holdCards';
import { news } from '@/news/news';

import { type AskCircle, askState } from './arrivalsModel';

// When the question about arrivals shows on the map. It never comes over an invite, a notification or a missing
// permission (`holdCards`, src/news/holdCards.ts), and What's new waits for another visit once it has shown.

const shownKey = (uid: string) => `waybi:arrivals-asked:${uid}`;

/** A circle read as the question needs it: the person's own level there, and how many others are in it. */
export function askCircles(uid: string, circles: CircleRead[]): AskCircle[] {
  return circles.flatMap((circle) => {
    const me = circle.members.find((member) => member.uid === uid);
    return me
      ? [
          {
            name: circle.name,
            level: me.level,
            breakUntil: me.breakUntil,
            others: circle.members.length - 1,
            placeNames: circle.places.map((place) => place.name),
          },
        ]
      : [];
  });
}

/**
 * Whether the map shows the question now. `isOnScreen`: its card has room, so its 14 days start. `isBannerUp`: the map's
 * banner about a missing permission shows, and goes first.
 */
export function useArrivalsCard(uid: string | null, isOnScreen: boolean, isBannerUp: boolean): boolean {
  const { answer } = useArrivalsAnswer(uid);
  // The circles are read only while there's a question to ask, so nothing extra stays open once it's answered.
  const { circles } = useMyCircles(uid !== null && answer === null ? uid : '');
  const [shown, setShown] = useState<{ uid: string; atMs: number | null } | null>(null);
  const [held, setHeld] = useState(hold.isHeld());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => hold.subscribe(() => setHeld(hold.isHeld())), []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        hold.opened();
        setNowMs(Date.now());
      } else if (state === 'background') hold.left();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (uid === null) return;
    let isCurrent = true;
    AsyncStorage.getItem(shownKey(uid))
      .then((value) => {
        const atMs = value === null ? null : Number(value);
        if (isCurrent) setShown({ uid, atMs: atMs !== null && Number.isFinite(atMs) ? atMs : null });
      })
      // Not readable: no question this time, rather than one that could come back for ever.
      .catch((error: unknown) => console.warn('Waybi could not read when it asked about arrivals', error));
    return () => {
      isCurrent = false;
    };
  }, [uid]);

  const state = useMemo(
    () =>
      uid === null || circles === null || shown === null || shown.uid !== uid
        ? 'none'
        : askState({ answer, circles: askCircles(uid, circles), shownAtMs: shown.atMs, isBannerUp, nowMs }),
    [uid, circles, shown, answer, isBannerUp, nowMs],
  );
  const isAsking = state === 'ask' && !held;

  useEffect(() => {
    if (uid === null || state !== 'ranOut') return;
    // Two weeks with no answer counts as no, so a second phone doesn't ask again either.
    saveArrivalsAnswer(uid, false).catch((error: unknown) =>
      console.warn('Waybi could not save that the question about arrivals ran out', error),
    );
  }, [uid, state]);
  useEffect(() => {
    if (uid === null || !isAsking || !isOnScreen) return;
    news.hold();
    if (shown?.uid !== uid || shown.atMs !== null) return;
    const atMs = Date.now();
    AsyncStorage.setItem(shownKey(uid), String(atMs))
      .then(() => setShown({ uid, atMs }))
      .catch((error: unknown) => console.warn('Waybi could not save when it asked about arrivals', error));
  }, [uid, isAsking, isOnScreen, shown]);
  return isAsking;
}
