import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp } from '@react-native-firebase/app';
import { getDatabase, onValue, ref, remove, serverTimestamp, set } from '@react-native-firebase/database';
import { AuthorizationStatus, getMessaging, hasPermission, requestPermission } from '@react-native-firebase/messaging';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';

import { alertRecord, type AlertChoice, type CircleRead, readAlertChoices } from '@/data/alertsModel';
import { watchArrivalsOn } from '@/data/arrivals';
import { useMyCircleIds } from '@/data/circles';
import { watchMyQuietPlaces, watchCirclePlaces } from '@/data/places';
import { type CircleMember, watchCircleMembers, watchCircleMeta } from '@/data/sharing';

// The alerts screens' reads and writes (MVP 16). A viewer's choices live at `waybi/alertsFor/{viewer}/{owner}/{pid}`,
// written only by the viewer; the server reads them when a visit comes in (functions/src/apps/waybi/visitAlerts.ts).
// What is shown is worked out in `alertsModel.ts`.

type Unsubscribe = () => void;

/** The viewer's alerts about one person, by place id; null until read. */
export function useAlertChoices(
  viewerUid: string,
  ownerUid: string,
): { choices: Record<string, AlertChoice> | null; error: Error | null } {
  const key = `${viewerUid}/${ownerUid}`;
  const [state, setState] = useState<{
    key: string;
    choices: Record<string, AlertChoice> | null;
    error: Error | null;
  }>({ key: '', choices: null, error: null });
  useEffect(() => {
    if (!viewerUid || !ownerUid) return;
    return onValue(
      ref(getDatabase(), `waybi/alertsFor/${viewerUid}/${ownerUid}`),
      (snapshot) => setState({ key, choices: readAlertChoices(snapshot.val()), error: null }),
      (error) => setState({ key, choices: null, error }),
    );
  }, [viewerUid, ownerUid, key]);
  return state.key === key ? { choices: state.choices, error: state.error } : { choices: null, error: null };
}

/** Saves one place's alerts; with both off the record goes, as the server reads a missing record as off. */
export function setAlertChoice(viewerUid: string, ownerUid: string, pid: string, choice: AlertChoice): Promise<void> {
  const at = ref(getDatabase(), `waybi/alertsFor/${viewerUid}/${ownerUid}/${pid}`);
  const record = alertRecord(choice, serverTimestamp());
  return record ? set(at, record) : remove(at);
}

type CirclePart = {
  name?: string;
  members?: CircleMember[];
  places?: CircleRead['places'];
  arrivalsOn?: CircleRead['arrivalsOn'];
};

/**
 * Every circle the signed-in person is in, with its name, members and places, as they may read them. Null until each
 * circle's four reads are in. A circle whose reads are refused (left a moment ago) drops out rather than failing.
 */
export function useMyCircles(uid: string): { circles: CircleRead[] | null; error: Error | null } {
  const { cids, error: idsError } = useMyCircleIds(uid || null);
  const [parts, setParts] = useState<Record<string, CirclePart>>({});
  // Refusals and errors belong to the circle list they came from: once it changes (left, or joined again), each
  // circle is read afresh, so a circle refused a moment after leaving shows again when the person rejoins it.
  const [failures, setFailures] = useState<{ key: string; refused: Record<string, true>; error: Error | null }>({
    key: '',
    refused: {},
    error: null,
  });
  const cidsKey = (cids ?? []).join(',');
  const refused = failures.key === cidsKey ? failures.refused : {};
  const error = failures.key === cidsKey ? failures.error : null;

  useEffect(() => {
    if (!cidsKey) return;
    const ids = cidsKey.split(',');
    const change = (cid: string, part: CirclePart) => setParts((now) => ({ ...now, [cid]: { ...now[cid], ...part } }));
    const failed = (cid: string) => (failure: Error) => {
      const isRefused = (failure as { code?: string }).code === 'database/permission-denied';
      setFailures((now) => {
        const mine = now.key === cidsKey ? now : { key: cidsKey, refused: {}, error: null };
        return isRefused ? { ...mine, refused: { ...mine.refused, [cid]: true } } : { ...mine, error: failure };
      });
    };
    const stops: Unsubscribe[] = ids.flatMap((cid) => [
      watchCircleMeta(cid, (meta) => change(cid, { name: meta?.name ?? '' }), failed(cid)),
      watchCircleMembers(cid, (members) => change(cid, { members }), failed(cid)),
      watchCirclePlaces(
        cid,
        (places) =>
          change(cid, {
            places: places.map(({ pid, name, kind, createdBy, addedByName, lat, lng, radiusM }) => ({
              pid,
              name,
              kind,
              createdBy,
              addedByName,
              lat,
              lng,
              radiusM,
            })),
          }),
        failed(cid),
      ),
      // Not readable counts as off for everyone, never as a circle to leave out.
      watchArrivalsOn(cid, (arrivalsOn) => change(cid, { arrivalsOn }), (failure) => {
        console.warn('Waybi could not read whose arrivals are on', failure);
        change(cid, { arrivalsOn: {} });
      }),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [cidsKey]);

  if (idsError) return { circles: null, error: idsError };
  if (cids === null) return { circles: null, error };
  const open = cids.filter((cid) => !refused[cid]);
  const ready = open.every((cid) => {
    const part = parts[cid];
    return (
      part?.name !== undefined &&
      part.members !== undefined &&
      part.places !== undefined &&
      part.arrivalsOn !== undefined
    );
  });
  if (!ready) return { circles: null, error };
  return {
    circles: open.map((cid) => ({
      cid,
      name: parts[cid].name ?? '',
      members: parts[cid].members ?? [],
      places: parts[cid].places ?? [],
      arrivalsOn: parts[cid].arrivalsOn ?? {},
    })),
    error,
  };
}

/** The signed-in person's "People can hear when I'm here" switches that are off, by circle; null until read. */
export function useMyQuietPlaces(uid: string): { quiet: Record<string, string[]> | null; error: Error | null } {
  const [state, setState] = useState<{ quiet: Record<string, string[]> | null; error: Error | null }>({
    quiet: null,
    error: null,
  });
  useEffect(() => {
    if (!uid) return;
    return watchMyQuietPlaces(
      uid,
      (quiet) => setState({ quiet, error: null }),
      (error) => setState({ quiet: null, error }),
    );
  }, [uid]);
  return state;
}

const isAllowed = (status: number) =>
  status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;

/**
 * Whether this phone shows Waybi's push messages: `not-asked` while the phone has never asked (iOS's NOT_DETERMINED,
 * or Android 13 and later before Waybi's first ask), `off` once the person said no or turned them off in the phone's
 * settings; null until read.
 */
export type NotificationsState = 'allowed' | 'not-asked' | 'off' | null;

// Android can't say whether it has asked for POST_NOTIFICATIONS, so the phone keeps the last answer to Waybi's ask:
// `denied` (it may ask again) or `never_ask_again` (only the settings can turn them on now).
const ANDROID_ASKED_KEY = 'waybi:notifications-asked';
const asksOnAndroid = () => Platform.OS === 'android' && Number(Platform.Version) >= 33;

async function readState(): Promise<NotificationsState> {
  const status = await hasPermission(getMessaging(getApp()));
  if (isAllowed(status)) return 'allowed';
  if (Platform.OS === 'ios') return status === AuthorizationStatus.NOT_DETERMINED ? 'not-asked' : 'off';
  if (!asksOnAndroid()) return 'off';
  return (await AsyncStorage.getItem(ANDROID_ASKED_KEY)) ? 'off' : 'not-asked';
}

/**
 * Whether this phone shows Waybi's push messages, read again whenever the app comes back to the front (the person may
 * have turned them on in the phone's settings). `turnOn` asks; it opens the settings only when the phone won't ask
 * (it was already off before the tap), never right after the person answered "Don't allow".
 */
export function useNotificationsAllowed(): { notifications: NotificationsState; turnOn: () => Promise<void> } {
  const [notifications, setNotifications] = useState<NotificationsState>(null);
  const check = useCallback(
    () =>
      readState()
        .then(setNotifications)
        .catch(() => setNotifications(null)),
    [],
  );
  useEffect(() => {
    void check();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    return () => subscription.remove();
  }, [check]);
  const turnOn = useCallback(async () => {
    // Firebase's ask does nothing on Android, where the phone asks for POST_NOTIFICATIONS from Android 13 on.
    if (Platform.OS === 'android') {
      const lastAnswer = asksOnAndroid() ? await AsyncStorage.getItem(ANDROID_ASKED_KEY) : null;
      if (!asksOnAndroid() || lastAnswer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        await Linking.openSettings();
      } else {
        const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        if (answer !== PermissionsAndroid.RESULTS.GRANTED) await AsyncStorage.setItem(ANDROID_ASKED_KEY, answer);
      }
      await check();
      return;
    }
    const before = await hasPermission(getMessaging(getApp()));
    if (before === AuthorizationStatus.DENIED) {
      // iOS asks only once; after that only the settings can turn them on.
      await Linking.openSettings();
      return;
    }
    const status = await requestPermission(getMessaging(getApp()));
    setNotifications(isAllowed(status) ? 'allowed' : 'off');
  }, [check]);
  return { notifications, turnOn };
}

/** This phone's time, moved on each minute, so a break that ends while a screen is open shows as ended. */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
