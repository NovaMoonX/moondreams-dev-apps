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

const deviceRef = (cardRef: DocumentReference, deviceId: string) =>
  cardRef.collection('appleDevices').doc(deviceId);

/** Saves a device and mirrors its id on the card in one transaction, so the list call is one query. `true` when the device is new to this card; a known one only gets its push token updated. */
export async function registerDevice(
  db: Firestore,
  cardRef: DocumentReference,
  device: AppleDevice,
  now: number,
): Promise<boolean> {
  const ref = deviceRef(cardRef, device.deviceLibraryIdentifier);
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    transaction.set(ref, {
      deviceLibraryIdentifier: device.deviceLibraryIdentifier,
      pushToken: device.pushToken,
      createdAt: existing.data()?.createdAt ?? now,
      updatedAt: now,
    });
    transaction.update(cardRef, {
      'apple.deviceIds': FieldValue.arrayUnion(device.deviceLibraryIdentifier),
    });
    return !existing.exists;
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
  await batch.commit();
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
