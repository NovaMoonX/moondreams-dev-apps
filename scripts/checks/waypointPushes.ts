import assert from 'node:assert/strict';

import { eventReminderTargets } from '../../functions/src/apps/waypoint/reminders/sendHook.ts';
import {
  WRAP_UP_HOUR,
  getAdminUids,
  getAnnouncementPush,
  getIdeaPush,
  getLocalClock,
  getPlanningStartedPush,
  getSafeName,
  getWrapUpDay,
  getWrapUpPush,
} from '../../functions/src/apps/waypoint/tripPushes.ts';
import {
  formatRemindAmount,
  getMissingLegs,
  getRemindPush,
  toShortName,
  getWaitingTodos,
} from '../../functions/src/apps/waypoint/remindPush.ts';
import {
  getCloseOutLines,
  getCloseOutWindowStart,
  getDecideLine,
  getMorningDay,
  getMorningPush,
  getPhotoAskUids,
  PHOTO_ASK_LINE,
  getMorningRecipients,
  getWeatherNudge,
} from '../../functions/src/apps/waypoint/morningPushes.ts';
import {
  formatPushClock,
  getDueLinesByPerson,
  getDueRecipients,
  getEventStartsAt,
  getEveningDuePush,
  getLiveDueEvent,
  getMorningDueLine,
  getTripDayAtHour,
  readDueEvent,
  readDueItem,
} from '../../functions/src/apps/waypoint/dueBeforeEventPushes.ts';
import { getToDoLink } from '../../functions/src/apps/waypoint/tripPushes.ts';
import { getMorningWeatherLines, readHeadsUpEvent, toHeadsUpHours } from '../../functions/src/apps/waypoint/morningHeadsUp.ts';
import {
  DAILY_UNREQUESTED_CAP,
  decidePush,
  isQuietHour,
  readPushCount,
} from '../../functions/src/notifications/pushBudget.ts';

const DAY = 86_400_000;
const START = Date.UTC(2026, 9, 17);
const trip = { startDate: START, endDate: START + 2 * DAY, timezone: 'America/Los_Angeles', title: 'Pacific Northwest' };

// Local clock follows the trip's zone, not UTC.
assert.deepEqual(getLocalClock(Date.UTC(2026, 9, 18, 4, 30), 'America/Los_Angeles'), { date: '2026-10-17', hour: 21 });
assert.deepEqual(getLocalClock(Date.UTC(2026, 9, 18, 4, 30), null), { date: '2026-10-18', hour: 4 });
assert.equal(getLocalClock(Date.UTC(2026, 9, 18, 4, 30), 'Not/AZone').hour, 4, 'an unknown zone reads as UTC');

// Wrap-up: 9 PM local on a trip day, both runs in the hour, nothing outside it.
assert.equal(WRAP_UP_HOUR, 21);
const at = (hour: number, minute: number, day = 17) => Date.UTC(2026, 9, day, hour + 7, minute);
assert.deepEqual(getWrapUpDay(trip, at(21, 0)), { date: '2026-10-17', dayIndex: 0 });
assert.deepEqual(getWrapUpDay(trip, at(21, 30)), { date: '2026-10-17', dayIndex: 0 });
assert.equal(getWrapUpDay(trip, at(20, 59)), null, 'before 9 PM');
assert.equal(getWrapUpDay(trip, at(22, 0)), null, 'after the hour a late run drops it');
assert.deepEqual(getWrapUpDay(trip, at(21, 0, 19)), { date: '2026-10-19', dayIndex: 2 }, 'the last day counts');
assert.equal(getWrapUpDay(trip, at(21, 0, 20)), null, 'the day after the trip');
assert.equal(getWrapUpDay(trip, at(21, 0, 16)), null, 'the day before the trip');
assert.equal(getWrapUpDay({ ...trip, startDate: 'x' }, at(21, 0)), null, 'a malformed trip is skipped');

// Admins only.
assert.deepEqual(
  getAdminUids({ members: { a: { role: 'ADMIN' }, b: { role: 'EDITOR' }, c: { role: 'ADMIN' } } }),
  ['a', 'c'],
);

// Copy never carries an email, and names at most two expenses.
assert.equal(getSafeName('Taylor'), 'Taylor');
assert.equal(getSafeName('Alex Rivera'), 'Alex R.', 'first name and last initial');
assert.equal(getSafeName('  mary ann  smith '), 'mary S.', 'the last word gives the initial');
assert.equal(getSafeName('Alex r@x.com Rivera'), 'Someone', 'an email anywhere in the name');
assert.equal(getSafeName('taylor@example.com'), 'Someone', 'a name that is an email is treated as unnamed');
assert.equal(getSafeName(null), 'Someone');
assert.equal(getIdeaPush({ title: 'Ferry to Bainbridge' }, 'Taylor', 'Pacific Northwest').body, 'Taylor suggested Ferry to Bainbridge');
assert.equal(getIdeaPush({ ideaType: 'STAY', title: 'Arcadia house' }, 'Jamie', 'Phoenix weekend').body, 'Jamie suggested a stay idea: Arcadia house');
assert.equal(getAnnouncementPush({ severity: 'URGENT', title: 'Ferry cancelled', body: 'Meet at 8' }, 't').title, 'Urgent: Ferry cancelled');
assert.equal(getAnnouncementPush({ severity: 'INFO', title: 'Hello', body: 'x' }, 't').title, 'Hello');
assert.match(getWrapUpPush(['Dinner'], 'Trip').body, /^Dinner is still marked Expected on Trip/);
assert.equal(getWrapUpPush(['Dinner'], 'Trip').title, 'Any expenses paid today?');
assert.match(getWrapUpPush(['A', 'B'], 'Trip').body, /^A and B are still/);
assert.match(getWrapUpPush(['A', 'B', 'C', 'D'], 'Trip').body, /^A, B and 2 more are still/);
assert.ok(getAnnouncementPush({ severity: 'INFO', title: 'T', body: 'x'.repeat(500) }, 't').body.length <= 140, 'long bodies are clipped');

// Start planning's push counts ideas, not events, and names the weekday from the trip's first day (a Saturday here, so day 5 is a Thursday).
const planningTrip = { title: 'Phoenix Weekend', startDate: Date.UTC(2026, 1, 21) };
assert.equal(
  getPlanningStartedPush([{ title: 'Pizzeria Bianco', dayIndex: 5, optionTitles: [] }], 'Alex', planningTrip).body,
  'Alex started planning Phoenix Weekend: Pizzeria Bianco is on Thu',
);
assert.equal(
  getPlanningStartedPush(
    [
      { title: 'Pizzeria Bianco', dayIndex: 5, optionTitles: [] },
      { title: 'Camelback hike', dayIndex: 6, optionTitles: [] },
    ],
    'Alex',
    planningTrip,
  ).body,
  'Alex started planning Phoenix Weekend: Pizzeria Bianco on Thu and Camelback hike on Fri',
);
assert.equal(
  getPlanningStartedPush(
    [{ title: 'Dinner', dayIndex: 5, optionTitles: ['Pizzeria Bianco', 'Tacos Chiwas'] }],
    'Alex',
    planningTrip,
  ).body,
  'Alex started planning Phoenix Weekend: Dinner on Thu: Pizzeria Bianco or Tacos Chiwas',
);
assert.equal(
  getPlanningStartedPush(
    [
      { title: 'Dinner', dayIndex: 5, optionTitles: ['Pizzeria Bianco', 'Tacos Chiwas'] },
      { title: 'Camelback hike', dayIndex: 6, optionTitles: [] },
    ],
    'Alex',
    planningTrip,
  ).body,
  "Alex started planning Phoenix Weekend: 3 of the group's ideas are on the plan",
);
assert.equal(getPlanningStartedPush([{ title: 'Hike', dayIndex: 5, optionTitles: [] }], 'Alex', planningTrip).title, 'Phoenix Weekend');
assert.equal(
  getPlanningStartedPush([{ title: 'Hike', dayIndex: null, optionTitles: [] }], 'Alex', planningTrip).body,
  'Alex started planning Phoenix Weekend: Hike is on the plan',
  'an idea with no day names none',
);

// Quiet hours: nothing unrequested from 22:00 to 08:00 local; the 9 PM wrap-up is inside the window.
assert.deepEqual([21, 22, 23, 0, 7, 8, 12].map(isQuietHour), [false, true, true, true, true, false, false]);
assert.equal(decidePush(0, WRAP_UP_HOUR), 'send', 'the 9 PM wrap-up is an ordinary push');
assert.equal(decidePush(0, 23), 'quiet');
assert.equal(decidePush(0, 7), 'quiet');
assert.equal(decidePush(DAILY_UNREQUESTED_CAP - 1, 12), 'send');
assert.equal(decidePush(DAILY_UNREQUESTED_CAP, 12), 'capped', 'the fourth push of a day is dropped');
assert.equal(DAILY_UNREQUESTED_CAP, 3);
assert.equal(decidePush(DAILY_UNREQUESTED_CAP, 23), 'quiet');
assert.equal(readPushCount({ day: '2026-10-17', count: 2 }, '2026-10-17'), 2);
assert.equal(readPushCount({ day: '2026-10-16', count: 3 }, '2026-10-17'), 0, 'a new local day starts at zero');
assert.equal(readPushCount(undefined, '2026-10-17'), 0);

// Morning: 8 AM in the trip's zone only, with the day index relative to the trip (negative before it).
const eight = (day: number, minute = 0) => Date.UTC(2026, 9, day, 8 + 7, minute);
assert.deepEqual(getMorningDay(trip, eight(17)), { date: '2026-10-17', dayIndex: 0 });
assert.deepEqual(getMorningDay(trip, eight(17, 30)), { date: '2026-10-17', dayIndex: 0 });
assert.deepEqual(getMorningDay(trip, eight(15)), { date: '2026-10-15', dayIndex: -2 }, 'two days before');
assert.equal(getMorningDay(trip, Date.UTC(2026, 9, 17, 16, 0)), null, 'after the hour');
assert.equal(getMorningDay({ ...trip, timezone: null }, eight(17)), null, 'no zone, no 8 AM');
assert.equal(getMorningDay({ ...trip, timezone: 'Not/AZone' }, eight(17)), null);

const items = [
  { title: 'Passport copies', assignedToUids: ['a'], completeByDayIndex: 0 },
  { title: 'Book airport taxi', assignedToUids: [], completeByDayIndex: 0 },
  { title: 'Buy adapters', assignedToUids: ['a', 'b'], completeByDayIndex: 0 },
  { title: 'Print tickets', assignedToUids: ['b'], completeByDayIndex: 0 },
  { title: 'Pack', assignedToUids: ['a'], completeByDayIndex: null },
];
const due = getMorningRecipients(items, ['a', 'b', 'c'], 0, false);
assert.deepEqual(due.map((person) => [person.uid, person.dueTitles.length]), [['a', 3], ['b', 3], ['c', 1]], 'anyone-items reach every member');
assert.deepEqual(getMorningRecipients(items, ['a', 'c'], 1, false), [], 'nothing due sends nothing');
assert.equal(getMorningRecipients(items, ['a', 'c'], -2, true).length, 2, 'the getting-ready morning reaches everyone');
assert.equal(getMorningRecipients(items, ['a'], -2, true)[0].openCount, 4);
assert.equal(getMorningRecipients([{ title: 'Late', assignedToUids: ['a'], completeByDayIndex: -3 }], ['a'], -3, false)[0].dueTitles[0], 'Late', 'a negative day index is a day before the trip');

const three = { dueTitles: ['Passport copies', 'Book airport taxi', 'Buy adapters'], openCount: 4 };
assert.deepEqual(getMorningPush(three, 'Lisbon', null), {
  title: '3 things to do today for Lisbon',
  body: 'Passport copies, Book airport taxi, +1 more',
});
assert.equal(getMorningPush({ dueTitles: ['Pack'], openCount: 1 }, 'Lisbon', null).title, '1 thing to do today for Lisbon');
const forecast = { weatherCode: 61, tempMax: 68.4, tempMin: 54.2, precipChance: 60 };
assert.equal(getWeatherNudge(forecast), 'Day one: rain, 68°/54°F. Pack for it.');
assert.equal(getWeatherNudge(null), 'Check the forecast and pack for it.');
const ready = getMorningPush({ dueTitles: [], openCount: 3 }, 'Lisbon', { forecast, firstPlanTitle: 'Flight to LIS' });
assert.equal(ready.title, 'Lisbon starts in 2 days');
assert.equal(ready.body, '3 to-dos are still open for you. Day one: rain, 68°/54°F. Pack for it. First up: Flight to LIS.');
assert.match(getMorningPush({ dueTitles: ['A'], openCount: 0 }, 'L', { forecast: null, firstPlanTitle: null }).body, /^1 thing to do today: A\. Your to-do list is all clear\. Check the forecast/);

// Close-out line: expected expenses that closed since yesterday's 8 AM, an Admin's for all, a creator's for theirs.
const closeTrip = { startDate: START, endDate: START + 2 * DAY, timezone: 'America/Los_Angeles' };
const nine = eight(20); // 8 AM on day 3, the morning after the last day
const windowStart = getCloseOutWindowStart('2026-10-20', 'America/Los_Angeles');
assert.equal(windowStart, eight(19), "yesterday's 08:00 in the trip's zone");
const expected = { status: 'EXPECTED', reopenedAt: null, linkedTo: null };
const none = { events: [], stays: [], rentals: [] };
const lines = (list: Parameters<typeof getCloseOutLines>[0], now = nine, targets: Parameters<typeof getCloseOutLines>[1] = none) =>
  getCloseOutLines(list, targets, closeTrip, now, getCloseOutWindowStart('2026-10-20', 'America/Los_Angeles'), ['admin'], ['admin', 'maker', 'other']);
const closedOne = [{ ...expected, dayIndex: 2, createdBy: 'maker' }];
assert.equal(lines(closedOne).get('admin'), 'Closed 1 expected expense from yesterday: enter what it cost');
assert.equal(lines(closedOne).get('maker'), '1 you added closed yesterday: what did it cost?');
assert.equal(lines(closedOne).has('other'), false, 'a member who added none hears nothing');
const closedMany = [
  { ...expected, dayIndex: 2, createdBy: 'maker' },
  { ...expected, dayIndex: null, createdBy: 'maker' },
  { ...expected, dayIndex: 2, createdBy: 'admin' },
];
assert.equal(lines(closedMany).get('admin'), 'Closed 3 expected expenses from yesterday: enter what they cost', 'an Admin hears every one, their own included');
assert.equal(lines(closedMany).get('maker'), '2 you added closed yesterday: what did they cost?');
assert.equal(lines([]).size, 0, 'nothing closed, no line');
assert.equal(lines([{ ...expected, dayIndex: 1, createdBy: 'maker' }]).size, 0, 'closed the day before, already told');
assert.equal(lines([{ ...expected, dayIndex: 2, createdBy: 'maker' }], eight(19)).size, 0, 'not closed yet');
const stay = { events: [], rentals: [], stays: [{ id: 's', checkOutDayIndex: 2 }] };
assert.equal(lines([{ ...expected, dayIndex: null, linkedTo: { kind: 'STAY', id: 's' }, createdBy: 'maker' }], nine, stay).size, 2, 'a linked day is its target’s');
assert.equal(lines([{ ...expected, dayIndex: null, linkedTo: { kind: 'EVENT', id: 'e' }, createdBy: 'maker' }], nine, { ...none, events: [{ id: 'e', dayIndex: 0 }] }).size, 0, 'a linked event closed earlier');
assert.equal(lines([{ ...expected, dayIndex: 0, reopenedAt: START + DAY, createdBy: 'maker' }]).size, 2, 'a put-back before the end closes again at the end');
assert.equal(lines([{ ...expected, dayIndex: 0, reopenedAt: START + 4 * DAY, createdBy: 'maker' }]).size, 0, 'a put-back after the end never closes');
assert.deepEqual(getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, '1 you added closed yesterday: what did it cost?'), {
  title: 'Expenses closed for Lisbon',
  body: '1 you added closed yesterday: what did it cost?',
});
assert.equal(
  getMorningPush({ dueTitles: ['Pack'], openCount: 1 }, 'Lisbon', null, 'Closed 2 expected expenses from yesterday: enter what they cost').body,
  'Pack. Closed 2 expected expenses from yesterday: enter what they cost.',
);

// Remind: the first thing waiting, then how many more; from Dues, what is owed in the trip's currency.
const remind = { senderName: 'Alex R.', tripTitle: 'Phoenix', owedCents: 0, currency: null };
assert.equal(
  getRemindPush({ ...remind, from: 'PEOPLE', things: [{ kind: 'HOME', title: '' }, { kind: 'TODO', title: 'Send ID' }] }).body,
  'Alex R. is waiting on your trip home and 1 more thing for Phoenix',
);
assert.equal(
  getRemindPush({ ...remind, from: 'TODO', things: [{ kind: 'TODO', title: 'Send ID' }, { kind: 'THERE', title: '' }, { kind: 'HOME', title: '' }] }).body,
  'Alex R. is waiting on “Send ID” and 2 more things for Phoenix',
);
assert.equal(toShortName('Alex Rivera'), 'Alex R.');
assert.equal(toShortName('Priya'), 'Priya');
assert.equal(toShortName('  Mary  Jo van dyke '), 'Mary D.');
assert.equal(getRemindPush({ ...remind, from: 'DUES', things: [], owedCents: 4200 }).body, 'Alex R. is waiting on $42 for Phoenix');
assert.equal(formatRemindAmount(4250, 'USD'), '$42.50');
assert.equal(formatRemindAmount(4200, 'not-a-currency'), '$42', 'an unknown currency reads as dollars');

// What is waiting: legs only before or during the trip and only for people who may add travel; to-dos picked for them, due within a week.
const relative = { ...trip, timeModel: 'RELATIVE', members: { a: { role: 'ADMIN' }, e: { role: 'EDITOR' }, v: { role: 'COMMENTER' } } };
const early = Date.UTC(2026, 9, 10, 12);
assert.deepEqual(getMissingLegs(relative, [], 'e', early), ['THERE', 'HOME']);
assert.deepEqual(getMissingLegs(relative, [], 'v', early), [], 'a commenter adds no travel');
assert.deepEqual(getMissingLegs({ ...relative, timeModel: 'ABSOLUTE' }, [], 'e', early), []);
const flight = (dayIndex: number, ids: string[]) => ({ eventType: 'TRAVEL', dayIndex, endDayIndex: dayIndex, attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ids });
assert.deepEqual(getMissingLegs(relative, [flight(0, ['e'])], 'e', early), ['HOME']);
assert.deepEqual(getMissingLegs(relative, [flight(0, ['e']), flight(2, ['e'])], 'e', early), []);
assert.deepEqual(getMissingLegs(relative, [flight(0, ['a'])], 'e', early), ['THERE', 'HOME'], 'another person’s flight is not theirs');
assert.deepEqual(getMissingLegs(relative, [], 'e', START + 5 * DAY), [], 'a finished trip asks nothing');
const todo = (id: string, due: number | null, who: string[], isCompleted = false) => ({ id, data: { title: id, completeByDayIndex: due, assignedToUids: who, isCompleted } });
assert.deepEqual(
  getWaitingTodos([todo('late', -9, ['e']), todo('soon', -5, ['e']), todo('far', 0, ['e']), todo('done', -5, ['e'], true), todo('anyone', -5, []), todo('theirs', -5, ['a']), todo('open', null, ['e'])], 'e', -10).map((one) => one.id),
  ['late', 'soon'],
);

// Due before an event: the 18:00 hour of the trip's zone, the event's people, and never once it has started.
assert.deepEqual(getTripDayAtHour(trip, Date.UTC(2026, 9, 19, 1, 15), 18), { date: '2026-10-18', dayIndex: 1 });
assert.equal(getTripDayAtHour(trip, Date.UTC(2026, 9, 19, 0, 15), 18), null, '17:15 is not the evening hour');
assert.equal(getTripDayAtHour({ ...trip, timezone: null }, Date.UTC(2026, 9, 19, 1, 15), 18), null, 'no zone, no evening');
const atv = readDueEvent('atv', { title: 'ATV tour', dayIndex: 2, startTime: '08:00', arriveByTime: '07:45', attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['b', 'c', 'gone'] });
const lunch = readDueEvent('lunch', { title: 'Lunch', dayIndex: 2, startTime: null, attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: [] });
const later = readDueEvent('later', { title: 'Kayak', dayIndex: 4, startTime: '10:00', attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: [] });
const shelved = readDueEvent('shelved', { title: 'Old', dayIndex: 2, isArchived: true, assignedMemberIds: [] });
const events = new Map([atv, lunch, later, shelved].map((event) => [event.id, event]));
const dueItem = (id: string, eventId: string | null, who: string[] = [], extra: Record<string, unknown> = {}) =>
  readDueItem(id, { title: id, assignedToUids: who, dueRule: 'BEFORE_EVENT', linkedTo: eventId ? { kind: 'EVENT', id: eventId } : null, eventRemovedAt: null, ...extra });
assert.equal(getLiveDueEvent(dueItem('w', 'atv'), events)?.id, 'atv');
assert.equal(getLiveDueEvent(dueItem('w', 'atv', [], { dueRule: 'DAY' }), events), null, 'a day to-do');
assert.equal(getLiveDueEvent(dueItem('w', 'atv', [], { eventRemovedAt: 5 }), events), null, 'its event was removed');
assert.equal(getLiveDueEvent(dueItem('w', 'shelved'), events), null, 'an archived event');
assert.equal(getLiveDueEvent(dueItem('w', 'missing'), events), null, 'a missing event');
assert.equal(getLiveDueEvent(readDueItem('old', { title: 'Old', assignedToUids: [] }), events), null, 'an older document');
const dueTrip = { startDate: START, timezone: 'America/Los_Angeles' };
assert.equal(getEventStartsAt({ ...atv, dayIndex: 2 }, dueTrip), Date.UTC(2026, 9, 19, 15, 0), 'its start time in the trip zone');
assert.equal(getEventStartsAt({ ...lunch, dayIndex: 2 }, dueTrip), Date.UTC(2026, 9, 19, 7, 0), 'no time starts with its day');
assert.equal(getEventStartsAt({ ...atv, dayIndex: 2, timezone: 'America/Denver' }, dueTrip), Date.UTC(2026, 9, 19, 14, 0), 'its own zone wins');
assert.equal(getEventStartsAt({ ...atv, dayIndex: 2, startTime: '7:45' }, dueTrip), Date.UTC(2026, 9, 19, 7, 0), 'a malformed time starts with its day');
assert.doesNotMatch(
  getMorningPush({ dueTitles: [], openCount: 0 }, 'L', { forecast: null, firstPlanTitle: null }, null, 'Before ATV tour on Mon: Sign the waiver').body,
  /all clear/,
  'a due line never sits beside "all clear"',
);
assert.deepEqual(getDueRecipients(dueItem('w', 'atv'), atv, ['a', 'b', 'c']), ['b', 'c'], 'anyone means the event people who are members');
assert.deepEqual(getDueRecipients(dueItem('w', 'atv', ['a', 'left']), atv, ['a', 'b', 'c']), ['a'], 'assignees, members only');
assert.deepEqual(getDueRecipients(dueItem('w', 'lunch'), lunch, ['a', 'b']), ['a', 'b'], 'an event for everyone');
const evening = Date.UTC(2026, 9, 19, 1, 15);
const dueItems = [dueItem('Sign the ATV waiver', 'atv'), dueItem('Bring cash', 'lunch', ['b']), dueItem('Pack a dry bag', 'later'), dueItem('Old waiver', 'shelved')];
const tomorrowLines = getDueLinesByPerson(dueItems, events, dueTrip, ['a', 'b', 'c'], evening, 2, 2);
assert.deepEqual([...tomorrowLines.keys()], ['b', 'c'], 'only people with a to-do before tomorrow');
assert.deepEqual(tomorrowLines.get('b')?.map((line) => line.itemTitle), ['Bring cash', 'Sign the ATV waiver'], 'soonest event first');
assert.equal(tomorrowLines.get('c')?.[0].clock, '07:45', 'due by the arrive-by time');
assert.equal(getDueLinesByPerson(dueItems, events, dueTrip, ['b'], Date.UTC(2026, 9, 19, 15, 1), 2, 2).get('b')?.length, undefined, 'nothing once the events have started');
assert.equal(getDueLinesByPerson(dueItems, events, dueTrip, ['b'], START, 0, 3).get('b')?.length, 2, 'the morning window reaches three days out');
assert.equal(getDueLinesByPerson(dueItems, events, dueTrip, ['b'], START, 0, 1).get('b'), undefined, 'and no further');
assert.deepEqual(getEveningDuePush(tomorrowLines.get('c') ?? [], 'Pacific Northwest'), {
  title: 'Tomorrow on Pacific Northwest',
  body: 'Sign the ATV waiver before ATV tour tomorrow, 7:45 AM',
});
assert.equal(getEveningDuePush(tomorrowLines.get('b') ?? [], 'Pacific Northwest').body, "2 things to do before tomorrow's events: Bring cash, Sign the ATV waiver");
assert.equal(getEveningDuePush([{ ...(tomorrowLines.get('b') ?? [])[0] }], null).body, 'Bring cash before Lunch tomorrow', 'an event with no time');
assert.equal(getMorningDueLine(tomorrowLines.get('c') ?? [], dueTrip, 0), 'Before ATV tour on Mon: Sign the ATV waiver');
assert.equal(getMorningDueLine(tomorrowLines.get('c') ?? [], dueTrip, 1), 'Before ATV tour tomorrow: Sign the ATV waiver');
assert.equal(getMorningDueLine(tomorrowLines.get('c') ?? [], dueTrip, 2), 'Before ATV tour today: Sign the ATV waiver');
assert.equal(getMorningDueLine(tomorrowLines.get('b') ?? [], dueTrip, 0), "2 things to do before Mon's events: Bring cash, Sign the ATV waiver");
const mixed = getDueLinesByPerson(dueItems, events, dueTrip, ['b'], START, 0, 4).get('b') ?? [];
assert.equal(getMorningDueLine(mixed, dueTrip, 0), '3 things to do before upcoming events: Bring cash, Sign the ATV waiver, +1 more', 'events on different days');
assert.equal(getMorningDueLine([], dueTrip, 0), null);
assert.deepEqual([formatPushClock('00:05'), formatPushClock('12:00'), formatPushClock('18:30')], ['12:05 AM', '12:00 PM', '6:30 PM']);
assert.equal(getToDoLink('t 1', 'a/b'), '/waypoint?trip=t%201&tab=checklist&todo=a%2Fb');
const withDue = getMorningRecipients([{ title: 'Waiver', assignedToUids: [], completeByDayIndex: 0, isDueBeforeEvent: true }, { title: 'Pack', assignedToUids: [], completeByDayIndex: 0 }], ['a'], 0, false);
assert.deepEqual(withDue[0].dueTitles, ['Pack'], 'a to-do due before an event is not also due today');
assert.equal(withDue[0].openCount, 2, 'but still counts as open');
assert.deepEqual(getMorningPush({ dueTitles: [], openCount: 1 }, 'Lisbon', null, null, 'Before ATV tour on Mon: Sign the ATV waiver'), {
  title: 'Coming up on Lisbon',
  body: 'Before ATV tour on Mon: Sign the ATV waiver.',
});
assert.equal(getMorningPush({ dueTitles: ['Pack'], openCount: 2 }, 'Lisbon', null, null, 'Before ATV tour on Mon: Sign the ATV waiver').body, 'Pack. Before ATV tour on Mon: Sign the ATV waiver.');
assert.match(getMorningPush({ dueTitles: [], openCount: 1 }, 'Lisbon', { forecast: null, firstPlanTitle: null }, null, 'Before ATV tour on Mon: Sign').body, /^Before ATV tour on Mon: Sign\. 1 to-do is still open/);

// The morning's weather line: the shared heads-up rules for each member's own events today.
const hike = readHeadsUpEvent('hike', {
  title: 'Hurricane Ridge hike',
  dayIndex: 2,
  startTime: '13:00',
  endTime: '16:00',
  attendeeTargetType: 'SPECIFIC_MEMBERS',
  assignedMemberIds: ['a'],
  eventDetails: { settings: ['OUTDOOR'] },
});
const museumEvent = readHeadsUpEvent('museum', {
  title: 'Museum',
  dayIndex: 2,
  startTime: '13:00',
  endTime: '16:00',
  attendeeTargetType: 'SPECIFIC_MEMBERS',
  assignedMemberIds: ['b'],
  eventDetails: { settings: ['INDOOR'] },
});
assert.equal(museumEvent.isIndoor, true);
assert.equal(readHeadsUpEvent('x', { eventDetails: { settings: ['INDOOR', 'OUTDOOR'] } }).isIndoor, false, 'both marks count as outdoor');
const weatherHours = toHeadsUpHours(
  {
    time: Array.from({ length: 24 }, (_, hour) => `2026-10-19T${String(hour).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, () => 66),
    precipitation_probability: Array.from({ length: 24 }, (_, hour) => (hour === 14 ? 60 : 0)),
    weather_code: Array.from({ length: 24 }, () => 3),
  },
  'America/Los_Angeles',
);
assert.equal(weatherHours[14].startsAt, Date.UTC(2026, 9, 19, 21, 0), 'an hour placed in the trip zone');
assert.equal(toHeadsUpHours({ time: ['nope'] }, 'America/Los_Angeles').length, 0);
const weatherLines = getMorningWeatherLines({
  events: [hike, museumEvent],
  hours: weatherHours,
  trip: dueTrip,
  memberUids: ['a', 'b'],
  dayIndex: 2,
  dayCount: 5,
  now: Date.UTC(2026, 9, 19, 15, 5),
});
assert.equal(weatherLines.get('a'), 'Rain likely around 2 PM: bring an umbrella', 'out on the hike');
assert.equal(weatherLines.has('b'), false, 'indoors at the museum');
assert.equal(
  getMorningWeatherLines({ events: [hike], hours: weatherHours, trip: dueTrip, memberUids: ['a'], dayIndex: 7, dayCount: 5, now: Date.UTC(2026, 9, 19, 15, 5) }).size,
  0,
  'no line off the event’s day',
);
assert.equal(
  getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, null, 'Rain likely around 2 PM: bring an umbrella').body,
  'Rain likely around 2 PM: bring an umbrella.',
);

const reminderTrip = { members: { ana: {}, ben: {}, cy: {} } };
assert.deepEqual(eventReminderTargets(reminderTrip, { attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE', assignedMemberIds: ['ana'] }), ['ana', 'ben', 'cy'], 'an everyone event reaches the whole trip');
assert.deepEqual(eventReminderTargets(reminderTrip, {}), ['ana', 'ben', 'cy'], 'a legacy event with no target reaches the whole trip');
assert.deepEqual(eventReminderTargets(reminderTrip, { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['ben', 'gone'] }), ['ben'], 'only named people still on the trip');
assert.deepEqual(eventReminderTargets(reminderTrip, { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['gone'] }), [], 'nobody left means nobody, never the whole trip');
assert.deepEqual(eventReminderTargets(reminderTrip, { attendeeTargetType: 'SPECIFIC_MEMBERS' }), [], 'no list means nobody');
assert.deepEqual(eventReminderTargets(undefined, { attendeeTargetType: 'SPECIFIC_MEMBERS', assignedMemberIds: ['ana'] }), [], 'a missing trip reaches nobody');

assert.equal(getDecideLine([]), null);
assert.equal(getDecideLine(['Dinner']), 'Still to decide today: Dinner');
assert.equal(getDecideLine(['Dinner', 'Drinks']), 'Still to decide today: Dinner and Drinks');
assert.equal(getDecideLine(['Dinner', 'Drinks', 'Lunch']), 'Still to decide today: Dinner, Drinks and Lunch');
assert.equal(getDecideLine(['A', 'B', 'C', 'D', 'E']), 'Still to decide today: A, B, C and 2 more');
assert.deepEqual(getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, null, null, 'Still to decide today: Dinner'), {
  title: 'Coming up on Lisbon',
  body: 'Still to decide today: Dinner.',
});
assert.equal(readDueEvent('p', { title: 'Dinner', dayIndex: 1, isPlaceholder: true }).isPlaceholder, true);

const photoAsk = { memberUids: ['ana', 'ben', 'cy'], lastDayStart: 1000, dayCount: 4, hasAlbum: true };
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: {}, dayIndex: 4, hasAlbum: false }), [], 'no album, no ask');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: {}, dayIndex: 4 }), ['ana', 'ben', 'cy'], 'the morning after asks the unmarked');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: { ana: 500, ben: 'x' }, dayIndex: 4 }), ['ana', 'ben', 'cy'], 'marked before the last day, or not a number, is still asked');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: { ana: 1000, ben: 2000 }, dayIndex: 4 }), ['cy'], 'marked on the last day is not asked');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: { ana: 2000 }, dayIndex: 7 }), ['ben', 'cy'], 'three days later asks again');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: {}, dayIndex: 5 }), [], 'the day after the morning after asks nobody');
assert.deepEqual(getPhotoAskUids({ ...photoAsk, photosAddedBy: {}, dayIndex: 3 }), [], 'the last day itself asks nobody');
assert.deepEqual(getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, null, null, null, PHOTO_ASK_LINE), {
  title: 'Add your photos from Lisbon',
  body: 'Everyone’s trip photos in one place. Tap “I’ve added my photos” once yours are in.',
});
assert.deepEqual(getMorningPush({ dueTitles: ['Pay Sam'], openCount: 1 }, 'Lisbon', null, null, null, null, PHOTO_ASK_LINE), {
  title: '1 thing to do today for Lisbon',
  body: 'Pay Sam. Add your photos to the shared album.',
});
assert.equal(
  getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, 'Closed 1 expected expense from yesterday: enter what it cost').title,
  'Expenses closed for Lisbon',
  'the close-out line alone keeps its title',
);
assert.equal(
  getMorningPush({ dueTitles: [], openCount: 0 }, 'Lisbon', null, 'Closed 1 expected expense from yesterday: enter what it cost', null, null, PHOTO_ASK_LINE).title,
  'Coming up on Lisbon',
  'the close-out line with the photo ask reads as a joined note',
);

console.log('waypointPushes: ok');
