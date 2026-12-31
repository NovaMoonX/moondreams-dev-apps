import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { WAYBI_SUPPORT_EMAIL } from '@shared/waybi/copy';
import { addWaiting, afterTry, looksOffline, MAX_TRIES, nextToSend, tryAgain, type WaitingReport } from '@shared/reports/outbox';
import type { HealthLog, ReportDetails } from '@shared/reports/details';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';

import { type ShowError, useShowError } from '@/debug/DebugDetails';
import { CallableError, callFunction } from '@/lib/firebase/callable';
import { createStore, useStore } from '@/lib/valueStore';

import type { ScreenPicture } from '../../modules/waybi-picture';

import { type AboutPerson, PERSON_GONE } from './personReport';

// Reports on their way to the server. Each is saved on the phone first and sent from there, so one made with no signal
// goes out later, even after Waybi was closed. The rules (when to try again, when to stop) are the shared, tested ones
// in packages/shared/src/reports/outbox.ts; this file keeps the list, the pictures and the sending.

export type Report = {
  words: string;
  /** Both null in a report about a person, which says nothing about the phone. */
  details: ReportDetails | null;
  log: HealthLog | null;
  hasPicture: boolean;
  /** Set in a report about a person. */
  about?: AboutPerson;
};
export type Waiting = WaitingReport<Report>;
type Outbox = { uid: string | null; waiting: Waiting[] };

/** Turned away for what is in it: trying again by itself won't help, so it stays for the person to decide. */
const NOT_TAKEN = ['bad-report', 'too-long'];
/** As long as the server itself works on one, for a picture on a weak signal. Words alone get the usual, shorter wait. */
const PICTURE_TIMEOUT_MS = 60_000;
const LOOK_AGAIN_MS = 30_000;
const WATCH_EVERY_MS = 1_000;

const outbox = createStore<Outbox>({ uid: null, waiting: [] });
/** Whether the database is connected; null until it has said. It also lets go after a minute with nothing to read, so
 * this being false is no reason to hold a report back. */
const connected = createStore<boolean | null>(null);
/** False from a send that gets no answer, or is slow to, until something reaches the server. */
const reached = createStore<boolean | null>(null);
/** The last report the person sent in this run, for the thanks on **Your reports**. */
const lastSent = createStore<string | null>(null);

let backOnlineAtMs: number | null = null;
let isSending = false;
/** Ends the send that is running, once it looks held up: with the signal back, a new try is quicker than the old one. */
let dropHeldUp: (() => void) | null = null;
/** Who is signed in now, so a list read slowly never comes back after they signed out. */
let signedInUid: string | null = null;
let tellPerson: ShowError = () => undefined;

const storageKey = (uid: string) => `waybi.reports.${uid}`;
const pictureFolder = (uid: string) => new Directory(Paths.document, 'problem-reports', uid);
const pictureName = (key: string) => `${key}.jpg`;
const pictureOf = (uid: string, key: string) => new File(pictureFolder(uid), pictureName(key));

/** Reports being saved right now: their pictures are on the phone a moment before the list has them. */
const beingSaved = new Set<string>();

/** Deletes every kept picture whose report isn't waiting any more, one left by a crash included. */
function sweepPictures(uid: string, waiting: readonly Waiting[]) {
  try {
    const folder = pictureFolder(uid);
    if (!folder.exists) return;
    const kept = new Set([...waiting.map(({ key }) => key), ...beingSaved].map(pictureName));
    folder
      .list()
      .filter((file) => !kept.has(file.name))
      .forEach((file) => file.delete());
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
  await save(uid);
  // Once the list is saved, so a report is never left pointing at a picture that has gone.
  const { uid: owner, waiting: left } = outbox.get();
  if (owner === uid) sweepPictures(uid, left);
}

async function readWaiting(uid: string): Promise<Waiting[]> {
  const saved = await AsyncStorage.getItem(storageKey(uid));
  try {
    const list: unknown = saved === null ? [] : JSON.parse(saved);
    return Array.isArray(list) ? (list as Waiting[]) : [];
  } catch {
    return [];
  }
}

/** Reads the list saved on the phone. When it can't be read it stays closed, so nothing new is saved over it. */
async function open(uid: string) {
  if (outbox.get().uid === uid) return;
  const waiting = await readWaiting(uid);
  if (signedInUid !== uid || outbox.get().uid === uid) return;
  outbox.set({ uid, waiting });
  sweepPictures(uid, waiting);
}

/** Opens the list if it isn't yet, then sends what is due. */
const run = (uid: string) =>
  open(uid)
    .then(sendDue)
    .catch((error: unknown) => console.warn('Waybi could not read the reports waiting on this phone', error));

/** The server never answered. With the database not connected either that is no signal, not a fault in the report. */
const isUnanswered = (error: unknown) =>
  error instanceof CallableError && ['functions/unavailable', 'functions/deadline-exceeded'].includes(error.code);

/** Lets the screens say a send is held up while it still runs; says it once, so coming back online can take it back. */
function watchSend(uid: string, hasPicture: boolean, abort: AbortController) {
  let sendingForMs = 0;
  const watch = setInterval(() => {
    sendingForMs += WATCH_EVERY_MS;
    if (signedInUid !== uid || !looksOffline(sendingForMs, connected.get() === true, hasPicture)) return;
    reached.set(false);
    dropHeldUp = () => abort.abort();
    clearInterval(watch);
  }, WATCH_EVERY_MS);
  return () => {
    clearInterval(watch);
    dropHeldUp = null;
  };
}

const emailUs = () =>
  void Linking.openURL(`mailto:${WAYBI_SUPPORT_EMAIL}`).catch((error: unknown) =>
    tellPerson(`Waybi couldn’t open your email app. You can write to ${WAYBI_SUPPORT_EMAIL}.`, error),
  );
const tellPersonGone = (error: unknown) => {
  const { title, description, button } = PERSON_GONE;
  tellPerson(title, error, { description: description(WAYBI_SUPPORT_EMAIL), action: { label: button, onClick: emailUs } });
};

async function trySending(
  uid: string,
  { key, report }: Waiting,
  startedAtMs: number,
): Promise<'sent' | 'refused' | 'not-taken' | 'later' | 'unreached'> {
  const abort = new AbortController();
  const stopWatching = watchSend(uid, report.hasPicture, abort);
  try {
    const file = pictureOf(uid, key);
    const picture = report.hasPicture && file.exists ? await file.base64() : null;
    // Never under someone else's account.
    if (signedInUid !== uid) return 'later';
    const { words, details, log, about } = report;
    const timeoutMs = report.hasPicture ? PICTURE_TIMEOUT_MS : undefined;
    const sent = about ? { key, words, about } : { key, words, picture, details, log };
    await callFunction('sendWaybiReport', sent, timeoutMs, abort);
    if (signedInUid === uid) reached.set(true);
    return 'sent';
  } catch (error) {
    const reason = error instanceof CallableError ? error.details?.reason : undefined;
    const isTheirs = signedInUid === uid;
    const unanswered = !reason && isUnanswered(error);
    // Begun with no signal, which came back before it ended: the next try goes at once, and this one counts for nothing.
    const cameBack = unanswered && backOnlineAtMs !== null && startedAtMs < backOnlineAtMs;
    if (isTheirs && !cameBack) reached.set(!unanswered);
    if (reason === 'deleting') {
      // Before the list changes, or Your reports would thank them for a report nobody has.
      if (lastSent.get() === key) lastSent.set(null);
      if (isTheirs) tellPerson('Your account is being deleted, so Waybi can’t take a report.', error);
      return 'refused';
    }
    if (reason === 'person-gone') {
      if (lastSent.get() === key) lastSent.set(null);
      if (isTheirs) tellPersonGone(error);
      return 'refused';
    }
    if (typeof reason === 'string' && NOT_TAKEN.includes(reason)) {
      if (isTheirs) tellPerson('Waybi couldn’t take your report. It’s still on your phone, in Your reports.', error);
      return 'not-taken';
    }
    console.warn('A report could not be sent yet', error);
    return cameBack || (unanswered && connected.get() !== true) ? 'unreached' : 'later';
  } finally {
    stopWatching();
  }
}

/** Sends what is due, oldest first, one at a time. */
async function sendDue(): Promise<void> {
  const { uid, waiting } = outbox.get();
  if (isSending || uid === null) return;
  const next = nextToSend(waiting, Date.now(), backOnlineAtMs);
  if (next === null) return;
  isSending = true;
  const startedAtMs = Date.now();
  const outcome = await trySending(uid, next, startedAtMs);
  isSending = false;
  await change(uid, (all) =>
    outcome === 'not-taken'
      ? all.map((each) => (each.key === next.key ? { ...each, tries: MAX_TRIES } : each))
      : afterTry(all, next.key, outcome, Date.now(), startedAtMs),
  ).catch((error: unknown) =>
    // Still right in memory. After a restart the server knows this report by its key and keeps only one.
    console.warn('Waybi could not save its waiting reports', error),
  );
  await sendDue();
}

/**
 * `full` when too many wait already, and `picture-gone` when the phone has cleared the picture: the person decides what
 * to do. Throws when the report can't be saved.
 */
export async function sendReport(
  uid: string,
  report: Omit<Report, 'hasPicture'>,
  picture: ScreenPicture | null,
): Promise<'kept' | 'full' | 'picture-gone'> {
  await open(uid);
  const key = randomUUID();
  const made = { key, madeAtMs: Date.now(), report: { ...report, hasPicture: picture !== null } };
  if (addWaiting(outbox.get().waiting, made) === null) return 'full';
  if (picture !== null && !new File(picture.uri).exists) return 'picture-gone';
  beingSaved.add(key);
  try {
    if (picture !== null) {
      pictureFolder(uid).create({ intermediates: true, idempotent: true });
      await new File(picture.uri).copy(pictureOf(uid, key));
    }
    if (outbox.get().uid !== uid) throw new Error('Signed out before the report was saved');
    await change(uid, (all) => addWaiting(all, made) ?? all);
  } catch (error) {
    beingSaved.delete(key);
    // Never told "saved on your phone" when it isn't: it comes off again, and the form keeps the words.
    await change(uid, (all) => all.filter((waiting) => waiting.key !== key)).catch(() => undefined);
    throw error;
  }
  beingSaved.delete(key);
  lastSent.set(key);
  void sendDue();
  return 'kept';
}

/** Starts a stuck report's tries over. */
export async function sendAgain(uid: string, key: string) {
  await change(uid, (all) => tryAgain(all, key));
  void sendDue();
}

export function removeWaiting(uid: string, key: string) {
  if (lastSent.get() === key) lastSent.set(null);
  return change(uid, (all) => all.filter((waiting) => waiting.key !== key));
}

/** Forgets every waiting report and its picture: the account is being deleted. */
export async function clearReports(uid: string) {
  await change(uid, () => []);
  await AsyncStorage.removeItem(storageKey(uid));
  sweepPictures(uid, []);
}

/** Whether Waybi's connection is up, for a report's details and what a screen reads. False isn't always no signal. */
export const isOnlineNow = () => connected.get();
export const useIsOnline = () => useStore(connected);
/** False while reports wait for a signal. */
export const useCanSend = () => useStore(reached) !== false;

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
    tellPerson = showError;
  }, [showError]);
  useEffect(() => {
    signedInUid = uid;
    if (uid === null) {
      outbox.set({ uid: null, waiting: [] });
      lastSent.set(null);
      return undefined;
    }
    void run(uid);
    const stop = onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
      const isBack = snapshot.val() === true;
      if (isBack && connected.get() !== true) {
        backOnlineAtMs = Date.now();
        dropHeldUp?.();
      }
      connected.set(isBack);
      if (isBack) reached.set(true);
      void run(uid);
    });
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run(uid);
    });
    const timer = setInterval(() => void run(uid), LOOK_AGAIN_MS);
    return () => {
      stop();
      front.remove();
      clearInterval(timer);
      connected.set(null);
      reached.set(null);
    };
  }, [uid]);
}
