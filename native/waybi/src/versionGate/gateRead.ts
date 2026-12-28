import type { GateDoc } from './required';

// Reading the version gate as Waybi opens. Firebase's own reader starts up first (its saved data, its tokens) and took
// over 1.5 seconds on a test phone with a good signal (Dec 28), so the answer came after the app. The gate is public
// (firestore.rules lets anyone read appConfig), so a plain request asks for it too, and the first answer counts. Kept
// apart from React Native so a plain check can run it (scripts/checkVersionGate.mjs).

const FIELDS = ['iosVersion', 'androidVersion', 'androidPlayVersion', 'iosStoreUrl', 'androidStoreUrl'] as const;

/** Where the gate is over plain HTTP. `host`: Firestore itself, or the local emulator. */
export function gateUrl(host: string, projectId: string): string {
  return `${host}/v1/projects/${projectId}/databases/(default)/documents/appConfig/waybi`;
}

/** Firestore's own JSON (`{ fields: { androidVersion: { stringValue: '0.1.6' } } }`) as the gate. */
export function parseGate(body: unknown): GateDoc {
  const fields = (body as { fields?: Record<string, { stringValue?: unknown }> } | null)?.fields ?? {};
  const gate: GateDoc = {};
  for (const name of FIELDS) {
    const value = fields[name]?.stringValue;
    if (typeof value === 'string') gate[name] = value;
  }
  return gate;
}

/** The gate, asked with a plain request. A missing gate is an answer (nothing to update to); any other refusal isn't. */
export async function readGatePlainly(url: string, ask: typeof fetch): Promise<GateDoc> {
  // Not `cache: 'no-store'`: React Native adds the time to the address for that, and Firestore refuses the address.
  const response = await ask(url, { headers: { 'Cache-Control': 'no-cache' } });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`The version gate answered ${response.status}`);
  return parseGate(await response.json());
}

/** The first of these to answer. Fails only when all of them have, with the last one's reason. */
export function firstAnswer<T>(asks: Promise<T>[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let left = asks.length;
    for (const ask of asks) {
      ask.then(resolve, (error: unknown) => {
        left -= 1;
        if (left === 0) reject(error);
      });
    }
  });
}
