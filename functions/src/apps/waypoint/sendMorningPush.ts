import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isGateOpenForUid } from '../../gates/assertGateOpen.js';
import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';
import type { CloseOutLinkTargets, CloseOutTrip } from './expenseCloseOut.js';
import {
  GETTING_READY_DAYS,
  PHOTO_ASK_LINE,
  getCloseOutLines,
  getCloseOutWindowStart,
  getDecideLine,
  getMorningDay,
  getMorningPush,
  getMorningRecipients,
  getPhotoAskUids,
  type DayForecastReading,
  type ExpectedExpenseRead,
  type GettingReadyDetails,
  type OpenChecklistItem,
} from './morningPushes.js';
import {
  DUE_BEFORE_EVENT_MORNING_DAYS,
  getDueLinesByPerson,
  getLiveDueEvent,
  getMorningDueLine,
  readDueItem,
  type DueLine,
} from './dueBeforeEventPushes.js';
import { readLinkedDueEvents } from './sendEveningDuePush.js';
import { HEADS_UP_EVENT_FIELDS, getMorningWeatherLines, readHeadsUpEvent, toHeadsUpHours } from './morningHeadsUp.js';
import { getAdminUids, getMemberUids, getToDoLink, getTripLink } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const DAY_MS = 86_400_000;
const STATE_PATH = 'apps/waypoint/pushState';
const ITEM_LIMIT = 300;
const EXPENSE_LIMIT = 500;
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

/** Takes the trip's morning inside a transaction, so overlapping runs send one: the stamp is written before the pushes, which makes a failed send a skipped morning rather than a doubled one. */
const claimMorning = (firestore: Firestore, tripId: string, date: string) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(`${STATE_PATH}/${tripId}`);
    const snapshot = await transaction.get(ref);
    if (snapshot.get('lastMorningDay') === date) {
      return false;
    }
    transaction.set(ref, { lastMorningDay: date }, { merge: true });
    return true;
  });

/** The trip's first day's forecast from Open-Meteo's keyless endpoint, or null when the trip has no city or the request fails: the note then just says to check the weather. */
async function fetchFirstDayForecast(trip: DocumentData): Promise<DayForecastReading | null> {
  const { latitude, longitude } = (trip.city ?? {}) as { latitude?: unknown; longitude?: unknown };
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null;
  }
  try {
    const date = new Date(trip.startDate).toISOString().slice(0, 10);
    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      temperature_unit: 'fahrenheit',
      timezone: trip.timezone,
      start_date: date,
      end_date: date,
    });
    const response = await fetch(`${FORECAST_URL}?${params.toString()}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      return null;
    }
    const daily = ((await response.json()) as { daily?: Record<string, (number | null)[]> }).daily;
    return {
      weatherCode: daily?.weather_code?.[0] ?? null,
      tempMax: daily?.temperature_2m_max?.[0] ?? null,
      tempMin: daily?.temperature_2m_min?.[0] ?? null,
      precipChance: daily?.precipitation_probability_max?.[0] ?? null,
    };
  } catch {
    return null;
  }
}

async function fetchTodayHours(tripId: string, trip: DocumentData, date: string) {
  const { latitude, longitude } = (trip.city ?? {}) as { latitude?: unknown; longitude?: unknown };
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return [];
  }
  try {
    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      hourly: 'temperature_2m,precipitation_probability,weather_code',
      temperature_unit: 'fahrenheit',
      timezone: trip.timezone,
      start_date: date,
      end_date: date,
    });
    const response = await fetch(`${FORECAST_URL}?${params.toString()}`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      logger.warn('Morning forecast failed', { tripId, status: response.status });
      return [];
    }
    const hourly = ((await response.json()) as { hourly?: Parameters<typeof toHeadsUpHours>[0] }).hourly;
    return toHeadsUpHours(hourly, trip.timezone);
  } catch (error) {
    logger.warn('Morning forecast failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

async function readWeatherLines(firestore: Firestore, tripId: string, trip: DocumentData, day: { date: string; dayIndex: number }, memberUids: string[], now: number) {
  const dayCount = Math.round((trip.endDate - trip.startDate) / DAY_MS) + 1;
  if (day.dayIndex < 0 || day.dayIndex >= dayCount) {
    return new Map<string, string>();
  }
  const snapshot = await firestore
    .collection(`apps/waypoint/trips/${tripId}/events`)
    .where('dayIndex', '==', day.dayIndex)
    .select(...HEADS_UP_EVENT_FIELDS)
    .limit(60)
    .get();
  const events = snapshot.docs.map((event) => readHeadsUpEvent(event.id, event.data())).filter((event) => !event.isArchived && !event.isPlaceholder);
  if (events.length === 0) {
    return new Map<string, string>();
  }
  const hours = await fetchTodayHours(tripId, trip, day.date);
  return getMorningWeatherLines({
    events,
    hours,
    trip: { startDate: trip.startDate, timezone: trip.timezone },
    memberUids,
    dayIndex: day.dayIndex,
    dayCount,
    now,
  });
}

/** The title of the trip's earliest timed plan on its first day, for a relative-time trip; null when there is none. */
async function findFirstPlanTitle(firestore: Firestore, tripId: string): Promise<string | null> {
  const events = await firestore
    .collection(`apps/waypoint/trips/${tripId}/events`)
    .where('dayIndex', '==', 0)
    .limit(30)
    .get();
  const timed = events.docs
    .filter((event) => event.get('isArchived') !== true && event.get('isPlaceholder') !== true && typeof event.get('startTime') === 'string' && event.get('attendeeTargetType') !== 'SPECIFIC_MEMBERS')
    .sort((first, second) => String(first.get('startTime')).localeCompare(String(second.get('startTime'))));
  const title = timed[0]?.get('title');
  return typeof title === 'string' && title.trim() ? title : null;
}

/** The Admins' "still to decide" line for today: the titles of today's pencilled-in events, or null when there are none or today is not a trip day. */
async function readDecideLine(firestore: Firestore, tripId: string, trip: DocumentData, dayIndex: number): Promise<string | null> {
  const dayCount = Math.round((trip.endDate - trip.startDate) / DAY_MS) + 1;
  if (dayIndex < 0 || dayIndex >= dayCount) {
    return null;
  }
  const snapshot = await firestore
    .collection(`apps/waypoint/trips/${tripId}/events`)
    .where('dayIndex', '==', dayIndex)
    .select('title', 'isArchived', 'isPlaceholder')
    .limit(60)
    .get();
  return getDecideLine(
    snapshot.docs
      .filter((event) => event.get('isPlaceholder') === true && event.get('isArchived') !== true)
      .map((event) => String(event.get('title') ?? '')),
  );
}

async function readGettingReady(firestore: Firestore, tripId: string, trip: DocumentData): Promise<GettingReadyDetails> {
  const [forecast, firstPlanTitle] = await Promise.all([
    fetchFirstDayForecast(trip),
    findFirstPlanTitle(firestore, tripId).catch(() => null),
  ]);
  return { forecast, firstPlanTitle };
}

const readNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const readLink = (value: unknown): ExpectedExpenseRead['linkedTo'] => {
  const { kind, id } = (value ?? {}) as { kind?: unknown; id?: unknown };
  return (kind === 'EVENT' || kind === 'STAY' || kind === 'RENTAL') && typeof id === 'string' ? { kind, id } : null;
};

async function readLinkTargets(firestore: Firestore, tripId: string, expenses: ExpectedExpenseRead[]): Promise<CloseOutLinkTargets> {
  const ids = (kind: 'EVENT' | 'STAY' | 'RENTAL') =>
    Array.from(new Set(expenses.flatMap((expense) => (expense.dayIndex === null && expense.linkedTo?.kind === kind ? [expense.linkedTo.id] : []))));
  const read = async (collection: string, kind: 'EVENT' | 'STAY' | 'RENTAL', fields: string[]) => {
    const refs = ids(kind).map((id) => firestore.doc(`apps/waypoint/trips/${tripId}/${collection}/${id}`));
    return refs.length === 0 ? [] : (await firestore.getAll(...refs, { fieldMask: fields })).filter((doc) => doc.exists);
  };
  const [events, stays, rentals] = await Promise.all([
    read('events', 'EVENT', ['dayIndex']),
    read('stays', 'STAY', ['checkOutDayIndex', 'checkOutAt']),
    read('rentals', 'RENTAL', ['returnDayIndex']),
  ]);
  return {
    events: events.map((doc) => ({ id: doc.id, dayIndex: readNumber(doc.get('dayIndex')) })),
    stays: stays.map((doc) => ({ id: doc.id, checkOutDayIndex: readNumber(doc.get('checkOutDayIndex')), checkOutAt: readNumber(doc.get('checkOutAt')) })),
    rentals: rentals.flatMap((doc) => {
      const returnDayIndex = readNumber(doc.get('returnDayIndex'));
      return returnDayIndex === null ? [] : [{ id: doc.id, returnDayIndex }];
    }),
  };
}

/** Each person's close-out line for the morning, read without writing. A failed read leaves the to-do note unchanged. */
async function readCloseOutLines(
  firestore: Firestore,
  tripId: string,
  trip: DocumentData,
  date: string,
  now: number,
  memberUids: string[],
): Promise<Map<string, string>> {
  const closeTrip: CloseOutTrip = {
    startDate: readNumber(trip.startDate),
    endDate: readNumber(trip.endDate),
    timezone: typeof trip.timezone === 'string' ? trip.timezone : null,
  };
  if (closeTrip.startDate === null || closeTrip.endDate === null || closeTrip.timezone === null) {
    return new Map();
  }
  try {
    const claimed = (await firestore.doc(`${STATE_PATH}/${tripId}`).get()).get('lastMorningDay') === date;
    if (claimed) {
      return new Map();
    }
    const snapshot = await firestore
      .collection(`apps/waypoint/trips/${tripId}/expenses`)
      .where('status', '==', 'EXPECTED')
      .select('status', 'dayIndex', 'reopenedAt', 'createdBy', 'linkedTo')
      .limit(EXPENSE_LIMIT)
      .get();
    const expenses = snapshot.docs.map(
      (expense): ExpectedExpenseRead => ({
        status: 'EXPECTED',
        dayIndex: readNumber(expense.get('dayIndex')),
        reopenedAt: readNumber(expense.get('reopenedAt')),
        createdBy: typeof expense.get('createdBy') === 'string' ? expense.get('createdBy') : null,
        linkedTo: readLink(expense.get('linkedTo')),
      }),
    );
    return getCloseOutLines(
      expenses,
      await readLinkTargets(firestore, tripId, expenses),
      closeTrip,
      now,
      getCloseOutWindowStart(date, closeTrip.timezone),
      getAdminUids(trip),
      memberUids,
    );
  } catch (error) {
    logger.error('Morning close-out line failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return new Map();
  }
}

/** Who to ask for photos this morning: the members the ask covers who can see the feature. A gate that can't be read leaves a person out. */
async function readPhotoAskUids(tripId: string, trip: DocumentData, dayIndex: number, memberUids: string[]): Promise<string[]> {
  const dayCount = Math.round((trip.endDate - trip.startDate) / DAY_MS) + 1;
  const lastDay = new Date(trip.endDate).toISOString().slice(0, 10);
  const asked = getPhotoAskUids({
    memberUids,
    photosAddedBy: typeof trip.photosAddedBy === 'object' && trip.photosAddedBy !== null ? trip.photosAddedBy : {},
    lastDayStart: zonedDateTimeToEpoch(lastDay, '00:00', trip.timezone),
    dayIndex,
    dayCount,
    hasAlbum: typeof trip.sharedAlbumUrl === 'string' && trip.sharedAlbumUrl !== '',
  });
  const isOpen = await Promise.all(
    asked.map((uid) =>
      isGateOpenForUid(uid, 'waypoint', 'easier-planning', 'testing').catch((error: unknown) => {
        logger.warn('Morning photo ask: gate unread, left out', { tripId, uid, error: String(error) });
        return false;
      }),
    ),
  );
  return asked.filter((_, index) => isOpen[index]);
}

/** After the morning after, a trip's morning note is only the photo ask, so nothing else is read or sent. */
async function sendLatePhotoAsk(
  firestore: Firestore,
  messaging: Messaging,
  tripId: string,
  trip: DocumentData,
  day: { date: string; dayIndex: number },
  memberUids: string[],
  now: number,
): Promise<number> {
  const uids = await readPhotoAskUids(tripId, trip, day.dayIndex, memberUids).catch((error: unknown): string[] => {
    logger.error('Morning photo ask failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return [];
  });
  if (uids.length === 0 || !(await claimMorning(firestore, tripId, day.date))) {
    return 0;
  }
  const results = await Promise.all(
    uids.map((uid) =>
      sendBudgetedPush(firestore, messaging, {
        appId: 'waypoint',
        uids: [uid],
        content: {
          ...getMorningPush({ dueTitles: [], openCount: 0 }, trip.title, null, null, null, null, PHOTO_ASK_LINE),
          url: toAppUrl(getTripLink(tripId)) ?? APP_ORIGIN,
        },
        zone: trip.timezone,
        now,
      }),
    ),
  );
  return results.reduce((total, result) => total + result.devices, 0);
}

async function sendTripMorning(
  firestore: Firestore,
  messaging: Messaging,
  tripId: string,
  trip: DocumentData,
  now: number,
): Promise<number> {
  const day = getMorningDay(trip, now);
  const memberUids = getMemberUids(trip);
  if (trip.isArchived === true || day === null || memberUids.length === 0) {
    return 0;
  }
  if (day.dayIndex > Math.round((trip.endDate - trip.startDate) / DAY_MS) + 1) {
    return sendLatePhotoAsk(firestore, messaging, tripId, trip, day, memberUids, now);
  }

  const isGettingReady = day.dayIndex === -GETTING_READY_DAYS;
  const snapshot = await firestore
    .collection(`apps/waypoint/trips/${tripId}/checklist`)
    .where('isCompleted', '==', false)
    .limit(ITEM_LIMIT)
    .get();
  const dueItems = snapshot.docs.map((item) => readDueItem(item.id, item.data()));
  const dueEvents = await readLinkedDueEvents(firestore, tripId, dueItems).catch((error: unknown) => {
    logger.error('Morning due-before-event read failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return null;
  });
  const items = snapshot.docs.map(
    (item, index): OpenChecklistItem => ({
      title: String(item.get('title') ?? 'A to-do'),
      assignedToUids: dueItems[index].assignedToUids,
      completeByDayIndex: typeof item.get('completeByDayIndex') === 'number' ? item.get('completeByDayIndex') : null,
      isDueBeforeEvent: dueEvents !== null && getLiveDueEvent(dueItems[index], dueEvents) !== null,
    }),
  );
  const dueLines =
    dueEvents === null
      ? new Map<string, DueLine[]>()
      : getDueLinesByPerson(
          dueItems,
          dueEvents,
          { startDate: trip.startDate, timezone: trip.timezone },
          memberUids,
          now,
          day.dayIndex,
          day.dayIndex + DUE_BEFORE_EVENT_MORNING_DAYS,
        );
  const closeOutLines = await readCloseOutLines(firestore, tripId, trip, day.date, now, memberUids);
  const weatherLines = await readWeatherLines(firestore, tripId, trip, day, memberUids, now).catch((error: unknown) => {
    logger.error('Morning weather line failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return new Map<string, string>();
  });
  const adminUids = getAdminUids(trip);
  const decideLine =
    adminUids.length === 0
      ? null
      : await readDecideLine(firestore, tripId, trip, day.dayIndex).catch((error: unknown) => {
          logger.error('Morning still-to-decide line failed', { tripId, error: error instanceof Error ? error.message : String(error) });
          return null;
        });
  const photoAskUids = await readPhotoAskUids(tripId, trip, day.dayIndex, memberUids).catch((error: unknown): string[] => {
    logger.error('Morning photo ask failed', { tripId, error: error instanceof Error ? error.message : String(error) });
    return [];
  });
  const todoRecipients = getMorningRecipients(items, memberUids, day.dayIndex, isGettingReady);
  const recipients = [
    ...todoRecipients,
    ...memberUids
      .filter(
        (uid) =>
          (closeOutLines.has(uid) || photoAskUids.includes(uid) || dueLines.has(uid) || weatherLines.has(uid) || (decideLine !== null && adminUids.includes(uid))) && !todoRecipients.some((person) => person.uid === uid),
      )
      .map((uid) => ({ uid, dueTitles: [], openCount: 0 })),
  ];
  if (recipients.length === 0 || !(await claimMorning(firestore, tripId, day.date))) {
    return 0;
  }

  const ready = isGettingReady ? await readGettingReady(firestore, tripId, trip) : null;
  const url = toAppUrl(getTripLink(tripId, 'checklist')) ?? APP_ORIGIN;
  const expensesUrl = toAppUrl(getTripLink(tripId, 'expenses')) ?? APP_ORIGIN;
  const getUrl = (person: (typeof recipients)[number]) => {
    const personDue = dueLines.get(person.uid) ?? [];
    if (ready || person.dueTitles.length > 0) {
      return url;
    }
    if (personDue.length === 1) {
      return toAppUrl(getToDoLink(tripId, personDue[0].itemId)) ?? url;
    }
    if (personDue.length > 0) {
      return url;
    }
    return closeOutLines.has(person.uid) ? expensesUrl : (toAppUrl(getTripLink(tripId)) ?? APP_ORIGIN);
  };
  const results = await Promise.all(
    recipients.map((person) =>
      sendBudgetedPush(firestore, messaging, {
        appId: 'waypoint',
        uids: [person.uid],
        content: {
          ...getMorningPush(
            person,
            trip.title,
            ready,
            closeOutLines.get(person.uid) ?? null,
            getMorningDueLine(dueLines.get(person.uid) ?? [], { startDate: trip.startDate, timezone: trip.timezone }, day.dayIndex) ??
              weatherLines.get(person.uid) ??
              null,
            decideLine !== null && adminUids.includes(person.uid) ? decideLine : null,
            photoAskUids.includes(person.uid) ? PHOTO_ASK_LINE : null,
          ),
          url: getUrl(person),
        },
        zone: trip.timezone,
        now,
      }),
    ),
  );
  if (results.some((result) => result.quiet + result.capped > 0)) {
    logger.info('Morning push held back', {
      tripId,
      quiet: results.reduce((total, result) => total + result.quiet, 0),
      capped: results.reduce((total, result) => total + result.capped, 0),
    });
  }
  return results.reduce((total, result) => total + result.devices, 0);
}

/** One run over every trip still going: sends the morning note where it is the 8 AM hour. */
export async function runMorningPush(firestore: Firestore, messaging: Messaging, now: number) {
  const trips = await firestore
    .collection('apps/waypoint/trips')
    .where('endDate', '>=', now - 5 * DAY_MS)
    .get();
  const results = await Promise.allSettled(
    trips.docs.map((trip) => sendTripMorning(firestore, messaging, trip.id, trip.data(), now)),
  );
  results.forEach((result) => {
    if (result.status === 'rejected') {
      logger.error('Morning push failed for one trip', {
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  });
  return {
    checked: trips.size,
    devices: results.reduce((total, result) => total + (result.status === 'fulfilled' ? result.value : 0), 0),
  };
}

/**
 * At 8 AM trip time, one push per member: their due to-dos, the to-dos due before an event in the
 * next three days, the getting-ready note two days out, and a line for expected expenses that
 * closed since yesterday, and, the morning after the trip and three days later, the ask to add
 * photos to the shared album. Nothing to say sends and writes nothing. The query reaches five days
 * back so the three-days-later morning still finds the trip.
 */
export const sendMorningPush = onSchedule({ schedule: 'every 30 minutes', timeoutSeconds: 300 }, async () => {
  logger.info('Morning push', await runMorningPush(getFirestore(), getMessaging(), Date.now()));
});

export default sendMorningPush;
