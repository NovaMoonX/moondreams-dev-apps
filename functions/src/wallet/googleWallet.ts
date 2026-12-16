import { GoogleAuth } from 'google-auth-library';
import { logger } from 'firebase-functions';

import { isRunningInEmulator } from '../emulator.js';
import type { GoogleWalletConfig } from './googleWalletConfig.js';
import type { WalletCard } from './types.js';

const WALLET_API = 'https://walletobjects.googleapis.com/walletobjects/v1';
const IAM_API = 'https://iamcredentials.googleapis.com/v1';
const SAVE_URL = 'https://pay.google.com/gp/v/save';
const SCOPES = [
  'https://www.googleapis.com/auth/wallet_object.issuer',
  'https://www.googleapis.com/auth/cloud-platform',
];
const CALL_TIMEOUT_MS = 8_000;
const BACKGROUND_COLOR = '#3E5F86';
const LANGUAGE = 'en-US';
const MAX_MODULES = 10;
const LINK_LABEL = 'Open in Waypoint';
const MAPS_SEARCH = 'https://www.google.com/maps/search/?api=1&query=';

const localized = (value: string) => ({
  defaultValue: { language: LANGUAGE, value },
});

interface TextModule {
  id: string;
  header?: string;
  body?: string;
}

interface LinkModule {
  id: string;
  uri: string;
  description: string;
}

export interface GenericObject {
  id: string;
  classId: string;
  cardTitle: ReturnType<typeof localized>;
  header: ReturnType<typeof localized>;
  subheader: ReturnType<typeof localized>;
  hexBackgroundColor: string;
  textModulesData: TextModule[];
  linksModuleData: { uris: LinkModule[] };
  validTimeInterval: { start: { date: string }; end: { date: string } };
  state: 'ACTIVE' | 'INACTIVE';
}

const isAddress = (label: string) => /\baddress\b|^pick up at$/i.test(label);

/** Maps a wallet-neutral card onto a Google Wallet generic object: the title and main line, two rows, then the details as text and links. */
export function toGenericObject(
  card: WalletCard,
  options: { objectId: string; classId: string; isVoided: boolean },
): GenericObject {
  const details = card.details.filter((detail) => detail.url !== card.link);
  const lineModules = card.lines.flatMap((line, index): TextModule[] =>
    line === null
      ? []
      : [{ id: `line${index + 2}`, header: line.label, body: line.value }],
  );
  const detailModules = details.map((detail, index): TextModule => ({
    id: `d${index}`,
    header: detail.label,
    body: detail.value,
  }));
  const detailLinks = details.flatMap((detail) => {
    const uri =
      detail.url ??
      (isAddress(detail.label)
        ? `${MAPS_SEARCH}${encodeURIComponent(detail.value)}`
        : null);
    return uri === null ? [] : [{ uri, description: detail.label }];
  });
  const uris: LinkModule[] = [
    ...detailLinks
      .slice(0, MAX_MODULES - 1)
      .map((link, index) => ({ ...link, id: `u${index}` })),
    { id: 'open', uri: card.link, description: LINK_LABEL },
  ];
  return {
    id: options.objectId,
    classId: options.classId,
    cardTitle: localized(
      card.header.subtitle === null
        ? card.header.title
        : `${card.header.title} · ${card.header.subtitle}`,
    ),
    header: localized(card.main.value),
    subheader: localized(card.main.label),
    hexBackgroundColor: BACKGROUND_COLOR,
    textModulesData: [...lineModules, ...detailModules].slice(0, MAX_MODULES),
    linksModuleData: { uris },
    validTimeInterval: {
      start: { date: new Date(card.startsAt).toISOString() },
      end: { date: new Date(card.expiresAt).toISOString() },
    },
    state: options.isVoided ? 'INACTIVE' : 'ACTIVE',
  };
}

const item = (fieldPath: string) => ({
  firstValue: { fields: [{ fieldPath }] },
});

/** The class every object of a card shares: the two lines as rows under the title, and the details below without repeating them. */
export function toGenericClass(classId: string) {
  const range = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => `${prefix}${index}`);
  return {
    id: classId,
    classTemplateInfo: {
      cardTemplateOverride: {
        cardRowTemplateInfos: ['line2', 'line3'].map((id) => ({
          oneItem: { item: item(`object.textModulesData['${id}']`) },
        })),
      },
      detailsTemplateOverride: {
        detailsItemInfos: [
          ...range(MAX_MODULES, 'd').map((id) =>
            item(`object.textModulesData['${id}']`),
          ),
          ...[...range(MAX_MODULES - 1, 'u'), 'open'].map((id) =>
            item(`object.linksModuleData.uris['${id}']`),
          ),
        ].map((entry) => ({ item: entry })),
      },
    },
  };
}

/** The claims for a save link. The object is made through the API first, so the link carries only its id and stays far under Google's 1800-character limit. */
export const buildSaveJwtClaims = (options: {
  serviceAccountEmail: string;
  objectId: string;
  classId: string;
  now: number;
}) => ({
  iss: options.serviceAccountEmail,
  aud: 'google',
  typ: 'savetowallet',
  iat: Math.floor(options.now / 1000),
  origins: [] as string[],
  payload: {
    genericObjects: [{ id: options.objectId, classId: options.classId }],
  },
});

export type SaveJwtClaims = ReturnType<typeof buildSaveJwtClaims>;

export const getSaveUrl = (signedJwt: string) => `${SAVE_URL}/${signedJwt}`;

/** A failed call to Google, carrying its HTTP status (`0` when nothing came back). */
export class GoogleWalletError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GoogleWalletError';
  }
}

export interface GoogleWalletClient {
  ensureClass: (classId: string) => Promise<void>;
  upsertObject: (object: GenericObject) => Promise<void>;
  syncObject: (object: GenericObject) => Promise<void>;
  addMessage: (objectId: string, text: string, id: string) => Promise<void>;
  signSaveJwt: (claims: SaveJwtClaims) => Promise<string>;
}

interface ClientDeps {
  fetch?: typeof fetch;
  getAccessToken?: () => Promise<string | null | undefined>;
  timeoutMs?: number;
}

const toBase64Url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Google Wallet's REST calls for one issuer, under the functions' own account. Emulators make no call. */
export function createGoogleWalletClient(
  config: GoogleWalletConfig,
  deps: ClientDeps = {},
): GoogleWalletClient {
  const send = deps.fetch ?? fetch;
  const auth = new GoogleAuth({ scopes: SCOPES });
  const getAccessToken = deps.getAccessToken ?? (() => auth.getAccessToken());
  const timeoutMs = deps.timeoutMs ?? CALL_TIMEOUT_MS;
  const readyClasses = new Set<string>();

  const readToken = () => {
    const timer: { id?: NodeJS.Timeout } = {};
    const expired = new Promise<never>((_, reject) => {
      timer.id = setTimeout(
        () => reject(new Error('Access token timed out')),
        timeoutMs,
      );
    });
    return Promise.race([getAccessToken(), expired]).finally(() =>
      clearTimeout(timer.id),
    );
  };

  const call = async (
    method: string,
    url: string,
    body: unknown,
    allowed: number[] = [],
  ) => {
    try {
      const token = await readToken();
      const response = await send(url, {
        method,
        headers: {
          Authorization: `Bearer ${token ?? ''}`,
          'Content-Type': 'application/json',
        },
        body: body === null ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok && !allowed.includes(response.status)) {
        throw new GoogleWalletError(
          response.status,
          `Google Wallet answered ${response.status}`,
        );
      }
      return {
        status: response.status,
        json: async () => (await response.json()) as Record<string, unknown>,
      };
    } catch (error) {
      if (error instanceof GoogleWalletError) throw error;
      throw new GoogleWalletError(
        0,
        `Google Wallet call failed: ${(error as Error)?.name ?? 'Error'}`,
      );
    }
  };

  const skipped = (action: string) => {
    logger.info('waypoint.wallet.googleSkipped', { action });
  };

  const objectUrl = (objectId: string) =>
    `${WALLET_API}/genericObject/${encodeURIComponent(objectId)}`;

  const patchObject = (object: GenericObject, allowed: number[] = []) =>
    call('PATCH', objectUrl(object.id), object, allowed);

  const ensureClass = async (classId: string) => {
    if (isRunningInEmulator()) return skipped('ensureClass');
    if (readyClasses.has(classId)) return;
    const patched = await call(
      'PATCH',
      `${WALLET_API}/genericClass/${encodeURIComponent(classId)}`,
      toGenericClass(classId),
      [404],
    );
    if (patched.status === 404) {
      await call(
        'POST',
        `${WALLET_API}/genericClass`,
        toGenericClass(classId),
        [409],
      );
    }
    readyClasses.add(classId);
  };

  return {
    ensureClass,
    upsertObject: async (object) => {
      if (isRunningInEmulator()) return skipped('upsertObject');
      const inserted = await call(
        'POST',
        `${WALLET_API}/genericObject`,
        object,
        [409],
      );
      if (inserted.status === 409) await patchObject(object);
    },
    syncObject: async (object) => {
      if (isRunningInEmulator()) return skipped('syncObject');
      const patched = await patchObject(object, [404]);
      if (patched.status !== 404) return;
      await ensureClass(object.classId);
      const inserted = await call(
        'POST',
        `${WALLET_API}/genericObject`,
        object,
        [409],
      );
      if (inserted.status === 409) await patchObject(object);
    },
    addMessage: async (objectId, text, id) => {
      if (isRunningInEmulator()) return skipped('addMessage');
      await call(
        'POST',
        `${objectUrl(objectId)}/addMessage`,
        {
          message: {
            id,
            header: 'Trip update',
            body: text,
            messageType: 'TEXT_AND_NOTIFY',
          },
        },
        [409],
      );
    },
    signSaveJwt: async (claims) => {
      if (isRunningInEmulator()) {
        skipped('signSaveJwt');
        return `${toBase64Url({ alg: 'none' })}.${toBase64Url(claims)}.emulator`;
      }
      const signed = await call(
        'POST',
        `${IAM_API}/projects/-/serviceAccounts/${encodeURIComponent(config.serviceAccountEmail)}:signJwt`,
        { payload: JSON.stringify(claims) },
      );
      const { signedJwt } = await signed.json();
      if (typeof signedJwt !== 'string') {
        throw new GoogleWalletError(200, 'Google returned no signed link');
      }
      return signedJwt;
    },
  };
}
