import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { addWaiting, afterTry, nextToSend, tryAgain, type WaitingReport } from '@shared/reports/outbox';
import type { HealthLog, ReportDetails } from '@shared/reports/details';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useShowError } from '@/debug/DebugDetails';
import { CallableError, callFunction } from '@/lib/firebase/callable';
import { createStore, useStore } from '@/lib/valueStore';

import type { ScreenPicture } from '../../modules/waybi-picture';

// Reports on their way to the server. Each is saved on the phone first and sent from there, so one made with no signal
// goes out later, even after Waybi was closed. The rules (when to try again, when to stop) are the shared, tested ones
// in packages/shared/src/reports/outbox.ts; this file keeps the list, the pictures and the sending.

export type Report = { words: string; details: ReportDetails; log: HealthLog; hasPicture: boolean };
export type Waiting = WaitingReport<Report>;
type Outbox = { uid: string | null; waiting: Waiting[] };

/** Why a report the server turned away won't be tried again; everything else is tried later. */
const NEVER_TAKEN = ['bad-report', 'too-long', 'deleting'];
const LOOK_AGAIN_MS = 30_000;

const outbox = createStore<Outbox>({ uid: null, waiting: [] });
/** Null until the phone has said whether it has a signal. */
const online = createStore<boolean | null>(null);
/** The last report the person sent in this run, for the thanks on **Your reports**. */
const lastSent = createStore<string | null>(null);

let backOnlineAtMs: number | null = null;
let isSending = false;
/** Who is signed in now, so a list read slowly never comes back after they signed out. */
let signedInUid: string | null = null;
let onRefused: (error: unknown) => void = () => undefined;

const storageKey = (uid: string) => `waybi.reports.${uid}`;
const pictureFolder = () => new Directory(Paths.document, 'problem-reports');
const pictureOf = (key: string) => new File(pictureFolder(), `${key}.jpg`);

function forgetPicture(key: string) {
  try {
    const file = pictureOf(key);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('Waybi could not delete a sent picture', error);
  }
}

// One save at a time, each writing the list as it is then, so an older list never lands on top of a newer one.
let saving: Promise<void> = Promise.resolve();
function save(uid: string): Promise<void> {
  const next = saving
    .catch(() => undefined)
    .then(() => {
      const { uid: owner, waiting } = outbox.get();
      if (owner !== uid) return undefined;
      return waiting.length === 0
        ? AsyncStorage.removeItem(storageKey(uid))
        : AsyncStorage.setItem(storageKey(uid), JSON.stringify(waiting));
    });
  saving = next;
  return next;
}

/** Changes the list and saves it; does nothing once someone else is signed in. */
async function change(uid: string, next: (waiting: Waiting[]) => Waiting[]) {
  const now = outbox.get();
  if (now.uid !== uid) return;
  const waiting = next(now.waiting);
  outbox.set({ uid, waiting });
  now.waiting.filter(({ key }) => !waiting.some((kept) => kept.key === key)).forEach(({ key }) => forgetPicture(key));
  await save(uid);
}

async function readWaiting(uid: string): Promise<Waiting[]> {
  const saved = await AsyncStorage.getItem(storageKey(uid));
  const list: unknown = saved === null ? [] : JSON.parse(saved);
  return Array.isArray(list) ? (list as Waiting[]) : [];
}

async function open(uid: string) {
  const waiting = await readWaiting(uid).catch((error: unknown) => {
    console.warn('Waybi could not read the reports waiting on this phone', error);
    return [];
  });
  if (signedInUid !== uid) return;
  // One made while the list was being read stays.
  const made = outbox.get().uid === uid ? outbox.get().waiting : [];
  const isNew = ({ key }: Waiting) => !waiting.some((kept) => kept.key === key);
  outbox.set({ uid, waiting: [...waiting, ...made.filter(isNew)] });
  void sendDue();
}

async function trySending(uid: string, { key, report }: Waiting): Promise<'sent' | 'refused' | 'later'> {
  try {
    const file = pictureOf(key);
    const picture = report.hasPicture && file.exists ? await file.base64() : null;
    // Never under someone else's account.
    if (signedInUid !== uid) return 'later';
    const { words, details, log } = report;
    await callFunction('sendWaybiReport', { key, words, picture, details, log });
    return 'sent';
  } catch (error) {
    const reason = error instanceof CallableError ? error.details?.reason : undefined;
    if (typeof reason !== 'string' || !NEVER_TAKEN.includes(reason)) {
      console.warn('A report could not be sent yet', error);
      return 'later';
    }
    // Before the list changes, or Your reports would thank them for a report nobody has.
    if (lastSent.get() === key) lastSent.set(null);
    if (signedInUid === uid) onRefused(error);
    return 'refused';
  }
}

/** Sends what is due, oldest first, one at a time. */
async function sendDue(): Promise<void> {
  const { uid, waiting } = outbox.get();
  if (isSending || uid === null || online.get() !== true) return;
  const next = nextToSend(waiting, Date.now(), backOnlineAtMs);
  if (next === null) return;
  isSending = true;
  const outcome = await trySending(uid, next);
  isSending = false;
  await change(uid, (all) => afterTry(all, next.key, outcome, Date.now())).catch((error: unknown) =>
    // Still right in memory. After a restart the server knows this report by its key and keeps only one.
    console.warn('Waybi could not save its waiting reports', error),
  );
  await sendDue();
}

/** `full` when too many wait already; the person sends or removes one first. */
export async function sendReport(
  uid: string,
  report: Omit<Report, 'hasPicture'>,
  picture: ScreenPicture | null,
): Promise<'kept' | 'full'> {
  if (outbox.get().uid !== uid) await open(uid);
  const key = randomUUID();
  const made = { key, madeAtMs: Date.now(), report: { ...report, hasPicture: picture !== null } };
  if (addWaiting(outbox.get().waiting, made) === null) return 'full';
  if (picture !== null) {
    pictureFolder().create({ intermediates: true, idempotent: true });
    await new File(picture.uri).copy(pictureOf(key));
  }
  try {
    await change(uid, (all) => addWaiting(all, made) ?? all);
  } catch (error) {
    // Never told "saved on your phone" when it isn't: it comes off again, and the form keeps the words.
    await change(uid, (all) => all.filter((waiting) => waiting.key !== key)).catch(() => undefined);
    throw error;
  }
  lastSent.set(key);
  void sendDue();
  return 'kept';
}

/** Starts a stuck report's tries over. */
export async function sendAgain(uid: string, key: string) {
  await change(uid, (all) => tryAgain(all, key));
  void sendDue();
}

export const removeWaiting = (uid: string, key: string) =>
  change(uid, (all) => all.filter((waiting) => waiting.key !== key));

/** Forgets every waiting report and its picture: the account is being deleted. */
export async function clearReports(uid: string) {
  if (outbox.get().uid !== uid) outbox.set({ uid, waiting: await readWaiting(uid).catch(() => []) });
  await change(uid, () => []);
}

export const isOnlineNow = () => online.get();
export const useIsOnline = () => useStore(online);

/** The reports still on this phone, newest first. */
export function useWaitingReports(uid: string | null): Waiting[] {
  const { uid: owner, waiting } = useStore(outbox);
  return owner === uid ? [...waiting].reverse() : [];
}

/** The key of the report sent just now, until **Your reports** is left. */
export const useLastSent = () => useStore(lastSent);
export const forgetLastSent = () => lastSent.set(null);

/** Runs at the root while someone is signed in: what waits goes out as soon as it can. */
export function useReportOutbox(uid: string | null) {
  const showError = useShowError();
  useEffect(() => {
    onRefused = (error) => showError('Waybi couldn’t take your report. Try sending it again.', error);
  }, [showError]);
  useEffect(() => {
    signedInUid = uid;
    if (uid === null) {
      outbox.set({ uid: null, waiting: [] });
      lastSent.set(null);
      return undefined;
    }
    void open(uid);
    const stop = onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
      const isBack = snapshot.val() === true;
      if (isBack && online.get() !== true) backOnlineAtMs = Date.now();
      online.set(isBack);
      void sendDue();
    });
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sendDue();
    });
    const timer = setInterval(() => void sendDue(), LOOK_AGAIN_MS);
    return () => {
      stop();
      front.remove();
      clearInterval(timer);
      online.set(null);
    };
  }, [uid]);
}
