/**
 * Maintainer-only: moves each member's push device tokens out of the shared `users/{uid}` profile into
 * `userDevices/{uid}` (readable by that member only) and empties the profile's list. Safe to re-run.
 *
 *   tsx scripts/users/moveDeviceTokens.ts [--project moondreams-dev-apps] [--dry-run]
 *   tsx scripts/users/moveDeviceTokens.ts --emulator [--dry-run]
 *
 * Prints counts only, never a token. `--emulator` targets the local Firestore emulator.
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const BATCH_SIZE = 400;
const MAX_TOKENS = 200;

const args = process.argv.slice(2);
const flag = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? (args[index + 1] ?? null) : null;
};
const isDryRun = args.includes('--dry-run');
const isEmulator = args.includes('--emulator');
const project = flag('project') ?? 'moondreams-dev-apps';

if (isEmulator) {
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
} else if (process.env.FIRESTORE_EMULATOR_HOST) {
  console.error(
    'Refused: an emulator host is set. Pass --emulator to use it, or unset it for production.',
  );
  process.exit(1);
}

if (getApps().length === 0) initializeApp({ projectId: project });
const firestore = getFirestore();

const readTokens = (value: unknown) =>
  Array.isArray(value)
    ? value.filter(
        (token): token is string => typeof token === 'string' && token !== '',
      )
    : [];

const main = async () => {
  const snapshot = await firestore.collection('users').get();
  const counts = {
    scanned: 0,
    moved: 0,
    profilesEmptied: 0,
    unchanged: 0,
    trimmed: 0,
  };
  let batch = firestore.batch();
  let pending = 0;

  const flush = async () => {
    if (pending === 0) return;
    if (!isDryRun) await batch.commit();
    batch = firestore.batch();
    pending = 0;
  };

  for (const doc of snapshot.docs) {
    counts.scanned += 1;
    const legacy = readTokens(doc.data().fcmTokens);
    if (legacy.length === 0) {
      counts.unchanged += 1;
      continue;
    }

    const tokens = [...new Set(legacy)];
    if (tokens.length > MAX_TOKENS) counts.trimmed += 1;
    batch.set(
      firestore.doc(`userDevices/${doc.id}`),
      {
        uid: doc.id,
        fcmTokens: FieldValue.arrayUnion(...tokens.slice(-MAX_TOKENS)),
        updatedAt: Date.now(),
      },
      { merge: true },
    );
    batch.update(doc.ref, { fcmTokens: [] });
    pending += 2;
    counts.moved += 1;
    counts.profilesEmptied += 1;
    if (pending >= BATCH_SIZE) await flush();
  }
  await flush();

  console.log(
    `${isDryRun ? 'Dry run: nothing written. ' : ''}${JSON.stringify(counts)}`,
  );
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
