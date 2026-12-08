import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  type DocumentData,
  type DocumentReference,
} from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { syncEventReminders } from '../reminders/syncEventReminders.js';
import {
  getChangeKind,
  getChangedFields,
  pickTracked,
  planAt,
  toPlanItems,
  type PlanEntry,
} from './planAt.js';

if (getApps().length === 0) {
  initializeApp();
}

// A transaction commits at most 500 writes.
const MAX_WRITES = 450;
const REMINDER_FIELDS = [
  'dayIndex',
  'startTime',
  'timezone',
  'isArchived',
  'isPlaceholder',
];

type ItemKind = 'EVENT' | 'STAY' | 'RENTAL';
type Tracked = ReturnType<typeof pickTracked>;

interface RestoreInput {
  tripId: string;
  at: number;
  dryRun: boolean;
}

interface RestoreCounts {
  moveBack: number;
  comeBack: number;
  archive: number;
  archiveLinked: number;
  keptAdded: number;
  deletedSince: number;
}

interface RestoreResult {
  dryRun: boolean;
  counts: RestoreCounts;
  writes: number;
  versionId: string | null;
  versionAt: number | null;
  batchId: string | null;
}

interface ItemChange {
  kind: ItemKind;
  ref: DocumentReference;
  doc: DocumentData;
  update: Record<string, unknown>;
  isArchiving: boolean;
  isUnarchiving: boolean;
}

function parseInput(data: unknown): RestoreInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const tripId =
    typeof payload.tripId === 'string' ? payload.tripId.trim() : '';
  const at = typeof payload.at === 'number' ? payload.at : NaN;
  if (!tripId || !Number.isFinite(at) || at > Date.now()) {
    throw new HttpsError('invalid-argument', 'Choose a version to restore.');
  }
  return { tripId, at, dryRun: payload.dryRun === true };
}

const isSameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((item, index) => item === b[index])
    : a === b;

/** Puts events, stays and rentals back to a past moment, saving "Before restoring" first. Admins only. */
export const restoreWaypointTripVersion = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 180,
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request): Promise<RestoreResult> => {
    const authUid = request.auth?.uid;
    if (!authUid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to restore a version.',
      );
    }

    const input = parseInput(request.data);
    const firestore = getFirestore();
    const tripRef = firestore.doc(`apps/waypoint/trips/${input.tripId}`);

    try {
      const { result, trip, reminderEventRefs } =
        await firestore.runTransaction(async (transaction) => {
          const tripSnapshot = await transaction.get(tripRef);
          if (!tripSnapshot.exists) {
            throw new HttpsError(
              'not-found',
              "We couldn't find this trip — it may have been deleted.",
            );
          }

          const trip = tripSnapshot.data() as DocumentData;
          const role = (
            trip.members as Record<string, { role: string }> | undefined
          )?.[authUid]?.role;
          if (role !== 'ADMIN') {
            throw new HttpsError(
              'permission-denied',
              'Only trip Admins can restore a version.',
            );
          }

          const [events, stays, rentals, expenses, checklist, history] =
            await Promise.all([
              transaction.get(tripRef.collection('events')),
              transaction.get(tripRef.collection('stays')),
              transaction.get(tripRef.collection('rentals')),
              transaction.get(tripRef.collection('expenses')),
              transaction.get(tripRef.collection('checklist')),
              transaction.get(
                tripRef.collection('history').where('at', '>', input.at),
              ),
            ]);

          const withId = (doc: { id: string; data(): DocumentData }) => ({
            id: doc.id,
            ...doc.data(),
          });
          const current = toPlanItems({
            events: events.docs.map(withId),
            stays: stays.docs.map(withId),
            rentals: rentals.docs.map(withId),
          });
          const target = planAt(
            current,
            history.docs.map((doc) => doc.data() as PlanEntry),
            input.at,
          );
          const targetByKey = new Map(
            target.map((item) => [
              `${item.itemKind}:${item.itemId}`,
              item.fields,
            ]),
          );

          const now = Date.now();
          const toChange = (
            kind: ItemKind,
            doc: { id: string; ref: DocumentReference; data(): DocumentData },
          ) => {
            const data = doc.data();
            const targetFields = targetByKey.get(`${kind}:${doc.id}`);
            const isArchived = data.isArchived === true;
            if (!targetFields) {
              if (kind !== 'EVENT' || isArchived) return [];
              return [
                {
                  kind,
                  ref: doc.ref,
                  doc: data,
                  update: {
                    isArchived: true,
                    archivedBy: authUid,
                    archivedAt: now,
                  },
                  isArchiving: true,
                  isUnarchiving: false,
                },
              ];
            }
            const tracked = pickTracked(kind, data);
            const fieldUpdate = Object.fromEntries(
              Object.entries(targetFields).filter(
                ([field, value]) =>
                  field !== 'isArchived' && !isSameValue(value, tracked[field]),
              ),
            );
            const shouldBeArchived =
              kind === 'EVENT' && targetFields.isArchived === true;
            const isArchiving = shouldBeArchived && !isArchived;
            const isUnarchiving =
              kind === 'EVENT' && !shouldBeArchived && isArchived;
            const update = {
              ...fieldUpdate,
              ...(isArchiving
                ? { isArchived: true, archivedBy: authUid, archivedAt: now }
                : {}),
              ...(isUnarchiving
                ? { isArchived: false, archivedBy: null, archivedAt: null }
                : {}),
            };
            if (Object.keys(update).length === 0) return [];
            return [
              {
                kind,
                ref: doc.ref,
                doc: data,
                update,
                isArchiving,
                isUnarchiving,
              },
            ];
          };

          const changes: ItemChange[] = [
            ...events.docs.flatMap((doc) => toChange('EVENT', doc)),
            ...stays.docs.flatMap((doc) => toChange('STAY', doc)),
            ...rentals.docs.flatMap((doc) => toChange('RENTAL', doc)),
          ];

          const linkedEventIds = new Set(
            [...expenses.docs, ...checklist.docs].flatMap((doc) => {
              const link = doc.data().linkedTo as {
                kind?: string;
                id?: string;
              } | null;
              return link?.kind === 'EVENT' && typeof link.id === 'string'
                ? [link.id]
                : [];
            }),
          );
          const archiving = changes.filter((change) => change.isArchiving);
          const presentKeys = new Set(
            current.map((item) => `${item.itemKind}:${item.itemId}`),
          );
          const counts: RestoreCounts = {
            moveBack: changes.filter((change) =>
              Object.keys(change.update).some(
                (field) =>
                  !['isArchived', 'archivedBy', 'archivedAt'].includes(field),
              ),
            ).length,
            comeBack: changes.filter((change) => change.isUnarchiving).length,
            archive: archiving.length,
            archiveLinked: archiving.filter((change) =>
              linkedEventIds.has(change.ref.id),
            ).length,
            keptAdded: [...stays.docs, ...rentals.docs].filter(
              (doc) =>
                !targetByKey.has(
                  `${doc.ref.parent.id === 'stays' ? 'STAY' : 'RENTAL'}:${doc.id}`,
                ),
            ).length,
            deletedSince: target.filter(
              (item) => !presentKeys.has(`${item.itemKind}:${item.itemId}`),
            ).length,
          };

          const writes = changes.length === 0 ? 0 : changes.length * 2 + 1;
          if (writes > MAX_WRITES) {
            throw new HttpsError(
              'failed-precondition',
              'This restore would change too many items at once. Restore a more recent version, or undo changes one at a time.',
            );
          }
          if (input.dryRun) {
            return {
              result: {
                dryRun: true,
                counts,
                writes,
                versionId: null,
                versionAt: null,
                batchId: null,
              },
              trip,
              reminderEventRefs: [],
            };
          }
          if (changes.length === 0) {
            return {
              result: {
                dryRun: false,
                counts,
                writes,
                versionId: null,
                versionAt: null,
                batchId: null,
              },
              trip,
              reminderEventRefs: [],
            };
          }

          const versionRef = tripRef.collection('versions').doc();
          const historyRef = tripRef.collection('history');
          const batchId = historyRef.doc().id;
          transaction.create(versionRef, {
            id: versionRef.id,
            tripId: input.tripId,
            kind: 'BEFORE_RESTORE',
            name: 'Before restoring',
            at: now - 1,
            createdBy: authUid,
            createdAt: now,
          });
          changes.forEach(({ kind, ref, doc, update }) => {
            transaction.update(ref, { ...update, lastEditedAt: now });
            const before: Tracked = pickTracked(kind, doc);
            const after: Tracked = pickTracked(kind, { ...doc, ...update });
            const entryRef = historyRef.doc();
            transaction.create(entryRef, {
              id: entryRef.id,
              tripId: input.tripId,
              itemKind: kind,
              itemId: ref.id,
              itemTitle: String(
                (kind === 'EVENT' ? doc.title : doc.name) ?? '',
              ),
              change: getChangeKind(before, after),
              changedFields: getChangedFields(kind, doc, { ...doc, ...update }),
              before,
              after,
              by: authUid,
              at: now,
              batchId,
              batchKind: 'RESTORE',
              relatedId: versionRef.id,
            });
          });

          return {
            result: {
              dryRun: false,
              counts,
              writes,
              versionId: versionRef.id,
              versionAt: now - 1,
              batchId,
            },
            trip,
            reminderEventRefs: changes
              .filter(
                (change) =>
                  change.kind === 'EVENT' &&
                  REMINDER_FIELDS.some((field) => field in change.update),
              )
              .map((change) => change.ref),
          };
        });

      if (reminderEventRefs.length > 0) {
        try {
          const touched = await firestore.getAll(...reminderEventRefs);
          await syncEventReminders(
            firestore,
            tripRef,
            trip,
            touched.filter(
              (doc) => doc.exists,
            ) as FirebaseFirestore.QueryDocumentSnapshot[],
          );
        } catch (error) {
          console.error('restoreWaypointTripVersion reminders failed', error);
        }
      }

      return result;
    } catch (error) {
      if (error instanceof HttpsError) {
        throw error;
      }
      console.error('restoreWaypointTripVersion failed', error);
      throw new HttpsError(
        'internal',
        'Something went wrong while restoring this version.',
      );
    }
  },
);
