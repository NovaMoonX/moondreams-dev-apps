import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDatabase, onValue, ref, serverTimestamp, set } from '@react-native-firebase/database';
import { WAYBI_RULES_VERSION } from '@shared/waybi/copy';
import { useEffect } from 'react';

import { createStore, useStore } from '@/lib/valueStore';

import { agreedVersion, fromSaved, type Known, type RulesStep, rulesStep, shouldSendAgain, toSaved } from './rulesModel';

// Whether the signed-in person agreed to Waybi's rules: a copy on the phone, so no signal never holds them up, and the
// record itself at `waybi/rulesOk/{uid}`, which only they read and write.

/** How long a sign-in waits to hear of a yes given on another phone before it asks. */
const ANSWER_WAIT_MS = 4_000;

const known = createStore<(Known & { uid: string }) | null>(null);

const savedKey = (uid: string) => `waybi:rules-ok:${uid}`;
const recordOf = (uid: string) => ref(getDatabase(), `waybi/rulesOk/${uid}`);

const learn = (uid: string, more: Partial<Known>) => {
  const now = known.get();
  if (now?.uid === uid) known.set({ ...now, ...more });
};

const save = (uid: string, wasSent: boolean) =>
  AsyncStorage.setItem(savedKey(uid), toSaved(WAYBI_RULES_VERSION, wasSent)).catch((error: unknown) =>
    // They may be asked once more on this phone; nothing else depends on it.
    console.warn('Waybi could not remember the yes to its rules', error),
  );

/** Whose yes is on its way: until it has arrived, the database shows this phone its own unsent write. */
let sending: string | null = null;

/** The server has it, so if it is ever gone from there, it went with the account and isn't sent again. */
function hasArrived(uid: string) {
  if (known.get()?.uid !== uid) return;
  learn(uid, { saved: WAYBI_RULES_VERSION, wasSent: true });
  void save(uid, true);
}

async function send(uid: string) {
  sending = uid;
  try {
    await set(recordOf(uid), { version: WAYBI_RULES_VERSION, at: serverTimestamp() });
    hasArrived(uid);
  } catch (error) {
    // Kept on the phone, and sent again the next time Waybi opens.
    console.warn('Waybi could not save the yes to its rules yet', error);
  }
  if (sending === uid) sending = null;
}

/** **I agree**: the app opens at once, and the record follows when there's a signal. */
export function agreeToRules(uid: string) {
  learn(uid, { saved: WAYBI_RULES_VERSION, wasSent: false });
  void save(uid, false);
  void send(uid);
}

/** Signing out forgets the phone's copy: the next sign-in here asks the server, as on a new phone. */
export const forgetRules = (uid: string) => AsyncStorage.removeItem(savedKey(uid)).catch(() => undefined);

const stepOf = (now: (Known & { uid: string }) | null, uid: string | null): RulesStep =>
  now === null || now.uid !== uid ? 'checking' : rulesStep(now, WAYBI_RULES_VERSION);

/** Whether they have agreed, for anything beside the routes that must wait for it. */
export const useHasAgreed = (uid: string | null) => stepOf(useStore(known), uid) === 'agreed';

/** Run once, in the root routes. */
export function useRulesStep(uid: string | null): RulesStep {
  const now = useStore(known);
  useEffect(() => {
    if (uid === null) return undefined;
    const run: { isOver: boolean; hasSentAgain: boolean; stop: () => void } = {
      isOver: false,
      hasSentAgain: false,
      stop: () => undefined,
    };
    known.set({ uid, saved: 0, wasSent: false, server: undefined, isTimeUp: false });
    const timer = setTimeout(() => learn(uid, { isTimeUp: true }), ANSWER_WAIT_MS);
    void AsyncStorage.getItem(savedKey(uid))
      .catch(() => null)
      .then((saved) => {
        if (run.isOver) return;
        learn(uid, fromSaved(saved));
        run.stop = onValue(
          recordOf(uid),
          (snapshot) => {
            const server = agreedVersion(snapshot.val());
            learn(uid, { server });
            const after = known.get();
            if (after?.uid !== uid) return;
            if (server >= WAYBI_RULES_VERSION && sending !== uid && !after.wasSent) hasArrived(uid);
            // Once a run: a write the server refuses comes back here as no yes, and would be sent for ever.
            if (run.hasSentAgain || !shouldSendAgain(after, WAYBI_RULES_VERSION)) return;
            run.hasSentAgain = true;
            void send(uid);
          },
          (error) => {
            console.warn('Waybi could not check the yes to its rules', error);
            learn(uid, { isTimeUp: true });
          },
        );
      });
    return () => {
      run.isOver = true;
      run.stop();
      clearTimeout(timer);
      known.set(null);
    };
  }, [uid]);
  return stepOf(now, uid);
}
