import { getApp } from '@react-native-firebase/app';
import { getDatabase, onValue, ref, remove, serverTimestamp, set } from '@react-native-firebase/database';
import { AuthorizationStatus, getMessaging, hasPermission, requestPermission } from '@react-native-firebase/messaging';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';

import { alertRecord, type AlertChoice, type CircleRead, readAlertChoices } from '@/data/alertsModel';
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

type CirclePart = { name?: string; members?: CircleMember[]; places?: CircleRead['places'] };

/**
 * Every circle the signed-in person is in, with its name, members and places, as they may read them. Null until each
 * circle's three reads are in. A circle whose reads are refused (left a moment ago) drops out rather than failing.
 */
export function useMyCircles(uid: string): { circles: CircleRead[] | null; error: Error | null } {
  const { cids, error: idsError } = useMyCircleIds(uid || null);
  const [parts, setParts] = useState<Record<string, CirclePart>>({});
  const [refused, setRefused] = useState<Record<string, true>>({});
  const [error, setError] = useState<Error | null>(null);
  const cidsKey = (cids ?? []).join(',');

  useEffect(() => {
    if (!cidsKey) return;
    const ids = cidsKey.split(',');
    const change = (cid: string, part: CirclePart) => setParts((now) => ({ ...now, [cid]: { ...now[cid], ...part } }));
    const failed = (cid: string) => (failure: Error) => {
      if ((failure as { code?: string }).code === 'database/permission-denied') {
        setRefused((now) => ({ ...now, [cid]: true }));
      } else setError(failure);
    };
    const stops: Unsubscribe[] = ids.flatMap((cid) => [
      watchCircleMeta(cid, (meta) => change(cid, { name: meta?.name ?? '' }), failed(cid)),
      watchCircleMembers(cid, (members) => change(cid, { members }), failed(cid)),
      watchCirclePlaces(
        cid,
        (places) => change(cid, { places: places.map(({ pid, name, kind }) => ({ pid, name, kind })) }),
        failed(cid),
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [cidsKey]);

  if (idsError) return { circles: null, error: idsError };
  if (cids === null) return { circles: null, error };
  const open = cids.filter((cid) => !refused[cid]);
  const ready = open.every((cid) => {
    const part = parts[cid];
    return part?.name !== undefined && part.members !== undefined && part.places !== undefined;
  });
  if (!ready) return { circles: null, error };
  return {
    circles: open.map((cid) => ({
      cid,
      name: parts[cid].name ?? '',
      members: parts[cid].members ?? [],
      places: parts[cid].places ?? [],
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
 * Whether this phone shows Waybi's push messages, read again whenever the app comes back to the front (the person may
 * have turned them on in the phone's settings). `turnOn` asks, and opens the settings when the phone won't ask again.
 */
export function useNotificationsAllowed(): { allowed: boolean | null; turnOn: () => Promise<void> } {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const check = useCallback(
    () =>
      hasPermission(getMessaging(getApp()))
        .then((status) => setAllowed(isAllowed(status)))
        .catch(() => setAllowed(null)),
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
      const answer =
        Number(Platform.Version) >= 33
          ? await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
          : PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      if (answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) await Linking.openSettings();
      await check();
      return;
    }
    const status = await requestPermission(getMessaging(getApp()));
    if (isAllowed(status)) setAllowed(true);
    else await Linking.openSettings();
  }, [check]);
  return { allowed, turnOn };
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
