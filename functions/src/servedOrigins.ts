import type { Request } from 'firebase-functions/v2/https';
import type { Response } from 'express';

import { isRunningInEmulator } from './emulator.js';

const ALLOWED_ORIGINS: (string | RegExp)[] = [
  'https://apps.moondreams.dev',
  /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
];

/** The pages a browser-called HTTP function answers; the dev server and a phone on the LAN load over plain HTTP from any host. */
export const SERVED_ORIGINS: (string | RegExp)[] = isRunningInEmulator()
  ? [...ALLOWED_ORIGINS, /^http:\/\/[^/]+:\d+$/]
  : ALLOWED_ORIGINS;

export const isServedOrigin = (
  origin: string | undefined,
  allowedOrigins: readonly (string | RegExp)[],
) =>
  origin !== undefined &&
  allowedOrigins.some((entry) =>
    typeof entry === 'string' ? entry === origin : entry.test(origin),
  );

const PREFLIGHT_MAX_AGE_SECONDS = 7200;

/** Allows a served page to call the function and answers its preflight itself, cached for two hours (the `cors` option cannot set a max age); true once the request is answered. */
export const answerServedCors = (req: Request, res: Response) => {
  const { origin } = req.headers;
  res.vary('Origin');
  if (isServedOrigin(origin, SERVED_ORIGINS)) {
    res.setHeader('Access-Control-Allow-Origin', origin as string);
  }
  if (req.method !== 'OPTIONS') return false;
  res.vary('Access-Control-Request-Headers');
  res.setHeader('Access-Control-Allow-Methods', 'POST');
  const requested = req.headers['access-control-request-headers'];
  if (requested) res.setHeader('Access-Control-Allow-Headers', requested);
  res.setHeader('Access-Control-Max-Age', String(PREFLIGHT_MAX_AGE_SECONDS));
  res.status(204).end();
  return true;
};
