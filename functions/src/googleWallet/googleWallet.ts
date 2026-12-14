import { isDeepStrictEqual } from 'node:util';

import { JWT } from 'google-auth-library';
import { defineSecret } from 'firebase-functions/params';
import { importPKCS8, SignJWT } from 'jose';

const API = 'https://walletobjects.googleapis.com/walletobjects/v1';
const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
const SAVE_URL = 'https://pay.google.com/gp/v/save/';
const SAVE_ORIGINS = ['https://apps.moondreams.dev'];
const TIMEOUT_MS = 8_000;

/** JSON `{ issuerId, clientEmail, privateKey }` of the Google Wallet issuer and the service account allowed to write its passes. */
export const GOOGLE_WALLET_CONFIG = defineSecret('GOOGLE_WALLET_CONFIG');

export interface WalletConfig {
  issuerId: string;
  clientEmail: string;
  privateKey: string;
}

/** A pass class or object as Google reads it; `id` is always `issuerId.identifier`. */
export interface WalletResource {
  id: string;
  [field: string]: unknown;
}

export type WalletObjectRef = { id: string; classId: string };

/** A failed Wallet call: Google's status and its own message, never the key. */
export class WalletApiError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'WalletApiError';
  }
}

function parseConfigJson(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error('GOOGLE_WALLET_CONFIG is not valid JSON.');
  }
}

/** Reads and checks the secret's JSON; throws a plain error naming what is missing, without echoing the value. */
export function readWalletConfig(
  raw = GOOGLE_WALLET_CONFIG.value(),
): WalletConfig {
  const parsed = parseConfigJson(raw);
  const read = (key: keyof WalletConfig) => {
    const value = parsed?.[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`GOOGLE_WALLET_CONFIG is missing "${key}".`);
    }
    return value;
  };
  return {
    issuerId: read('issuerId').trim(),
    clientEmail: read('clientEmail').trim(),
    privateKey: read('privateKey').replace(/\\n/g, '\n'),
  };
}

/** The id Google wants: the issuer, a dot and the identifier with every character outside letters, digits, `.`, `_` and `-` turned into `_`. */
export const walletId = (
  config: Pick<WalletConfig, 'issuerId'>,
  identifier: string,
) => `${config.issuerId}.${identifier.replace(/[^A-Za-z0-9._-]/g, '_')}`;

const clients = new Map<string, JWT>();

const clientFor = (config: WalletConfig) => {
  const key = `${config.clientEmail}\n${config.privateKey}`;
  const known = clients.get(key);
  if (known) return known;
  const created = new JWT({
    email: config.clientEmail,
    key: config.privateKey,
    scopes: [SCOPE],
  });
  clients.set(key, created);
  return created;
};

const toApiError = (error: unknown) => {
  const failure = error as {
    status?: number;
    response?: {
      status?: number;
      data?: { error?: { message?: string } };
    };
    message?: string;
  };
  return new WalletApiError(
    failure.response?.status ?? failure.status ?? null,
    failure.response?.data?.error?.message ??
      failure.message ??
      'Google Wallet request failed.',
  );
};

async function call<T>(
  config: WalletConfig,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  data?: unknown,
): Promise<T> {
  try {
    const response = await clientFor(config).request<T>({
      url: `${API}/${path}`,
      method,
      data,
      timeout: TIMEOUT_MS,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
}

const isStatus = (error: unknown, status: number) =>
  error instanceof WalletApiError && error.status === status;

/** Makes sure the class exists and matches `cls`: inserted when missing, patched only when a stored field differs. */
export async function ensureGenericClass(
  config: WalletConfig,
  cls: WalletResource,
): Promise<void> {
  const stored = await call<Record<string, unknown>>(
    config,
    'GET',
    `genericClass/${encodeURIComponent(cls.id)}`,
  ).catch((error: unknown) => {
    if (isStatus(error, 404)) return null;
    throw error;
  });
  if (stored === null) {
    // Two first adds at once: the other one inserted it.
    await call(config, 'POST', 'genericClass', cls).catch((error: unknown) => {
      if (!isStatus(error, 409)) throw error;
    });
    return;
  }
  if (
    Object.entries(cls).every(([key, value]) =>
      isDeepStrictEqual(stored[key], value),
    )
  ) {
    return;
  }
  await call(
    config,
    'PATCH',
    `genericClass/${encodeURIComponent(cls.id)}`,
    cls,
  );
}

/** Changes only the fields given on an existing object; an array in `fields` replaces the stored array whole. */
export async function patchGenericObject(
  config: WalletConfig,
  id: string,
  fields: Record<string, unknown>,
): Promise<void> {
  await call(
    config,
    'PATCH',
    `genericObject/${encodeURIComponent(id)}`,
    fields,
  );
}

/** Inserts the object, or patches it with the same fields when it already exists. */
export async function upsertGenericObject(
  config: WalletConfig,
  obj: WalletResource,
): Promise<void> {
  try {
    await call(config, 'POST', 'genericObject', obj);
  } catch (error) {
    if (!isStatus(error, 409)) throw error;
    const { id, ...fields } = obj;
    await patchGenericObject(config, id, fields);
  }
}

/** The "Add to Google Wallet" link for objects already inserted, signed with the service account's key and short enough for any URL. */
export async function buildSaveUrl(
  config: WalletConfig,
  objectRefs: readonly WalletObjectRef[],
): Promise<string> {
  const key = await importPKCS8(config.privateKey, 'RS256');
  const jwt = await new SignJWT({
    typ: 'savetowallet',
    origins: SAVE_ORIGINS,
    payload: {
      genericObjects: objectRefs.map(({ id, classId }) => ({ id, classId })),
    },
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(config.clientEmail)
    .setAudience('google')
    .setIssuedAt()
    .sign(key);
  return `${SAVE_URL}${jwt}`;
}
