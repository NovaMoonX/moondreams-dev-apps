import { getApp } from '@react-native-firebase/app';
import { getAuth, getIdToken } from '@react-native-firebase/auth';

import { appCheckToken } from './appCheck';
import {
  EMULATOR_PORTS,
  FIREBASE_EMULATOR_HOST,
  USE_FIREBASE_EMULATORS,
} from './emulators';

// Waybi calls its few callables over the callable protocol itself (a POST of `{ data }` with the ID and App Check
// tokens), so it needs no Functions native module and no new build for one.

const REGION = 'us-central1';
const TIMEOUT_MS = 30_000;

/** A callable's refusal, with the shape the site's SDK gives: `functions/<code>` and the server's `details`. */
export class CallableError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> | null,
  ) {
    super(message);
    this.name = 'CallableError';
  }
}

function endpoint(name: string): string {
  const project = getApp().options.projectId;
  return USE_FIREBASE_EMULATORS
    ? `http://${FIREBASE_EMULATOR_HOST}:${EMULATOR_PORTS.functions}/${project}/${REGION}/${name}`
    : `https://${REGION}-${project}.cloudfunctions.net/${name}`;
}

const toCode = (status: unknown) =>
  `functions/${typeof status === 'string' ? status.toLowerCase().replace(/_/g, '-') : 'internal'}`;

/**
 * Calls a signed-in callable with App Check and returns its result, or throws a `CallableError`. Aborting `abort` ends
 * the wait early, as if the time had run out: the server may still have taken the call.
 */
export async function callFunction<T>(
  name: string,
  data: unknown,
  timeoutMs = TIMEOUT_MS,
  abort = new AbortController(),
): Promise<T> {
  const user = getAuth().currentUser;
  if (!user)
    throw new CallableError('functions/unauthenticated', 'Not signed in', null);
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    // Inside the try: offline, a token that needs refreshing fails here, and that is the same "couldn't reach".
    const [idToken, appCheck] = await Promise.all([
      getIdToken(user),
      // The Functions emulator doesn't check App Check, and a debug token that isn't registered can't be exchanged.
      appCheckToken().catch((error: unknown) => {
        if (USE_FIREBASE_EMULATORS) return null;
        throw error;
      }),
    ]);
    const response = await fetch(endpoint(name), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...(appCheck ? { 'X-Firebase-AppCheck': appCheck } : {}),
      },
      body: JSON.stringify({ data }),
      signal: abort.signal,
    });
    const body = (await response.json().catch(() => null)) as {
      result?: T;
      error?: {
        status?: string;
        message?: string;
        details?: Record<string, unknown>;
      };
    } | null;
    if (response.ok && body && 'result' in body) return body.result as T;
    throw new CallableError(
      toCode(
        body?.error?.status ??
          (response.status === 404 ? 'NOT_FOUND' : 'INTERNAL'),
      ),
      body?.error?.message ?? `${name} answered ${response.status}`,
      body?.error?.details ?? null,
    );
  } catch (error) {
    if (error instanceof CallableError) throw error;
    const timedOut = abort.signal.aborted;
    throw new CallableError(
      timedOut ? 'functions/deadline-exceeded' : 'functions/unavailable',
      timedOut
        ? `${name} gave no answer within ${timeoutMs / 1000} s, or was stopped first`
        : `${name} could not be reached: ${String(error)}`,
      null,
    );
  } finally {
    clearTimeout(timer);
  }
}
