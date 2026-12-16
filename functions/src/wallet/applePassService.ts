import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import type { Request, Response } from 'express';
import { logger } from 'firebase-functions';
import { onRequest } from 'firebase-functions/v2/https';

import {
  buildCardForRecord,
  readStoredCard,
  type StoredCard,
} from '../apps/waypoint/wallet/walletCardRecord.js';
import { buildApplePass, type ApplePassSigning } from './applePass.js';
import { readAppleSigning } from './appleSigningSecret.js';
import { registerDevice, removeDevice } from './appleDevices.js';
import { getFunctionUrl } from './functionUrl.js';
import { isPassAuthValid, passAuthToken } from './passAuth.js';
import { WALLET_CARDS_PATH } from './passDownload.js';

if (getApps().length === 0) {
  initializeApp();
}

const MAX_LOGS = 20;
const MAX_LOG_LENGTH = 300;
const PUSH_TOKEN = /^[0-9a-fA-F]{1,200}$/;

const ROUTES = {
  register:
    /^\/v1\/devices\/([\w.-]{1,128})\/registrations\/([\w.-]{1,128})\/([\w-]{1,128})$/,
  list: /^\/v1\/devices\/([\w.-]{1,128})\/registrations\/([\w.-]{1,128})$/,
  pass: /^\/v1\/passes\/([\w.-]{1,128})\/([\w-]{1,128})$/,
  log: /^\/v1\/log$/,
};

/** A record known to have an Apple pass. */
type AppleCard = StoredCard & { serial: string };

const hasApplePass = (card: StoredCard | null): card is AppleCard =>
  card !== null && card.serial !== null;

interface Found {
  ref: DocumentReference;
  card: AppleCard;
}

const findBySerial = async (
  db: Firestore,
  serial: string,
): Promise<Found | null> => {
  const found = await db
    .collection(WALLET_CARDS_PATH)
    .where('apple.serial', '==', serial)
    .limit(1)
    .get();
  const doc = found.docs[0];
  const card = doc ? readStoredCard(doc.id, doc.data()) : null;
  return doc && hasApplePass(card) ? { ref: doc.ref, card } : null;
};

/** The web service Apple Wallet calls to keep a card current: a device registers for a card, asks which of its cards changed, fetches the new pass and unregisters. Each call proves itself with the pass's own token. */
export const applePassService = onRequest(
  { region: 'us-central1', maxInstances: 10, timeoutSeconds: 30 },
  async (request, response) => {
    const send = (status: number, body = '') => {
      response.status(status).send(body);
    };
    const refuse = (check: string) => {
      logger.info('waypoint.wallet.serviceRefused', { check });
      send(401);
    };
    try {
      const path = request.path;
      const db = getFirestore();

      if (ROUTES.log.test(path) && request.method === 'POST') {
        const logs = Array.isArray(request.body?.logs)
          ? (request.body.logs as unknown[])
          : [];
        logs
          .filter((entry): entry is string => typeof entry === 'string')
          .slice(0, MAX_LOGS)
          .forEach((entry) =>
            logger.info('waypoint.wallet.deviceLog', {
              entry: entry.slice(0, MAX_LOG_LENGTH),
            }),
          );
        send(200);
        return;
      }

      const signing = await readAppleSigning();
      if (signing === null) {
        send(503);
        return;
      }
      const authorize = async (
        passTypeIdentifier: string,
        serial: string,
      ): Promise<Found | null> => {
        if (passTypeIdentifier !== signing.passTypeIdentifier) {
          refuse('passType');
          return null;
        }
        const found = await findBySerial(db, serial);
        if (found === null) {
          refuse('serial');
          return null;
        }
        if (!isPassAuthValid(request.headers.authorization, signing, serial)) {
          refuse('token');
          return null;
        }
        return found;
      };

      const register = ROUTES.register.exec(path);
      if (
        register &&
        (request.method === 'POST' || request.method === 'DELETE')
      ) {
        const [, deviceId, passType, serial] = register;
        const found = await authorize(passType, serial);
        if (found === null) return;
        if (request.method === 'DELETE') {
          await removeDevice(db, found.ref, deviceId);
          send(200);
          return;
        }
        const pushToken = request.body?.pushToken;
        if (typeof pushToken !== 'string' || !PUSH_TOKEN.test(pushToken)) {
          send(400);
          return;
        }
        const result = await registerDevice(
          db,
          found.ref,
          { deviceLibraryIdentifier: deviceId, pushToken },
          Date.now(),
        );
        if (result === 'NO_CARD') {
          refuse('serial');
          return;
        }
        if (result === 'FULL') {
          logger.info('waypoint.wallet.serviceRefused', { check: 'devices' });
          send(400);
          return;
        }
        send(result === 'NEW' ? 201 : 200);
        return;
      }

      const list = ROUTES.list.exec(path);
      if (list && request.method === 'GET') {
        const [, deviceId, passType] = list;
        if (passType !== signing.passTypeIdentifier) {
          refuse('passType');
          return;
        }
        const since = Number(request.query.passesUpdatedSince);
        const cards = await db
          .collection(WALLET_CARDS_PATH)
          .where('apple.deviceIds', 'array-contains', deviceId)
          .get();
        const changed = cards.docs
          .flatMap((doc) => {
            const card = readStoredCard(doc.id, doc.data());
            return hasApplePass(card) ? [card] : [];
          })
          .filter((card) => !Number.isFinite(since) || card.updatedAt > since);
        if (changed.length === 0) {
          send(204);
          return;
        }
        response.status(200).json({
          serialNumbers: changed.map((card) => card.serial),
          lastUpdated: String(
            Math.max(...changed.map((card) => card.updatedAt)),
          ),
        });
        return;
      }

      const pass = ROUTES.pass.exec(path);
      if (pass && request.method === 'GET') {
        const [, passType, serial] = pass;
        const found = await authorize(passType, serial);
        if (found === null) return;
        await sendPass(request, response, db, signing, found.card);
        return;
      }

      send(404);
    } catch (error) {
      logger.error('waypoint.wallet.serviceFailed', {
        name: (error as Error)?.name ?? 'Error',
        code: (error as { code?: unknown })?.code ?? null,
        method: request.method,
      });
      send(500);
    }
  },
);

async function sendPass(
  request: Request,
  response: Response,
  db: Firestore,
  signing: ApplePassSigning,
  card: AppleCard,
) {
  const modifiedSince = Date.parse(request.headers['if-modified-since'] ?? '');
  const lastModified = Math.floor(card.updatedAt / 1000) * 1000;
  if (Number.isFinite(modifiedSince) && modifiedSince >= lastModified) {
    response.status(304).send();
    return;
  }
  const built = await buildCardForRecord(db, card, Date.now());
  const buffer = await buildApplePass(built.card, signing, card.serial, {
    relevantAt: built.nextItemAt,
    webServiceURL: getFunctionUrl(
      'applePassService',
      request.headers.host ?? null,
    ),
    authenticationToken: passAuthToken(signing, card.serial),
    voided: built.isVoided,
    lastMessage: card.lastMessage,
  });
  response.status(200);
  response.set({
    'Content-Type': 'application/vnd.apple.pkpass',
    'Last-Modified': new Date(lastModified).toUTCString(),
    'Cache-Control': 'no-store',
  });
  response.send(buffer);
}

export default applePassService;
