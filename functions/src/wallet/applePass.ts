import { createHash } from 'node:crypto';

import { logger } from 'firebase-functions';
import forge from 'node-forge';
import { ZipFile } from 'yazl';

import { PASS_IMAGES } from './passImages.js';
import type { WalletCard } from './types.js';

/** Waypoint's road-sign charcoal, white values and marigold labels: a pass has no dark mode, so one trio serves both. */
const PASS_COLORS = {
  backgroundColor: 'rgb(46, 50, 54)',
  foregroundColor: 'rgb(255, 255, 255)',
  labelColor: 'rgb(242, 169, 0)',
};

export interface ApplePassSigning {
  passTypeIdentifier: string;
  teamIdentifier: string;
  certificatePem: string;
  privateKeyPem: string;
  wwdrPem: string;
}

/** Reads the signing secret's JSON; anything malformed is `null` and logs which part, never its content. */
export function readApplePassSigning(
  raw: string | null,
): ApplePassSigning | null {
  if (raw === null) return null;
  const fail = (reason: string) => {
    logger.warn('waypoint.wallet.signingInvalid', { reason });
    return null;
  };
  const parsed = (() => {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  })();
  if (parsed === null || typeof parsed !== 'object') return fail('not-json');
  const read = (key: string) =>
    typeof parsed[key] === 'string' && (parsed[key] as string).trim() !== ''
      ? (parsed[key] as string).trim()
      : null;
  const signing = {
    passTypeIdentifier: read('passTypeIdentifier'),
    teamIdentifier: read('teamIdentifier'),
    certificatePem: read('certificatePem'),
    privateKeyPem: read('privateKeyPem'),
    wwdrPem: read('wwdrPem'),
  };
  const missing = Object.entries(signing).find(([, value]) => value === null);
  if (missing) return fail(`missing-${missing[0]}`);
  const complete = signing as ApplePassSigning;
  try {
    forge.pki.certificateFromPem(complete.certificatePem);
  } catch {
    return fail('bad-certificate');
  }
  try {
    forge.pki.certificateFromPem(complete.wwdrPem);
  } catch {
    return fail('bad-wwdr');
  }
  try {
    forge.pki.privateKeyFromPem(complete.privateKeyPem);
  } catch {
    return fail('bad-key');
  }
  return complete;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

interface PassBackField {
  key: string;
  label: string;
  value: string;
  attributedValue?: string;
  dataDetectorTypes?: string[];
  changeMessage?: string;
}

export interface PassOptions {
  relevantAt?: number | null;
  /** Both together make the pass updatable. */
  webServiceURL?: string | null;
  authenticationToken?: string | null;
  voided?: boolean;
  /** The latest change worth telling the person about; a new value shows on the lock screen, an unchanged one never does. */
  lastMessage?: string | null;
}

/** The pass's `pass.json`: one card's fields mapped to Apple's generic layout, nothing else added. */
export function buildPassJson(
  card: WalletCard,
  signing: Pick<ApplePassSigning, 'passTypeIdentifier' | 'teamIdentifier'>,
  serial: string,
  options: PassOptions = {},
) {
  const relevantAt = options.relevantAt ?? null;
  const field = (key: string, label: string, value: string) => ({
    key,
    label,
    value,
  });
  const [second, third] = card.lines;
  return {
    formatVersion: 1,
    passTypeIdentifier: signing.passTypeIdentifier,
    teamIdentifier: signing.teamIdentifier,
    serialNumber: serial,
    organizationName: 'Waypoint',
    description: `${card.header.title} on Waypoint`,
    logoText: card.header.title,
    ...PASS_COLORS,
    sharingProhibited: true,
    ...(options.webServiceURL && options.authenticationToken
      ? {
          webServiceURL: options.webServiceURL,
          authenticationToken: options.authenticationToken,
        }
      : {}),
    ...(options.voided ? { voided: true } : {}),
    expirationDate: new Date(card.expiresAt).toISOString(),
    ...(relevantAt !== null && relevantAt < card.expiresAt
      ? { relevantDate: new Date(relevantAt).toISOString() }
      : {}),
    generic: {
      headerFields: card.header.subtitle
        ? [field('dates', '', card.header.subtitle)]
        : [],
      primaryFields: [field('main', card.main.label, card.main.value)],
      secondaryFields: second
        ? [field('line2', second.label, second.value)]
        : [],
      auxiliaryFields: third ? [field('line3', third.label, third.value)] : [],
      backFields: [
        ...(typeof options.lastMessage === 'string'
          ? [
              {
                key: 'change',
                label: 'Latest change',
                value: options.lastMessage,
                changeMessage: '%@',
              } satisfies PassBackField,
            ]
          : []),
        ...card.details.map((detail, index): PassBackField => ({
          key: `detail${index}`,
          label: detail.label,
          value: detail.value,
          ...(detail.url
            ? {
                attributedValue: `<a href="${escapeHtml(detail.url)}">${escapeHtml(detail.value)}</a>`,
              }
            : {
                dataDetectorTypes: [
                  'PKDataDetectorTypeLink',
                  'PKDataDetectorTypeAddress',
                ],
              }),
        })),
      ],
    },
  };
}

const sha1 = (data: Buffer) => createHash('sha1').update(data).digest('hex');

/** A detached PKCS #7 signature of the manifest with the pass certificate, carrying Apple's intermediate certificate. */
function signManifest(manifest: Buffer, signing: ApplePassSigning): Buffer {
  const certificate = forge.pki.certificateFromPem(signing.certificatePem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString('binary'));
  p7.addCertificate(certificate);
  p7.addCertificate(forge.pki.certificateFromPem(signing.wwdrPem));
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(signing.privateKeyPem),
    certificate,
    digestAlgorithm: forge.pki.oids.sha1,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      {
        type: forge.pki.oids.signingTime,
        // node-forge types the signing time as a string but reads a Date.
        value: new Date() as unknown as string,
      },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

/** Every file of the signed pass by name, `manifest.json` and `signature` included. */
export function buildPassFiles(
  card: WalletCard,
  signing: ApplePassSigning,
  serial: string,
  options: PassOptions = {},
): Record<string, Buffer> {
  const files: Record<string, Buffer> = {
    'pass.json': Buffer.from(
      JSON.stringify(buildPassJson(card, signing, serial, options)),
    ),
    ...Object.fromEntries(
      Object.entries(PASS_IMAGES).map(([name, base64]) => [
        name,
        Buffer.from(base64, 'base64'),
      ]),
    ),
  };
  const manifest = Buffer.from(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(files).map(([name, data]) => [name, sha1(data)]),
      ),
    ),
  );
  return {
    ...files,
    'manifest.json': manifest,
    signature: signManifest(manifest, signing),
  };
}

/** The signed `.pkpass` for one card. */
export async function buildApplePass(
  card: WalletCard,
  signing: ApplePassSigning,
  serial: string,
  options: PassOptions = {},
): Promise<Buffer> {
  const zip = new ZipFile();
  Object.entries(buildPassFiles(card, signing, serial, options)).forEach(
    ([name, data]) => zip.addBuffer(data, name),
  );
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}
