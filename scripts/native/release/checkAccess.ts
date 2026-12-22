import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { createAscToken } from './asc.ts';
import { EXPO_ACCOUNT, FIREBASE_PROJECT, readApp } from './app.ts';

// Read-only checks that APP's release credentials work; builds, submits and writes nothing, and never prints a secret.
//   expo  EXPO_TOKEN works and EAS holds the build and submit credentials (--keys adds @name=value lines for releaseSetup.sh)
//   asc   ASC_API_KEY_ID, ASC_API_ISSUER_ID, ASC_API_KEY_P8 (or ASC_API_KEY_P8_PATH) can read the app ASC_APP_ID
//   gcp   GOOGLE_APPLICATION_CREDENTIALS can write the version gate appConfig/<app>
//   play  PLAY_KEY_PATH can open (and discard) a Play Console edit for the app
//   ci    expo, asc and gcp, as the release workflow's dry run
const app = readApp();
const failures: string[] = [];
const ok = (message: string) => console.log(`✓ ${message}`);
const note = (message: string) => console.log(`• ${message}`);
const fail = (message: string) => {
  failures.push(message);
  console.log(
    process.env.GITHUB_ACTIONS ? `::error::${message}` : `✗ ${message}`,
  );
};

type Credentials = {
  iosAppCredentials: {
    appleAppIdentifier: { bundleIdentifier: string } | null;
    appStoreConnectApiKeyForSubmissions: { keyIdentifier: string } | null;
    iosAppBuildCredentialsList: {
      iosDistributionType: string;
      distributionCertificate: { id: string } | null;
      provisioningProfile: { id: string } | null;
    }[];
  }[];
  androidAppCredentials: {
    applicationIdentifier: string | null;
    googleServiceAccountKeyForSubmissions: { clientEmail: string } | null;
    androidAppBuildCredentialsList: {
      isDefault: boolean;
      androidKeystore: {
        id: string;
        sha1CertificateFingerprint: string | null;
        sha256CertificateFingerprint: string | null;
      } | null;
    }[];
  }[];
  ownerAccount: { googleServiceAccountKeys: { clientEmail: string }[] };
};

const EXPO_QUERY = `query ReleaseCredentials($fullName: String!) {
  app { byFullName(fullName: $fullName) {
    iosAppCredentials { appleAppIdentifier { bundleIdentifier } appStoreConnectApiKeyForSubmissions { keyIdentifier }
      iosAppBuildCredentialsList { iosDistributionType distributionCertificate { id } provisioningProfile { id } } }
    androidAppCredentials { applicationIdentifier googleServiceAccountKeyForSubmissions { clientEmail }
      androidAppBuildCredentialsList { isDefault androidKeystore { id sha1CertificateFingerprint sha256CertificateFingerprint } } }
    ownerAccount { googleServiceAccountKeys { clientEmail } }
  } }
}`;

async function checkExpo(): Promise<void> {
  const session = process.env.EXPO_SESSION;
  if (!process.env.EXPO_TOKEN && !session)
    return fail(
      'Neither EXPO_TOKEN nor a signed-in eas session is available, so the EAS credentials could not be checked.',
    );
  const response = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.EXPO_TOKEN
        ? { authorization: `Bearer ${process.env.EXPO_TOKEN}` }
        : { 'expo-session': session ?? '' }),
    },
    body: JSON.stringify({
      query: EXPO_QUERY,
      variables: { fullName: app.expoFullName },
    }),
  });
  if (response.status === 401 || response.status === 403) {
    return fail(
      `Expo refused EXPO_TOKEN (${response.status}): revoked, expired or mistyped. Make one at https://expo.dev/accounts/${EXPO_ACCOUNT}/settings/access-tokens`,
    );
  }
  const body = (await response.json()) as {
    data?: { app?: { byFullName: Credentials } | null };
    errors?: { message: string }[];
  };
  const creds = body.data?.app?.byFullName;
  if (!creds)
    return fail(
      `EXPO_TOKEN can't read ${app.expoFullName}: ${body.errors?.map((e) => e.message).join('; ') ?? response.status}`,
    );
  ok(
    `${process.env.EXPO_TOKEN ? 'EXPO_TOKEN' : 'Your eas sign-in'} can read ${app.expoFullName}`,
  );

  const ios = creds.iosAppCredentials.find(
    (c) => c.appleAppIdentifier?.bundleIdentifier === app.bundleId,
  );
  const iosBuild =
    ios?.iosAppBuildCredentialsList.some(
      (b) =>
        b.iosDistributionType === 'APP_STORE' &&
        b.distributionCertificate &&
        b.provisioningProfile,
    ) ?? false;
  const ascKey = ios?.appStoreConnectApiKeyForSubmissions?.keyIdentifier ?? '';
  const android = creds.androidAppCredentials.find(
    (c) => c.applicationIdentifier === app.bundleId,
  );
  const defaultKeystore =
    android?.androidAppBuildCredentialsList.find(
      (b) => b.isDefault && b.androidKeystore,
    )?.androidKeystore ?? null;
  const keystore = defaultKeystore !== null;
  const playKey =
    android?.googleServiceAccountKeyForSubmissions?.clientEmail ?? '';
  const report = (held: boolean, yes: string, no: string) =>
    held ? ok(yes) : fail(no);
  report(
    iosBuild,
    'EAS has the iOS App Store certificate and profile',
    'EAS has no iOS App Store build credentials',
  );
  report(
    Boolean(ascKey),
    `EAS submits to TestFlight with App Store Connect key ${ascKey}`,
    'EAS has no App Store Connect key for submissions',
  );
  report(
    keystore,
    'EAS has the default Android upload keystore',
    'EAS has no default Android keystore',
  );
  report(
    Boolean(playKey),
    `EAS submits to Google Play as ${playKey}`,
    'EAS has no Google Play service account key for submissions',
  );
  if (process.argv.includes('--keys')) {
    console.log(
      `@token=ok\n@iosBuild=${iosBuild ? 'yes' : ''}\n@ascKey=${ascKey}\n@androidKeystore=${keystore ? 'yes' : ''}\n@androidSha1=${defaultKeystore?.sha1CertificateFingerprint ?? ''}\n@androidSha256=${defaultKeystore?.sha256CertificateFingerprint ?? ''}\n@playKey=${playKey}\n@accountPlayKeys=${creds.ownerAccount.googleServiceAccountKeys.map((k) => k.clientEmail).join(' ')}`,
    );
  }
}

async function checkAsc(): Promise<void> {
  const {
    ASC_API_KEY_ID: keyId,
    ASC_API_ISSUER_ID: issuerId,
    ASC_APP_ID: appId,
    ASC_API_KEY_P8_PATH: p8Path,
  } = process.env;
  const p8 =
    process.env.ASC_API_KEY_P8 || (p8Path ? readFileSync(p8Path, 'utf8') : '');
  if (!keyId || !issuerId || !p8)
    return note(
      "The App Store Connect key is not set, so the version gate can't check TestFlight or hand the build to testers; iOS users are prompted only by running it by hand with force.",
    );
  if (!appId)
    return fail(
      `No App Store Connect app id for ${app.id} (App Store Connect → Apps → ${app.name} → App Information → Apple ID).`,
    );
  const token = (() => {
    try {
      return createAscToken(keyId, issuerId, p8);
    } catch {
      return null;
    }
  })();
  if (!token)
    return fail(
      'The App Store Connect .p8 key could not be read. Use the AuthKey_<KEY ID>.p8 file as downloaded.',
    );
  const response = await fetch(
    `https://api.appstoreconnect.apple.com/v1/apps/${encodeURIComponent(appId)}?fields[apps]=bundleId,name`,
    {
      headers: { authorization: `Bearer ${token}` },
    },
  );
  const problems: Record<number, string> = {
    401: 'App Store Connect refused the key (401): the Key ID, Issuer ID and .p8 do not belong together, or the key was revoked.',
    403: 'The App Store Connect key has no access to this app (403). Give it the App Manager role.',
    404: `App Store Connect has no app with Apple ID ${appId}.`,
  };
  if (!response.ok)
    return fail(
      problems[response.status] ??
        `App Store Connect answered ${response.status}.`,
    );
  const { attributes } = (
    (await response.json()) as {
      data: { attributes: { bundleId: string; name: string } };
    }
  ).data;
  if (attributes.bundleId !== app.bundleId)
    return fail(
      `Apple ID ${appId} is "${attributes.name}" (${attributes.bundleId}), not ${app.bundleId}.`,
    );
  ok(
    `The App Store Connect key can read ${attributes.name} (${app.bundleId}, Apple ID ${appId})`,
  );
}

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

function serviceAccount(path: string | undefined): ServiceAccount | null {
  try {
    const key = JSON.parse(
      readFileSync(path ?? '', 'utf8'),
    ) as Partial<ServiceAccount> & { type?: string };
    return key.type === 'service_account' && key.client_email && key.private_key
      ? (key as ServiceAccount)
      : null;
  } catch {
    return null;
  }
}

async function googleToken(
  key: ServiceAccount,
  scope: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const audience = key.token_uri ?? 'https://oauth2.googleapis.com/token';
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iss: key.client_email, scope, aud: audience, iat: now, exp: now + 3600 })}`;
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(key.private_key)
    .toString('base64url');
  const response = await fetch(audience, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = (await response.json()) as {
    access_token?: string;
    error_description?: string;
  };
  if (!body.access_token)
    throw new Error(
      `Google refused the key: ${body.error_description ?? response.status} (deleted or disabled?)`,
    );
  return body.access_token;
}

async function checkGcp(): Promise<void> {
  const key = serviceAccount(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (!key)
    return fail(
      'GOOGLE_APPLICATION_CREDENTIALS is not a service account key (the FIREBASE_SERVICE_ACCOUNT_MOONDREAMS_DEV_APPS secret).',
    );
  const token = await googleToken(
    key,
    'https://www.googleapis.com/auth/cloud-platform',
  );
  const permissions = [
    'datastore.entities.get',
    'datastore.entities.update',
    'datastore.entities.create',
  ];
  const response = await fetch(
    `https://cloudresourcemanager.googleapis.com/v1/projects/${FIREBASE_PROJECT}:testIamPermissions`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ permissions }),
    },
  );
  if (!response.ok)
    return fail(
      `Could not test ${key.client_email}'s permissions on ${FIREBASE_PROJECT} (HTTP ${response.status}).`,
    );
  const held = new Set(
    ((await response.json()) as { permissions?: string[] }).permissions ?? [],
  );
  const missing = permissions.filter((permission) => !held.has(permission));
  if (missing.length > 0) {
    return fail(
      `${key.client_email} lacks ${missing.join(', ')}, so it can't write appConfig/${app.id}. Give it Cloud Datastore User (roles/datastore.user).`,
    );
  }
  ok(`${key.client_email} can write the version gate appConfig/${app.id}`);
}

async function checkPlay(): Promise<void> {
  const key = serviceAccount(process.env.PLAY_KEY_PATH);
  if (!key) return fail('PLAY_KEY_PATH is not a service account JSON key.');
  const token = await googleToken(
    key,
    'https://www.googleapis.com/auth/androidpublisher',
  );
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${app.bundleId}/edits`;
  const response = await fetch(base, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  if (response.ok) {
    const { id } = (await response.json()) as { id: string };
    await fetch(`${base}/${id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
    });
    return ok(`${key.client_email} can publish ${app.bundleId} on Google Play`);
  }
  const text = await response.text();
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(text))
    return fail(
      'The Google Play Android Developer API is off in the key’s Google Cloud project.',
    );
  if (response.status === 404)
    return fail(
      `Google Play has no app ${app.bundleId} that ${key.client_email} can see (create it, and upload the first build by hand).`,
    );
  fail(
    `Google Play refused ${key.client_email} (${response.status}). Invite it in Play Console → Users and permissions; a new invite can take a few minutes to apply.`,
  );
}

const checks: Record<string, () => Promise<void>> = {
  expo: checkExpo,
  asc: checkAsc,
  gcp: checkGcp,
  play: checkPlay,
};
const mode = process.argv[2] ?? '';
const chosen =
  mode === 'ci' ? ['expo', 'asc', 'gcp'] : mode in checks ? [mode] : [];
if (chosen.length === 0) {
  console.error(
    'Use: tsx scripts/native/release/checkAccess.ts expo | asc | gcp | play | ci',
  );
  process.exit(2);
}
await chosen.reduce(
  (previous, name) =>
    previous.then(() =>
      checks[name]().catch((error: unknown) =>
        fail(
          `${name}: ${error instanceof Error ? error.message : String(error)}`,
        ),
      ),
    ),
  Promise.resolve(),
);
process.exit(failures.length > 0 ? 1 : 0);
