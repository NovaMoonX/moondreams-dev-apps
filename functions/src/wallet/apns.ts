import { connect, constants } from 'node:http2';

import { logger } from 'firebase-functions';

import { isRunningInEmulator } from '../emulator.js';
import type { ApplePassSigning } from './applePass.js';

const APNS_ORIGIN = 'https://api.push.apple.com';
const PUSH_TIMEOUT_MS = 10_000;

export interface PushResult {
  ok: boolean;
  status: number;
  reason: string | null;
}

export interface PassPusher {
  push: (pushToken: string) => Promise<PushResult>;
  close: () => void;
}

const readReason = (body: string): string | null => {
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    return typeof parsed.reason === 'string' ? parsed.reason : null;
  } catch {
    return null;
  }
};

/** Whether Apple says a device's push token is no longer valid, so the device is forgotten. */
export const isInvalidPushToken = (result: PushResult) =>
  result.status === 410 ||
  (result.status === 400 && result.reason === 'BadDeviceToken');

/** Wakes a device so it asks for its updated pass: an empty push to the pass's topic, over one connection for a whole run. Emulators never connect. */
export function createPassPusher(signing: ApplePassSigning): PassPusher {
  if (isRunningInEmulator()) {
    return {
      push: async () => {
        logger.info('waypoint.wallet.pushSkipped');
        return { ok: true, status: 200, reason: null };
      },
      close: () => undefined,
    };
  }
  const session = connect(APNS_ORIGIN, {
    cert: signing.certificatePem,
    key: signing.privateKeyPem,
  });
  session.on('error', (error) =>
    logger.warn('waypoint.wallet.pushConnectionError', {
      name: error?.name ?? 'Error',
    }),
  );
  const push = (pushToken: string) =>
    new Promise<PushResult>((resolve) => {
      if (!/^[0-9a-fA-F]{1,200}$/.test(pushToken) || session.destroyed) {
        resolve({ ok: false, status: 0, reason: 'InvalidPushToken' });
        return;
      }
      const request = session.request({
        [constants.HTTP2_HEADER_METHOD]: 'POST',
        [constants.HTTP2_HEADER_PATH]: `/3/device/${pushToken}`,
        'apns-topic': signing.passTypeIdentifier,
      });
      let status = 0;
      let body = '';
      const finish = (reason: string | null) => {
        request.close();
        resolve({
          ok: status === 200,
          status,
          reason: reason ?? readReason(body),
        });
      };
      request.setTimeout(PUSH_TIMEOUT_MS, () => finish('Timeout'));
      request.on('response', (headers) => {
        status = Number(headers[constants.HTTP2_HEADER_STATUS]);
      });
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => {
        body += chunk;
      });
      request.on('end', () => finish(null));
      request.on('error', () => finish('RequestError'));
      request.end('{}');
    });
  return { push, close: () => session.close() };
}
