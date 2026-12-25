import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { createSealedReader } from '@lib/security';
import { openJson } from '@apps/runway/security';
import { openDay } from '@apps/runway/engine/openDocs';
import { openRecord } from '@apps/runway/store/listeners/openLedger';
import type {
  DayRecordDoc,
  IncomeDayDoc,
  OpenDay,
  OpenRecord,
  RunwayEncryption,
} from '@apps/runway/types';
import { noteLocalWrite } from '@apps/runway/store/listeners/localWriteMark';

const toError = (error: unknown) =>
  error instanceof Error ? error : new Error('The plan did not open.');

export { openDay };

/** The days from `from` on (before `to` when it is given) that the person has changed. Each snapshot is opened before it is delivered; a slow open never overwrites a newer snapshot or lands after the listener stopped. */
export function startDaysListener(
  uid: string,
  encryption: RunwayEncryption,
  from: number,
  onChange: (days: OpenDay[]) => void,
  onError: (error: Error) => void,
  to: number | null = null,
): Unsubscribe {
  const sequence = { latest: 0 };
  const read = createSealedReader(encryption, openJson);

  const stop = onSnapshot(
    query(
      collection(db, 'apps', 'runway', 'plans', uid, 'days'),
      where('expectedOn', '>=', from),
      ...(to === null ? [] : [where('expectedOn', '<', to)]),
    ),
    async (snapshot) => {
      noteLocalWrite(uid, snapshot);
      sequence.latest += 1;
      const mine = sequence.latest;
      try {
        const opened = await Promise.all(
          snapshot.docs.map((entry) =>
            openDay({ ...(entry.data() as IncomeDayDoc), id: entry.id }, read),
          ),
        );
        if (mine === sequence.latest) onChange(opened);
      } catch (error) {
        if (mine === sequence.latest) onError(toError(error));
      }
    },
    (error) => onError(toError(error)),
  );

  return () => {
    sequence.latest += 1;
    stop();
  };
}

const LAST_PAY_PAGE = 12;
const LAST_PAY_PAGES = 10;

/** The newest confirmed day expected before `before`, with its records, read once. No day and `isCapped` false: there never was one; `isCapped`: none in the newest pages. Throws when this device can't tell. */
export async function readLastConfirmedDay(
  uid: string,
  encryption: RunwayEncryption,
  before: number,
): Promise<{
  day: OpenDay | null;
  records: OpenRecord[];
  isCapped: boolean;
}> {
  const days = collection(db, 'apps', 'runway', 'plans', uid, 'days');
  const findConfirmed = async (
    pagesLeft: number,
    after: QueryDocumentSnapshot | null,
  ): Promise<{ found: QueryDocumentSnapshot | null; isCapped: boolean }> => {
    const page = await getDocs(
      query(
        days,
        where('expectedOn', '<', before),
        orderBy('expectedOn', 'desc'),
        ...(after === null ? [] : [startAfter(after)]),
        limit(LAST_PAY_PAGE),
      ),
    );
    const found = page.docs.find(
      (entry) => (entry.data() as IncomeDayDoc).status === 'confirmed',
    );
    if (found) return { found, isCapped: false };
    // An answer from the device's own copy says nothing about the server's.
    if (page.metadata.fromCache) {
      throw new Error('The last pay is not on this device.');
    }
    if (page.size < LAST_PAY_PAGE) return { found: null, isCapped: false };
    if (pagesLeft === 1) return { found: null, isCapped: true };
    return findConfirmed(pagesLeft - 1, page.docs[page.docs.length - 1]);
  };
  const { found, isCapped } = await findConfirmed(LAST_PAY_PAGES, null);
  if (!found) return { day: null, records: [], isCapped };
  const records = await getDocs(collection(days, found.id, 'records'));
  if (records.empty) throw new Error('The last pay’s split is not here.');
  const day = await openDay(
    { ...(found.data() as IncomeDayDoc), id: found.id },
    createSealedReader(encryption, openJson),
  );
  const opened = await Promise.all(
    records.docs.map((entry) =>
      openRecord(
        { ...(entry.data() as DayRecordDoc), id: entry.id },
        encryption,
      ),
    ),
  );
  return { day, records: opened, isCapped: false };
}

/**
 * The records of the given confirmed days, one listener per day because the records live under the
 * day. Records are never edited, so a snapshot is the whole story of its day; each day's records are
 * delivered once they are all opened, and the callback gets every day read so far.
 */
export function startRecordsListener(
  uid: string,
  encryption: RunwayEncryption,
  dayIds: readonly string[],
  onChange: (records: OpenRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const state = { byDay: new Map<string, OpenRecord[]>(), isStopped: false };
  const sequences = new Map<string, number>();

  const stops = dayIds.map((dayId) =>
    onSnapshot(
      collection(db, 'apps', 'runway', 'plans', uid, 'days', dayId, 'records'),
      async (snapshot) => {
        noteLocalWrite(uid, snapshot);
        const mine = (sequences.get(dayId) ?? 0) + 1;
        sequences.set(dayId, mine);
        try {
          const opened = await Promise.all(
            snapshot.docs.map((entry) =>
              openRecord(
                { ...(entry.data() as DayRecordDoc), id: entry.id },
                encryption,
              ),
            ),
          );
          if (state.isStopped || sequences.get(dayId) !== mine) return;
          state.byDay.set(dayId, opened);
          if (state.byDay.size < dayIds.length) return;
          onChange([...state.byDay.values()].flat());
        } catch (error) {
          if (!state.isStopped && sequences.get(dayId) === mine) {
            onError(toError(error));
          }
        }
      },
      (error) => onError(toError(error)),
    ),
  );
  if (dayIds.length === 0) onChange([]);

  return () => {
    state.isStopped = true;
    stops.forEach((stop) => stop());
  };
}
