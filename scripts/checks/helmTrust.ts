import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const keyQueries = read('src/apps/helm/queries/helmKeyQueries.ts');
const sync = read('src/apps/helm/hooks/useHelmSync.ts');
const settings = read('src/apps/helm/components/settings/SettingsScreen.tsx');

assert.match(
  keyQueries,
  /createTrustedKeyStore\(/,
  'the key query is the shared trusted-key store',
);
assert.match(
  keyQueries,
  /export const openHelmEncryption = helmKeyStore\.getKey/,
  'opening goes through the store: a trusted browser opens with its kept copy, the server confirms it',
);
assert.match(
  keyQueries,
  /export const getHelmEncryption = helmKeyStore\.getWriteKey/,
  'writes take the write key: the server’s once it answers, the kept copy only offline',
);
const trustedKey = read('src/lib/security/trustedKey.ts');
assert.match(
  trustedKey,
  /navigator\.onLine === false/,
  'the write key uses the kept copy only when the browser is offline or the server does not answer',
);
assert.doesNotMatch(
  keyQueries,
  /localStorage\.setItem\([^)]*(key|encryption)\b/i,
  'the key itself is never written to localStorage',
);
assert.doesNotMatch(keyQueries, /console\./, 'the key query logs nothing');

assert.match(
  sync,
  /if \(isKept\) window\.addEventListener\('online', retryOnline\);\s*const serverKeyReady = isKept\s*\?\s*getHelmServerKey\(uid\)\s*:\s*Promise\.resolve\(encryption\);\s*void serverKeyReady\.then\(\s*\(\) =>\s*ensureHelmProfile\(uid\)/,
  'only the server’s key starts a profile; a kept key waits for the server and asks again once online',
);
assert.equal(
  (sync.match(/ensureHelmProfile\(/g) ?? []).length,
  1,
  'the profile is started in one place, after the key',
);
assert.match(
  sync,
  /\(isKeptKey\(encryption\)\s*\?\s*getHelmServerKey\(uid\)\s*:\s*Promise\.resolve\(encryption\)\s*\)\.then\(\(serverKey\) => ensureSelfWho\(uid, serverKey, name\)\)/,
  'a kept key never creates the person: only the server’s key does',
);
assert.doesNotMatch(
  sync,
  /createDropBoxPair|getHelmKey/,
  'the client never makes a key or a drop-box pair',
);

assert.match(
  settings,
  /<TrustBrowserRow[\s\S]*store=\{helmTrustStore\}/,
  'Settings offers the shared switch over Helm’s store',
);

const callable = read('functions/src/auth/signOutEverywhere.ts');
assert.ok(
  callable.includes('`trustedBrowsers/${uid}/browsers`') &&
    callable.indexOf('recursiveDelete') <
      callable.indexOf('revokeRefreshTokens'),
  'sign out everywhere deletes the trusted entries before it revokes sessions',
);
assert.match(
  callable,
  /enforceAppCheck: true/,
  'the callable enforces App Check',
);
assert.match(
  callable,
  /const uid = request\.auth\?\.uid;\s*if \(!uid\)/,
  'the callable acts only on the signed-in account',
);
assert.doesNotMatch(
  callable,
  /\b(helm|runway|pinch|recipes?|trips?|waypoint)\b/i,
  'the site callable carries no app’s words',
);
assert.doesNotMatch(
  read('src/apps/runway/screens/plan/SettingsScreen.tsx'),
  /onSignOutEverywhere/,
  'Runway does not offer sign out everywhere',
);
assert.match(
  settings,
  /onSignOutEverywhere=\{async \(\) => \{\s*await signOutEverywhere\(\);[\s\S]{0,160}?await logOut\(\{\s*hasAskedFirst: true,[\s\S]{0,80}?\}\)\.catch\(/,
  'Helm signs this browser out only after the server has ended every session, and leaves even if cleanup fails',
);
const row = read('src/components/TrustBrowserRow.tsx');
assert.ok(
  row.indexOf('getSignOutQuestions(uid)') > -1 &&
    row.indexOf('getSignOutQuestions(uid)') <
      row.indexOf('onSignOutEverywhere().catch'),
  'unsent work is asked about before the server ends any session',
);

console.log('helm trust checks passed');
