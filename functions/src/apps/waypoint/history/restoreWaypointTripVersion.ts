import { getApps, initializeApp } from 'firebase-admin/app';
import {
  FieldValue,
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
// A list of records is tracked as JSON text, so a restore writes it back as the list.
const toStoredList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const SNAPSHOT_FIELDS = [
  'startAt',
  'endAt',
  'startTime',
  'endTime',
  'arriveByTime',
  'locationName',
  'dayIndex',
  'endDayIndex',
];
const DAY_MS = 86_400_000;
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
  name: string | null;
  latestAt: number | null;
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
  batchAt: number | null;
  remindersSynced: boolean;
}

interface ItemChange {
  kind: ItemKind;
  ref: DocumentReference;
  doc: DocumentData;
  update: Record<string, unknown>;
  isArchiving: boolean;
  isUnarchiving: boolean;
}

/** Who an outing is for: everyone when every stop is, otherwise the people its stops name. */
function getOutingPeople(stops: DocumentData[], memberIds: string[]) {
  const isForEveryone = (stop: DocumentData) => stop.attendeeTargetType !== 'SPECIFIC_MEMBERS';
  const assigned = (stop: DocumentData): string[] =>
    Array.isArray(stop.assignedMemberIds) ? stop.assignedMemberIds : [];
  if (stops.every(isForEveryone)) {
    return { attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: [] as string[] };
  }
  return {
    attendeeTargetType: 'SPECIFIC_MEMBERS',
    assignedMemberIds: Array.from(
      new Set(stops.flatMap((stop) => (isForEveryone(stop) && assigned(stop).length === 0 ? memberIds : assigned(stop)))),
    ),
  };
}

function parseInput(data: unknown): RestoreInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const tripId =
    typeof payload.tripId === 'string' ? payload.tripId.trim() : '';
  const at = typeof payload.at === 'number' ? payload.at : NaN;
  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(tripId) ||
    !Number.isFinite(at) ||
    at > Date.now()
  ) {
    throw new HttpsError('invalid-argument', 'Choose a version to restore.');
  }
  const name =
    typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim().slice(0, 60)
      : null;
  const latestAt =
    typeof payload.latestAt === 'number' && Number.isFinite(payload.latestAt)
      ? payload.latestAt
      : null;
  return { tripId, at, dryRun: payload.dryRun === true, name, latestAt };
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

          // Travel is not part of a restore, so its changes neither block one nor count toward it.
          const planHistory = history.docs.filter(
            (doc) => doc.data().itemKind !== 'TRAVEL',
          );
          const latestAt = input.latestAt;
          if (
            latestAt !== null &&
            planHistory.some((doc) => (doc.data().at as number) > latestAt)
          ) {
            throw new HttpsError(
              'failed-precondition',
              'The plan changed after this restore, so it can’t be undone here.',
            );
          }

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
            planHistory.map((doc) => doc.data() as PlanEntry),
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
              Object.entries(targetFields)
                .filter(
                  ([field, value]) =>
                    field !== 'isArchived' && !isSameValue(value, tracked[field]),
                )
                .map(([field, value]) => [field, field === 'links' ? toStoredList(value) : value]),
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

          // A parent is everyone on its live stops, so a restored stop brings its parent's people back in step.
          const afterById = new Map(
            events.docs.map((doc) => [doc.id, { ...doc.data(), ...changes.find((change) => change.ref.id === doc.id)?.update }]),
          );
          const afterEvents = Array.from(afterById, ([id, data]) => ({ id, data }));
          const memberIds = Object.keys((trip.members as Record<string, unknown> | undefined) ?? {});
          const touchedParentIds = new Set(
            changes.flatMap((change) =>
              change.kind === 'EVENT' && typeof change.doc.outingId === 'string' ? [change.doc.outingId] : [],
            ),
          );
          const parentFixes = new Map(
            Array.from(touchedParentIds).flatMap((parentId) => {
              const parent = afterById.get(parentId);
              if (!parent || parent.eventType !== 'OUTING' || parent.isArchived === true) return [];
              const fields = getOutingPeople(
                afterEvents
                  .filter(({ data }) => data.outingId === parentId && data.isArchived !== true)
                  .map(({ data }) => data),
                memberIds,
              );
              const current: string[] = Array.isArray(parent.assignedMemberIds) ? parent.assignedMemberIds : [];
              const isSame =
                parent.attendeeTargetType === fields.attendeeTargetType &&
                current.length === fields.assignedMemberIds.length &&
                fields.assignedMemberIds.every((id) => current.includes(id));
              return isSame ? [] : [[parentId, fields] as const];
            }),
          );
          const changedIds = new Set(changes.map((change) => change.ref.id));
          const parentOnlyFixes = Array.from(parentFixes).filter(([parentId]) => !changedIds.has(parentId));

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

          const writes = changes.length === 0 ? 0 : changes.length * 2 + 2 + parentOnlyFixes.length;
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
                batchAt: null,
                remindersSynced: true,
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
                batchAt: null,
                remindersSynced: true,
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
            name:
              input.name === null
                ? 'Before restoring'
                : `Before restoring “${input.name}”`,
            at: now - 1,
            createdBy: authUid,
            createdAt: now,
          });
          const isLive =
            now >= (trip.startDate as number) &&
            now < (trip.endDate as number) + DAY_MS;
          const toSnapshot = (
            kind: ItemKind,
            doc: DocumentData,
            update: Record<string, unknown>,
          ) => {
            const fields = SNAPSHOT_FIELDS.filter((field) => field in update);
            if (!isLive || kind !== 'EVENT' || fields.length === 0) return {};
            return {
              changeHistory: FieldValue.arrayUnion({
                changes: fields.map((field) => ({
                  field,
                  previousValue: doc[field] ?? null,
                  changedBy: authUid,
                  changedAt: now,
                })),
                latestChangedBy: authUid,
                latestChangedAt: now,
              }),
            };
          };
          transaction.update(tripRef, { lastEditedAt: now });
          changes.forEach(({ kind, ref, doc, update }) => {
            transaction.update(ref, {
              ...update,
              ...(parentFixes.get(ref.id) ?? {}),
              ...toSnapshot(kind, doc, update),
              lastEditedAt: now,
            });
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

          parentOnlyFixes.forEach(([parentId, fields]) =>
            transaction.update(tripRef.collection('events').doc(parentId), { ...fields, lastEditedAt: now }),
          );

          return {
            result: {
              dryRun: false,
              counts,
              writes,
              versionId: versionRef.id,
              versionAt: now - 1,
              batchId,
              batchAt: now,
              remindersSynced: true,
            },
            trip,
            reminderEventRefs: [
              ...changes
                .filter(
                  (change) =>
                    change.kind === 'EVENT' &&
                    REMINDER_FIELDS.some((field) => field in change.update),
                )
                .map((change) => change.ref),
              // A parent with no time of its own follows its stops' times.
              ...changes
                .filter(
                  (change) =>
                    change.kind === 'EVENT' &&
                    typeof change.doc.outingId === 'string' &&
                    REMINDER_FIELDS.some((field) => field in change.update),
                )
                .map((change) => tripRef.collection('events').doc(change.doc.outingId as string)),
            ],
          };
        });

      const syncReminders = async () => {
        if (reminderEventRefs.length === 0) return true;
        try {
          const touched = await firestore.getAll(
            ...Array.from(new Map(reminderEventRefs.map((ref) => [ref.path, ref])).values()),
          );
          await syncEventReminders(
            firestore,
            tripRef,
            trip,
            touched.filter(
              (doc) => doc.exists,
            ) as FirebaseFirestore.QueryDocumentSnapshot[],
          );
          return true;
        } catch (error) {
          console.error('restoreWaypointTripVersion reminders failed', error);
          return false;
        }
      };
      const remindersSynced = await syncReminders();

      return { ...result, remindersSynced };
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
