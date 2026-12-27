import { createHash, randomBytes } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  type CallableOptions,
  type CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';

import {
  AUTH_URL,
  consumeState,
  exchangeCode,
  isAllowedOrigin,
  readFinishRequest,
  STATE_TTL_MS,
  stateRef,
  toBase64Url,
} from '../../connections/google/oauth.js';
import {
  GOOGLE_SECRETS,
  readGoogleClient,
  ReconnectNeeded,
  storeRefreshToken,
} from '../../connections/tokens.js';
import {
  DRIVE_PATH,
  isDriveThere,
  makeReportDrive,
  readReportDrive,
  removeFile,
  REPORTS_ACCOUNT,
  REPORTS_SCOPE,
  type ReportDrive,
  tokenOf,
} from './reportDrive.js';

if (getApps().length === 0) {
  initializeApp();
}

const ADMIN_EMAIL = 'nova@moondreams.dev';
const CONNECTOR = 'waybi:reports';
const OPTIONS: CallableOptions = {
  region: 'us-central1',
  maxInstances: 2,
  timeoutSeconds: 120,
  enforceAppCheck: true,
  secrets: GOOGLE_SECRETS,
  cors: [
    'https://apps.moondreams.dev',
    /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
  ],
};

/** Reports hold what the family wrote, so only the owner's own account connects a Drive for them. */
function ownerUid(auth: CallableRequest['auth']): string {
  const { email, email_verified: isVerified } = auth?.token ?? {};
  if (
    !auth ||
    email?.trim().toLowerCase() !== ADMIN_EMAIL ||
    isVerified !== true
  )
    throw new HttpsError('permission-denied', 'Only the owner can do this.');
  return auth.uid;
}

/** Whether reports reach the owner's Drive, for the admin page. */
export const readWaybiReportDrive = onCall(OPTIONS, async (request) => {
  ownerUid(request.auth);
  const drive = await readReportDrive();
  if (drive === null) return { state: 'off', folderUrl: null };
  const folderUrl = `https://drive.google.com/drive/folders/${drive.folderId}`;
  if (drive.needsReconnect) return { state: 'needsReconnect', folderUrl };
  try {
    return (await isDriveThere(await tokenOf(drive.uid), drive))
      ? { state: 'on', folderUrl }
      : { state: 'missing', folderUrl: null };
  } catch (error) {
    if (error instanceof ReconnectNeeded)
      return { state: 'needsReconnect', folderUrl };
    // Google didn't answer: nothing says the folder is gone.
    return { state: 'on', folderUrl };
  }
});

/** Where to send the owner for Google's consent, asking only for the files this server makes. */
export const startWaybiReportDrive = onCall(OPTIONS, async (request) => {
  const uid = ownerUid(request.auth);
  const { origin } = (request.data ?? {}) as { origin?: unknown };
  if (typeof origin !== 'string' || !isAllowedOrigin(origin))
    throw new HttpsError('invalid-argument', "That page can't connect.");
  const client = readGoogleClient();
  if (!client)
    throw new HttpsError('failed-precondition', 'Google is off locally.');
  const redirectUri = `${origin}/admin`;
  const state = randomBytes(32).toString('hex');
  const codeVerifier = toBase64Url(randomBytes(32));
  const now = Date.now();
  await stateRef(getFirestore(), uid, state).create({
    readerAppId: 'waybi',
    connectorId: CONNECTOR,
    redirectUri,
    codeVerifier,
    accountId: null,
    extraScopes: [],
    createdAt: now,
    expiresAt: now + STATE_TTL_MS,
  });
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: ['openid', 'email', REPORTS_SCOPE].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    login_hint: ADMIN_EMAIL,
    state,
    code_challenge: toBase64Url(
      createHash('sha256').update(codeVerifier).digest(),
    ),
    code_challenge_method: 'S256',
  });
  return { authUrl: `${AUTH_URL}?${params.toString()}`, state };
});

const isZone = (value: unknown): value is string => {
  try {
    return (
      typeof value === 'string' &&
      value.length <= 64 &&
      Boolean(new Intl.DateTimeFormat('en-US', { timeZone: value }))
    );
  } catch {
    return false;
  }
};

async function forgetFiles(token: string) {
  const files = getDatabase().ref('waybi/meta/reportFiles');
  const kept = ((await files.get()).val() ?? {}) as Record<
    string,
    { words?: string; picture?: string }
  >;
  await Promise.all(
    Object.values(kept)
      .flatMap(({ words, picture }) => [words, picture])
      .filter((id) => id !== undefined)
      .map((id) => removeFile(token, id)),
  );
  await files.remove();
}

/** Ends the trip to Google: keeps the sign-in sealed, and makes the folder and the sheet, or finds the ones made before. */
export const finishWaybiReportDrive = onCall(OPTIONS, async (request) => {
  const uid = ownerUid(request.auth);
  const { code, state: sentState } = readFinishRequest(request.data);
  const { zone } = request.data as { zone?: unknown };
  const firestore = getFirestore();
  const state = await consumeState(firestore, uid, sentState);
  if (
    !state ||
    state.connectorId !== (CONNECTOR as string) ||
    state.expiresAt < Date.now()
  )
    throw new HttpsError(
      'failed-precondition',
      'That sign-in expired. Start again.',
    );
  const identity = await exchangeCode(code, state);
  if (!identity.grantedScopes.includes(REPORTS_SCOPE))
    throw new HttpsError(
      'permission-denied',
      "Nothing was connected: the permission it needs wasn't granted.",
    );
  // Reports stay in the Drive of the account that owns them, never one picked by mistake on Google's page.
  if (identity.email?.trim().toLowerCase() !== ADMIN_EMAIL)
    throw new HttpsError(
      'failed-precondition',
      'That is a different Google account.',
      { reason: 'other-account' },
    );
  await storeRefreshToken(firestore, uid, REPORTS_ACCOUNT, {
    refreshToken: identity.refreshToken,
    grantedScopes: identity.grantedScopes,
    now: Date.now(),
  });
  const token = await tokenOf(uid);
  const before = await readReportDrive();
  const isKept = before !== null && (await isDriveThere(token, before));
  // A folder she threw away takes its files along for good, and the daily match makes them again in the new one.
  if (before !== null && !isKept) await forgetFiles(token);
  const place = isKept ? before : await makeReportDrive(token);
  const drive: ReportDrive = {
    uid,
    folderId: place.folderId,
    sheetId: place.sheetId,
    reportsTabId: place.reportsTabId,
    zone: isZone(zone) ? zone : 'UTC',
    needsReconnect: false,
  };
  await getDatabase().ref(DRIVE_PATH).set(drive);
  logger.info('waybi.reports.driveConnected', { isKept });
  return {
    state: 'on',
    folderUrl: `https://drive.google.com/drive/folders/${drive.folderId}`,
  };
});
