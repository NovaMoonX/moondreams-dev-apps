import { sign } from 'node:crypto';

/** An App Store Connect API token: an ES256 JWT, valid for 15 minutes. */
export function createAscToken(
  keyId: string,
  issuerId: string,
  privateKeyPem: string,
  now = Date.now(),
): string {
  const iat = Math.floor(now / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${encode({ iss: issuerId, iat, exp: iat + 15 * 60, aud: 'appstoreconnect-v1' })}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  return `${unsigned}.${signature.toString('base64url')}`;
}

export type Resource = {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: { id: string } }>;
};

/** Calls the App Store Connect API with the key in ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_P8. */
export async function asc(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const {
    ASC_API_KEY_ID = '',
    ASC_API_ISSUER_ID = '',
    ASC_API_KEY_P8 = '',
  } = process.env;
  const response = await fetch(
    `https://api.appstoreconnect.apple.com/v1${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${createAscToken(ASC_API_KEY_ID, ASC_API_ISSUER_ID, ASC_API_KEY_P8)}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `App Store Connect ${method} ${path.split('?')[0]} → ${response.status}: ${text.slice(0, 500)}`,
    );
  return {
    status: response.status,
    json: text ? (JSON.parse(text) as unknown) : null,
  };
}
