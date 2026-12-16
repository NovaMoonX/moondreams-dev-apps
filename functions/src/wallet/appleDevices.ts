import {
  FieldValue,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';

/** A device that has the pass and asked to hear when it changes. */
export interface AppleDevice {
  deviceLibraryIdentifier: string;
  pushToken: string;
}

/** More phones than one person carries; past it a new device is refused. */
export const MAX_DEVICES_PER_CARD = 20;

export type RegisterResult = 'NEW' | 'KNOWN' | 'FULL' | 'NO_CARD';

const deviceRef = (cardRef: DocumentReference, deviceId: string) =>
  cardRef.collection('appleDevices').doc(deviceId);

/** Saves a device and mirrors its id on the card in one transaction, so the list call is one query. A known device only gets its push token updated. */
export async function registerDevice(
  db: Firestore,
  cardRef: DocumentReference,
  device: AppleDevice,
  now: number,
): Promise<RegisterResult> {
  const ref = deviceRef(cardRef, device.deviceLibraryIdentifier);
  return db.runTransaction(async (transaction) => {
    const card = await transaction.get(cardRef);
    const existing = await transaction.get(ref);
    if (!card.exists) return 'NO_CARD';
    const deviceIds: unknown = card.get('apple.deviceIds');
    const count = Array.isArray(deviceIds) ? deviceIds.length : 0;
    if (!existing.exists && count >= MAX_DEVICES_PER_CARD) return 'FULL';
    transaction.set(ref, {
      deviceLibraryIdentifier: device.deviceLibraryIdentifier,
      pushToken: device.pushToken,
      createdAt: existing.data()?.createdAt ?? now,
      updatedAt: now,
    });
    transaction.update(cardRef, {
      'apple.deviceIds': FieldValue.arrayUnion(device.deviceLibraryIdentifier),
    });
    return existing.exists ? 'KNOWN' : 'NEW';
  });
}

/** Forgets a device on a card; harmless when it is already gone. */
export async function removeDevice(
  db: Firestore,
  cardRef: DocumentReference,
  deviceId: string,
): Promise<void> {
  const batch = db.batch();
  batch.delete(deviceRef(cardRef, deviceId));
  batch.update(cardRef, {
    'apple.deviceIds': FieldValue.arrayRemove(deviceId),
  });
  await batch.commit().catch((error: { code?: unknown }) => {
    if (error?.code !== 5) throw error;
  });
}

export async function readDevices(
  cardRef: DocumentReference,
): Promise<(AppleDevice & { id: string })[]> {
  const snapshot = await cardRef.collection('appleDevices').get();
  return snapshot.docs.flatMap((doc) => {
    const data = doc.data();
    return typeof data.pushToken === 'string'
      ? [
          {
            id: doc.id,
            deviceLibraryIdentifier: doc.id,
            pushToken: data.pushToken,
          },
        ]
      : [];
  });
}
