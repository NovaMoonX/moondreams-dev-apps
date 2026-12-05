/**
 * Maintainer-only: moves each member's email out of the shared `users/{uid}` profile into `userContacts/{uid}`
 * (readable by that member and the admin only) and clears a name that is the email. Safe to re-run.
 *
 *   tsx scripts/users/moveEmails.ts [--project moondreams-dev-apps] [--dry-run]
 *   tsx scripts/users/moveEmails.ts --emulator [--dry-run]
 *
 * Prints counts only, never an email. `--emulator` targets the local Auth and Firestore emulators.
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const BATCH_SIZE = 400;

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
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
} else if (
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST
) {
  console.error(
    'Refused: an emulator host is set. Pass --emulator to use it, or unset it for production.',
  );
  process.exit(1);
}

if (getApps().length === 0) initializeApp({ projectId: project });
const firestore = getFirestore();
const auth = getAuth();

const readAuthEmail = async (uid: string) =>
  auth.getUser(uid).then(
    (user) => user.email ?? null,
    () => null,
  );

const main = async () => {
  const snapshot = await firestore.collection('users').get();
  const counts = {
    scanned: 0,
    contactsWritten: 0,
    emailsCleared: 0,
    namesCleared: 0,
    unchanged: 0,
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
    const data = doc.data();
    const legacyEmail =
      typeof data.email === 'string' && data.email !== '' ? data.email : null;
    const hasEmailName =
      typeof data.displayName === 'string' && data.displayName.includes('@');
    const contactRef = firestore.doc(`userContacts/${doc.id}`);
    const contact = await contactRef.get();

    const isEmailLeft = data.email !== null && data.email !== undefined;
    const needsContact =
      !contact.exists && (legacyEmail !== null || isEmailLeft);
    if (!needsContact && !isEmailLeft && !hasEmailName) {
      counts.unchanged += 1;
      continue;
    }

    if (needsContact) {
      const email = (await readAuthEmail(doc.id)) ?? legacyEmail;
      batch.set(contactRef, { uid: doc.id, email, updatedAt: Date.now() });
      pending += 1;
      counts.contactsWritten += 1;
    }
    if (isEmailLeft || hasEmailName) {
      batch.update(doc.ref, {
        ...(isEmailLeft ? { email: null } : {}),
        ...(hasEmailName ? { displayName: null } : {}),
      });
      pending += 1;
      if (isEmailLeft) counts.emailsCleared += 1;
      if (hasEmailName) counts.namesCleared += 1;
    }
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
