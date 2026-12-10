import {
  ACTIVITY_SETTING_LABELS,
  CHECKLIST_CATEGORY_LABELS,
  COPY_FACT_EMOJIS,
  EVENT_TYPE_LABELS,
  MEAL_TYPE_LABELS,
  TRANSIT_TYPE_EMOJIS,
} from '@apps/waypoint/constants';
import { getMarkParts, toMark, type MarkRef } from '@apps/waypoint/marks';
import type { ChecklistItem, Rental, Stay, TimelineEvent, TripIdea, TripSpace } from '@apps/waypoint/types';
import { isIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import { readEventLinks } from '@apps/waypoint/utils/eventLinks';
import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { getLiveOutingId, getOutingSpan } from '@apps/waypoint/utils/eventGroups';
import { getLogisticsEntries, toMinutes } from '@apps/waypoint/utils/timelineLogistics';
import { getTransitSummary } from '@apps/waypoint/utils/transitDetails';
import {
  formatEventTimeRange,
  getEventSortTime,
  formatRentalTimeRange,
  formatStayTimeRange,
  getEventTime,
} from '@apps/waypoint/utils/tripTime';
import { getCityLabel } from '@/lib/cities/cityApi';
import { getDayCount, getDayDateLabel, getDayLabel } from '@/utils/dateRangeUtils';
import { formatClockTime, formatDateUTC } from '@/utils/formatUtils';
import { formatTimezoneLabel } from '@/utils/timezoneUtils';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';

export interface TimelineMarkdownSource {
  trip: TripSpace;
  events: TimelineEvent[];
  stays: Stay[];
  rentals: Rental[];
  /** Display names by uid; a member with no name reads as "Trip member". */
  memberNames: Record<string, string>;
  /** Today's emoji in the copy; false writes words instead (people inside `easier-planning`). */
  withEmoji: boolean;
}

export interface TripMarkdownSource extends TimelineMarkdownSource {
  checklist: ChecklistItem[];
  ideas: TripIdea[];
}

interface DayRow {
  minutes: number;
  lines: string[];
}

const NO_DAY = 'none';

const heading = (level: number, text: string) => `${'#'.repeat(level)} ${text}`;
const bullet = (text: string, depth = 0) => `${'  '.repeat(depth)}- ${text}`;
const quote = (text: string, depth: number) =>
  text.split('\n').map((line) => `${'  '.repeat(depth)}> ${line}`.trimEnd());
// A profile with no name carries its email as the name, which never leaves the app.
const nameOf = (names: Record<string, string>, uid: string) => {
  const name = names[uid]?.trim();
  return name && !name.includes('@') ? esc(name) : 'Trip member';
};
const esc = (text: string) => text.replace(/([\\`*_[\]<>])/g, '\\$1');
const MAX_LISTED_NAMES = 10;
const nameList = (names: Record<string, string>, uids: string[]) =>
  uids.length > MAX_LISTED_NAMES
    ? `${uids.slice(0, MAX_LISTED_NAMES).map((uid) => nameOf(names, uid)).join(', ')} and ${uids.length - MAX_LISTED_NAMES} more`
    : uids.map((uid) => nameOf(names, uid)).join(', ');
const withTime = (time: string | null) => (time ? `**${time}** ` : '');
// An emoji with the switch closed, otherwise the words (or nothing) that carry the same meaning.
const lead = (withEmoji: boolean, mark: MarkRef, words = '') => (withEmoji ? `${getMarkParts(mark).emoji} ` : words);
const fact = (withEmoji: boolean, key: keyof typeof COPY_FACT_EMOJIS, words: string) =>
  withEmoji ? `${COPY_FACT_EMOJIS[key]} ` : `${words}: `;
const compact = (lines: (string | null | undefined | false)[]) => lines.filter((line): line is string => Boolean(line));

function getTripFacts({ trip, withEmoji }: Pick<TimelineMarkdownSource, 'trip' | 'withEmoji'>) {
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  return compact([
    `${fact(withEmoji, 'dates', 'Dates')}${formatDateUTC(trip.startDate)} – ${formatDateUTC(trip.endDate)} (${dayCount} ${dayCount === 1 ? 'day' : 'days'})`,
    trip.city && `${fact(withEmoji, 'city', 'City')}${getCityLabel(trip.city)}`,
    trip.timezone && `${fact(withEmoji, 'zone', 'Time zone')}${formatTimezoneLabel(trip.timezone)}`,
  ]);
}

function getEventRow({ trip, memberNames, withEmoji }: TimelineMarkdownSource, event: TimelineEvent): DayRow {
  const details = event.eventDetails;
  const transitType = details && 'transitType' in details ? details.transitType : null;
  const { startMs, endMs } = getEventTime(trip, event);
  const impliedDurationMs = startMs !== null && endMs !== null && endMs > startMs ? endMs - startMs : null;
  const memberIds = Object.keys(trip.members);
  const attendeeIds = getEventAttendeeIds(event, memberIds).filter((uid) => memberIds.includes(uid));
  const kind = compact([
    details && 'mealType' in details && [MEAL_TYPE_LABELS[details.mealType] ?? details.mealType, ...(details.cuisines ?? [])].join(' · '),
    details && 'settings' in details && (details.settings ?? []).map((setting) => ACTIVITY_SETTING_LABELS[setting] ?? setting).join(' / '),
  ])[0];
  const transitLines =
    transitType && details && 'transitDetails' in details
      ? getTransitSummary(transitType, details.transitDetails, event.title, impliedDurationMs)
          .filter(({ label, value }) => !(label === 'Route' && value.includes('…')))
          .map(({ label, value }) => `${label}: ${esc(value)}`)
      : [];
  const title = esc((event.isPlaceholder === true && event.title.trim() ? formatEventTitle(event) : event.title.trim()) || event.locationName || (event.eventType === 'OTHER' && event.customTypeLabel?.trim()) || EVENT_TYPE_LABELS[event.eventType]);
  const mark = transitType && transitType in TRANSIT_TYPE_EMOJIS ? toMark('transit', transitType) : toMark('eventType', event.eventType);
  const detailLines = compact([
    kind,
    esc([event.locationName, event.address].filter(Boolean).join(' · ')),
    ...transitLines,
    event.venueOpenTime &&
      event.venueCloseTime &&
      `Open ${formatClockTime(event.venueOpenTime)} – ${formatClockTime(event.venueCloseTime)}`,
    event.arriveByTime &&
      `Arrive by ${formatClockTime(event.arriveByTime)}${event.arriveByNote?.trim() ? ` (${esc(event.arriveByNote.trim())})` : ''}`,
    attendeeIds.length < memberIds.length &&
      `For: ${attendeeIds.length > 0 ? nameList(memberNames, attendeeIds) : 'nobody yet'}`,
    ...readEventLinks(event).map((link) => `${esc(link.label)}: ${link.url}`),
  ]);
  const lines = [
    bullet(`${withTime(formatEventTimeRange(trip, event))}${lead(withEmoji, mark)}${title}`),
    ...detailLines.map((line) => bullet(line, 1)),
    ...(event.notes?.trim() ? quote(event.notes.trim(), 1) : []),
  ];
  return { minutes: toMinutes(getEventSortTime(trip, event)) ?? -1, lines };
}

function getLogisticsRows({ trip, stays, rentals, withEmoji }: TimelineMarkdownSource) {
  const staysById = new Map(stays.map((stay) => [stay.id, stay]));
  const rentalsById = new Map(rentals.map((rental) => [rental.id, rental]));
  return getLogisticsEntries(trip, stays, rentals).map((entry): { dayIndex: number; row: DayRow } => {
    const stay = entry.subject.kind === 'STAY' ? staysById.get(entry.subject.id) : undefined;
    const rental = entry.subject.kind === 'RENTAL' ? rentalsById.get(entry.subject.id) : undefined;
    const isReturn = entry.key.endsWith('-return');
    const address = stay?.address ?? (isReturn ? (rental?.returnAddress ?? rental?.pickupAddress) : rental?.pickupAddress);
    const code = (stay ?? rental)?.confirmationCode;
    const detailLines = compact([address && esc(address), code && `Confirmation: ${code}`]);
    const lines = [
      bullet(`${withTime(entry.time ? formatClockTime(entry.time) : null)}${lead(withEmoji, entry.mark)}${entry.verb} · ${esc(entry.name)}`),
      ...detailLines.map((line) => bullet(line, 1)),
    ];
    return { dayIndex: entry.dayIndex, row: { minutes: toMinutes(entry.time) ?? -1, lines } };
  });
}

function buildTimelineSections(source: TimelineMarkdownSource, level: number): string[] {
  const { trip, events } = source;
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const liveEvents = events.filter((event) => !event.isArchived);
  // An outing is one entry with its stops folded under it in their order; a stop never stands alone.
  const getOutingRow = (parent: TimelineEvent): DayRow => {
    const stops = liveEvents
      .filter((event) => getLiveOutingId(event, liveEvents) === parent.id)
      .sort((first, second) => (first.outingOrder ?? 0) - (second.outingOrder ?? 0));
    const span = getOutingSpan(stops);
    const own = getEventRow(source, parent.startTime ? parent : { ...parent, startTime: span.startTime, endTime: span.endTime });
    return {
      minutes: own.minutes,
      lines: [...own.lines, ...stops.flatMap((stop) => getEventRow(source, stop).lines.map((line) => `  ${line}`))],
    };
  };
  const eventRows = liveEvents
    .filter((event) => getLiveOutingId(event, liveEvents) === null)
    .map((event) => ({
      dayIndex: event.dayIndex ?? null,
      row: event.eventType === 'OUTING' ? getOutingRow(event) : getEventRow(source, event),
    }));
  const byDay = [...eventRows, ...getLogisticsRows(source)].reduce(
    (days, { dayIndex, row }) => days.set(dayIndex ?? NO_DAY, [...(days.get(dayIndex ?? NO_DAY) ?? []), row]),
    new Map<number | typeof NO_DAY, DayRow[]>(),
  );
  const orderedKeys = [...byDay.keys()].sort(
    (first, second) =>
      Number(first === NO_DAY) - Number(second === NO_DAY) ||
      (first === NO_DAY || second === NO_DAY ? 0 : Number(first) - Number(second)),
  );
  const sections = orderedKeys.map((key) => {
    const rows = [...(byDay.get(key) ?? [])].sort((first, second) => first.minutes - second.minutes);
    const title = key === NO_DAY ? 'No specific day' : getDayLabel(trip.startDate, key, dayCount);
    return [heading(level, title), '', ...rows.flatMap((row) => row.lines)].join('\n');
  });
  return sections.length > 0 ? sections : ['_Nothing planned yet._'];
}

function buildStaySections({ trip, stays, withEmoji }: TimelineMarkdownSource) {
  const lines = stays.flatMap((stay) => {
    const range = formatStayTimeRange(trip, stay).trim();
    return [
      bullet(`${lead(withEmoji, toMark('stay', stay.stayType))}**${esc(stay.name)}**${range.length > 1 ? ` — ${range}` : ''}`),
      ...compact([esc(stay.address), stay.confirmationCode && `Confirmation: ${stay.confirmationCode}`, stay.linkUrl]).map(
        (line) => bullet(line, 1),
      ),
      ...(stay.notes?.trim() ? quote(stay.notes.trim(), 1) : []),
    ];
  });
  return lines;
}

function buildRentalSections({ trip, rentals, withEmoji }: TimelineMarkdownSource) {
  const lines = rentals.flatMap((rental) => {
    const range = formatRentalTimeRange(trip, rental).trim();
    return [
      bullet(`${lead(withEmoji, toMark('misc', 'RENTAL'), 'Rental: ')}**${esc(rental.name)}**${rental.vehicle ? ` (${esc(rental.vehicle)})` : ''}${range.length > 1 ? ` — ${range}` : ''}`),
      ...compact([
        rental.pickupAddress && `Pick up: ${esc(rental.pickupAddress)}`,
        rental.returnAddress && `Return: ${esc(rental.returnAddress)}`,
        rental.confirmationCode && `Confirmation: ${rental.confirmationCode}`,
        rental.linkUrl,
      ]).map((line) => bullet(line, 1)),
      ...(rental.notes?.trim() ? quote(rental.notes.trim(), 1) : []),
    ];
  });
  return lines;
}

function buildChecklistSections({ trip, memberNames, checklist, withEmoji }: TripMarkdownSource, level: number) {
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const byCategory = checklist.reduce(
    (groups, item) => {
      const label = item.category === 'OTHER' && item.customCategoryLabel ? item.customCategoryLabel : CHECKLIST_CATEGORY_LABELS[item.category];
      const key = `${lead(withEmoji, toMark('checklist', item.category))}${label}`;
      return groups.set(key, [...(groups.get(key) ?? []), item]);
    },
    new Map<string, ChecklistItem[]>(),
  );
  return [...byCategory.entries()].map(([title, items]) =>
    [
      heading(level, title),
      '',
      ...items.flatMap((item) => {
        const extras = compact([
          item.completeByDayIndex !== null && `due ${getDayLabel(trip.startDate, item.completeByDayIndex, dayCount)}`,
          item.assignedToUids.length > 0 && `assigned to ${nameList(memberNames, item.assignedToUids)}`,
        ]);
        return [
          `- [${item.isCompleted ? 'x' : ' '}] ${esc(item.title)}${extras.length > 0 ? ` (${extras.join(' · ')})` : ''}`,
          ...(item.note?.trim() ? quote(item.note.trim(), 1) : []),
        ];
      }),
    ].join('\n'),
  );
}

function buildIdeaLines({ ideas, events, stays, withEmoji }: TripMarkdownSource) {
  const liveIds = new Set([...events, ...stays].map((item) => item.id));
  const lines = ideas
    .filter((idea) => !isIdeaOnItinerary(idea, liveIds))
    .flatMap((idea) => [
      bullet(
        `${lead(withEmoji, toMark('idea', idea.ideaType))}**${esc(idea.title)}**${idea.voterUids.length > 0 ? ` — ${idea.voterUids.length} ${idea.voterUids.length === 1 ? 'vote' : 'votes'}` : ''}`,
      ),
      ...compact([idea.linkUrl]).map((line) => bullet(line, 1)),
      ...(idea.notes?.trim() ? quote(idea.notes.trim(), 1) : []),
    ]);
  return lines;
}

const section = (title: string, body: string[]) => (body.length > 0 ? [heading(2, title), '', ...body, ''] : []);

/** The timeline as Markdown: one heading per day, stays and rentals placed by time among the plans. */
export function buildTimelineMarkdown(source: TimelineMarkdownSource): string {
  const { trip } = source;
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const result = [
    heading(1, `${esc(trip.title)} — Timeline`),
    '',
    `${getDayDateLabel(trip.startDate, 0)} – ${getDayDateLabel(trip.startDate, dayCount - 1)}${trip.timezone ? ` · times in ${formatTimezoneLabel(trip.timezone)}` : ''}`,
    '',
    ...buildTimelineSections(source, 2).flatMap((block) => [block, '']),
  ]
    .join('\n')
    .trimEnd();
  return `${result}\n`;
}

/** The whole trip as Markdown. Expenses and dues are left out on purpose: they are money, and some are private. */
export function buildTripMarkdown(source: TripMarkdownSource): string {
  const { trip, memberNames, withEmoji } = source;
  const memberIds = Object.keys(trip.members);
  const lines = [
    heading(1, esc(trip.title)),
    '',
    ...getTripFacts(source).map((fact) => bullet(fact)),
    ...(memberIds.length > 0 ? [bullet(`${fact(withEmoji, 'people', 'People')}${nameList(memberNames, memberIds)}`)] : []),
    '',
    heading(2, 'Timeline'),
    '',
    ...buildTimelineSections(source, 3).flatMap((block) => [block, '']),
    ...section('Stays', buildStaySections(source)),
    ...section('Car rentals', buildRentalSections(source)),
    ...(source.checklist.length > 0 ? [heading(2, 'Checklist'), '', ...buildChecklistSections(source, 3).flatMap((block) => [block, ''])] : []),
    ...section('Ideas', buildIdeaLines(source)),
  ];
  const result = lines.join('\n').trimEnd();
  return `${result}\n`;
}
