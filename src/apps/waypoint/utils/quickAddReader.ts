import type { EventType, MealType, TimeBlock } from '../types';

export interface QuickAddContext {
  startDate: number;
  dayCount: number;
  todayIndex: number | null;
  defaultDayIndex: number;
}

export interface QuickAddLine {
  source: string;
  title: string;
  placeQuery: string | null;
  linkUrl: string | null;
  eventType: EventType;
  mealType: MealType | null;
  dayIndex: number;
  isDaySaid: boolean;
  startTime: string | null;
  endTime: string | null;
  partOfDay: TimeBlock | null;
  people: 'JUST_ME' | 'EVERYONE';
  isFlight: boolean;
  /** A time for something not chosen yet: a meal or kind word alone, "something", "tbd", "?", or "somewhere …". */
  isPlaceholder: boolean;
  /** The words after "somewhere" or "near": where a pencilled-in spot's place should be looked for. */
  placeholderArea: string | null;
  /** A stretch of time with words about wandering, not a place: "exploring downtown 1-5". It becomes an outing with no stops yet. */
  isOuting: boolean;
}

interface Taken {
  match: RegExpMatchArray | null;
  rest: string;
}

const DAY_MS = 86_400_000;
const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const DAY_NUMBER_RE = /\bday\s+(\d{1,2})\b/i;
const MONTH_DATE_RE =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i;
const ORDINAL_DATE_RE = /\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i;
const SLASH_DATE_RE = /(?<![\w/])(\d{1,2})\/(\d{1,2})(?![\w/])/;
const WEEKDAY_RE =
  /\b(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i;
const RELATIVE_DAY_RE = /\b(today|tomorrow)\b/i;
const MONTH_KEYS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const RANGE_RE =
  /(?<![\w:$#])(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?![\w:])/i;
const SINGLE_TIME_RE =
  /(?<![\w:$#])(?:(around|about|at)\s+|~\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(ish)?(?![\w:])/gi;
const NOON_RE = /\bnoon(?:ish)?\b/i;
const EVENING_CUE_RE =
  /\b(dinner|supper|drinks?|cocktails?|bar|night|tonight|evening|show|concert|late)\b/i;
const MAPS_PLACE_RE = /\/maps\/(?:place|search)\/([^/@?]+)/i;
const MAPS_QUERY_RE = /[?&](?:q|query)=([^&]+)/i;
const MAPS_HOST_RE =
  /^https?:\/\/(?:www\.)?(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.|google\.[a-z.]+\/maps)/i;

const LINK_RE = /https?:\/\/\S+/i;
const JUST_ME_RE = /\b(just me|only me|by myself)\b/i;
const EVERYONE_RE = /\b(with everyone|everyone)\b/i;
const FLIGHT_RE = /\b(fly|flying|flight|flights)\b/i;
const PART_OF_DAY_RE = /\b(morning|afternoon|evening|tonight|night|late)\b/i;
const TONIGHT_RE = /\btonight\b/i;
const UNDECIDED_RE = /\btbd\b|(?:^|\s)\?(?=\s|$)/i;
const SOMETHING_RE = /\bsomething\b/i;
const AREA_RE = /\b(?:somewhere|near)\b\s*(.*)$/i;
const OUTING_WORDS_RE =
  /\b(explore|exploring|wander|wandering|stroll|strolling|sightsee|sightseeing|browse|browsing|roam|roaming|mosey|moseying|meander|meandering|around town|day out)\b/i;
const BOOKABLE_RE = /\b(tours?|concerts?|shows?|class(?:es)?|tickets?|museums?|games?)\b/i;
const CAPITALISED_RE = /^[A-Z]/;
const NO_PLACE_KINDS: EventType[] = ['FREE_TIME'];

const readsAsOuting = (leftover: string) => {
  const word = leftover.match(OUTING_WORDS_RE);
  if (!word || BOOKABLE_RE.test(leftover)) return false;
  const index = word.index ?? 0;
  const rest = tidy(`${leftover.slice(0, index)} ${leftover.slice(index + word[0].length)}`);
  return index === 0 || !CAPITALISED_RE.test(rest);
};

const KINDS: { eventType: EventType; re: RegExp }[] = [
  {
    eventType: 'DINING',
    re: /\b(breakfast|brunch|lunch|dinner|drinks?|coffee|snacks?)\b/i,
  },
  {
    eventType: 'ERRAND',
    re: /\b(groceries|grocery|store|market run|pharmacy|drugstore|target|costco|walmart|pick up|drop off|laundry|gas|atm)\b/i,
  },
  {
    eventType: 'ACTIVITY',
    re: /\b(hike|hiking|tour|museum|show|game|class|spa|concert|park|beach|zoo|tasting|lesson)\b/i,
  },
  { eventType: 'FREE_TIME', re: /\b(free|pool|nap|downtime)\b/i },
];

const FILLER = '(?:at|on|in|for|around|about|the|after|before|by)';
const EDGE_RE = /^[\s,@~\-–:]+|[\s,@~\-–:]+$/g;

const cut = (text: string, match: RegExpMatchArray) =>
  `${text.slice(0, match.index)} ${text.slice((match.index ?? 0) + match[0].length)}`;

const takeFirst = (text: string, re: RegExp): Taken => {
  const match = text.match(re);
  return match
    ? { match, rest: cut(text, match) }
    : { match: null, rest: text };
};

const strip = (text: string, re: RegExp) =>
  text.replace(new RegExp(re.source, 'gi'), ' ');

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const pad = (value: number) => String(value).padStart(2, '0');

// "Coffee with the group" keeps its meal word: without it the title is only who is coming.
const COMPANY_RE = /^\s*(?:with|for|and|&)\b/i;

const tidy = (text: string): string => {
  const trimmed = text.replace(/\s+/g, ' ').replace(EDGE_RE, '');
  const next = trimmed
    .replace(new RegExp(`^(?:${FILLER}(?:\\s+|$))+`, 'i'), '')
    .replace(new RegExp(`(?:^|\\s+)${FILLER}$`, 'i'), '');
  return next === trimmed ? trimmed : tidy(next);
};

const toValidDay = (index: number | null, context: QuickAddContext) =>
  index !== null &&
  Number.isFinite(index) &&
  index >= 0 &&
  index < context.dayCount
    ? index
    : null;

const dateToDay = (month: number, day: number, context: QuickAddContext) => {
  const year = new Date(context.startDate).getUTCFullYear();
  return (
    [year, year + 1]
      .map((candidate) =>
        Math.round(
          (Date.UTC(candidate, month, day) - context.startDate) / DAY_MS,
        ),
      )
      .find((index) => toValidDay(index, context) !== null) ?? null
  );
};

const ordinalToDay = (date: number, context: QuickAddContext) =>
  Array.from({ length: context.dayCount }, (_, index) => index).find(
    (index) =>
      new Date(context.startDate + index * DAY_MS).getUTCDate() === date,
  ) ?? null;

const weekdayToDay = (key: string, isNext: boolean, context: QuickAddContext) =>
  Array.from({ length: context.dayCount }, (_, index) => index).filter(
    (index) =>
      WEEKDAY_KEYS[new Date(context.startDate + index * DAY_MS).getUTCDay()] ===
      key.slice(0, 3).toLowerCase(),
  )[isNext ? 1 : 0] ?? null;

const readRelativeDay = (
  word: string | null,
  isTonight: boolean,
  context: QuickAddContext,
) => {
  if (context.todayIndex === null) return null;
  if (word?.toLowerCase() === 'tomorrow')
    return toValidDay(context.todayIndex + 1, context);
  return word || isTonight ? toValidDay(context.todayIndex, context) : null;
};

const readDay = (
  text: string,
  context: QuickAddContext,
): { dayIndex: number | null; rest: string } => {
  const dayNumber = takeFirst(text, DAY_NUMBER_RE);
  const monthDate = takeFirst(dayNumber.rest, MONTH_DATE_RE);
  const ordinalDate = takeFirst(monthDate.rest, ORDINAL_DATE_RE);
  const slashDate = takeFirst(ordinalDate.rest, SLASH_DATE_RE);
  const weekday = takeFirst(slashDate.rest, WEEKDAY_RE);
  const relative = takeFirst(weekday.rest, RELATIVE_DAY_RE);
  const relativeIndex = readRelativeDay(
    relative.match?.[1] ?? null,
    TONIGHT_RE.test(text),
    context,
  );
  const candidates = [
    dayNumber.match
      ? toValidDay(Number(dayNumber.match[1]) - 1, context)
      : null,
    monthDate.match
      ? dateToDay(
          MONTH_KEYS.indexOf(monthDate.match[1].toLowerCase()),
          Number(monthDate.match[2]),
          context,
        )
      : null,
    ordinalDate.match
      ? ordinalToDay(Number(ordinalDate.match[1]), context)
      : null,
    slashDate.match
      ? dateToDay(
          Number(slashDate.match[1]) - 1,
          Number(slashDate.match[2]),
          context,
        )
      : null,
    weekday.match
      ? weekdayToDay(weekday.match[2], Boolean(weekday.match[1]), context)
      : null,
    relativeIndex,
  ];
  return {
    dayIndex:
      candidates.find((index): index is number => index !== null) ?? null,
    rest: relative.rest,
  };
};

// A bare 8 to 11 beside an evening word (dinner, drinks, night) is the evening, not the morning.
const toHour24 = (
  hour: number,
  meridiem: string | undefined,
  isEvening: boolean,
) => {
  if (meridiem)
    return meridiem.toLowerCase() === 'pm' ? (hour % 12) + 12 : hour % 12;
  if (hour >= 1 && hour <= 7) return hour + 12;
  return isEvening && hour >= 8 && hour <= 11 ? hour + 12 : hour;
};

const toClock = (hour: number, minute: number) => `${pad(hour)}:${pad(minute)}`;

const readTime = (
  text: string,
  isEvening: boolean,
): { startTime: string | null; endTime: string | null; rest: string } => {
  const range = takeFirst(text, RANGE_RE);
  if (range.match) {
    const [, h1, m1, mer1, h2, m2, mer2] = range.match;
    const isValid =
      Number(h1) <= 23 &&
      Number(h2) <= 23 &&
      Number(m1 ?? 0) < 60 &&
      Number(m2 ?? 0) < 60;
    if (isValid) {
      const start = toHour24(Number(h1), mer1, isEvening);
      const end = toHour24(Number(h2), mer2, isEvening);
      const fixedEnd =
        end > start || (end === start && Number(m2 ?? 0) > Number(m1 ?? 0))
          ? end
          : end + 12 < 24
            ? end + 12
            : null;
      return {
        startTime: toClock(start, Number(m1 ?? 0)),
        endTime: fixedEnd === null ? null : toClock(fixedEnd, Number(m2 ?? 0)),
        rest: range.rest,
      };
    }
  }
  const noon = takeFirst(text, NOON_RE);
  if (noon.match) return { startTime: '12:00', endTime: null, rest: noon.rest };
  const single = Array.from(text.matchAll(SINGLE_TIME_RE)).find((match) => {
    const [, prefix, hour, minute, meridiem, ish] = match;
    const isExplicit = Boolean(
      prefix || minute || meridiem || ish || match[0].startsWith('~'),
    );
    if (Number(hour) > 23 || Number(minute ?? 0) >= 60) return false;
    if (meridiem) return Number(hour) >= 1 && Number(hour) <= 12;
    return isExplicit || (Number(hour) >= 1 && Number(hour) <= 12);
  });
  if (!single) return { startTime: null, endTime: null, rest: text };
  return {
    startTime: toClock(
      toHour24(Number(single[2]), single[4], isEvening),
      Number(single[3] ?? 0),
    ),
    endTime: null,
    rest: cut(text, single),
  };
};

const toPartOfDay = (word: string): TimeBlock => {
  const lower = word.toLowerCase();
  if (lower === 'morning') return 'MORNING';
  if (lower === 'afternoon') return 'AFTERNOON';
  return 'EVENING';
};

const toMealType = (word: string): MealType | null => {
  const lower = word.toLowerCase();
  if (lower === 'breakfast' || lower === 'brunch') return 'BREAKFAST';
  if (lower === 'lunch') return 'LUNCH';
  if (lower === 'dinner') return 'DINNER';
  if (lower.startsWith('snack')) return 'SNACK';
  return null;
};

const readMapsPlaceName = (url: string) => {
  if (!MAPS_HOST_RE.test(url)) return null;
  const raw =
    url.match(MAPS_PLACE_RE)?.[1] ?? url.match(MAPS_QUERY_RE)?.[1] ?? null;
  if (raw === null) return null;
  const name = decodeURIComponentSafe(raw.replace(/\+/g, ' ')).trim();
  return name && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name) ? name : null;
};

const decodeURIComponentSafe = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const readLine = (
  source: string,
  context: QuickAddContext,
  previousDay: number,
): QuickAddLine => {
  const link = takeFirst(source, LINK_RE);
  const linkUrl = link.match ? link.match[0].replace(/[.,;)]+$/, '') : null;
  const isJustMe = JUST_ME_RE.test(link.rest);
  const isEveryone = EVERYONE_RE.test(link.rest);
  const noPeople = strip(strip(link.rest, JUST_ME_RE), EVERYONE_RE);
  const day = readDay(noPeople, context);
  const time = readTime(day.rest, EVENING_CUE_RE.test(day.rest));
  const partWord = time.rest.match(PART_OF_DAY_RE);
  const partOfDay =
    time.startTime === null && partWord ? toPartOfDay(partWord[1]) : null;
  const area = strip(time.rest, PART_OF_DAY_RE).match(AREA_RE);
  const placeholderArea = area
    ? area[1]
        .replace(/\s+/g, ' ')
        .replace(EDGE_RE, '')
        .replace(new RegExp(`(?:^|\\s+)${FILLER}$`, 'i'), '') || null
    : null;
  const isUndecided = UNDECIDED_RE.test(time.rest) || area !== null;
  const words = strip(
    area ? cut(strip(time.rest, PART_OF_DAY_RE), area) : strip(time.rest, PART_OF_DAY_RE),
    UNDECIDED_RE,
  );
  const isFlight = FLIGHT_RE.test(words);
  const kind = KINDS.map((entry) => ({
    entry,
    match: words.match(entry.re),
  })).find((candidate) => candidate.match);
  const eventType: EventType = kind ? kind.entry.eventType : 'ACTIVITY';
  const kindWord = kind?.match ? kind.match[0] : null;
  const tidied = tidy(words);
  const withoutKind =
    eventType === 'DINING' &&
    kindWord &&
    tidied.toLowerCase().startsWith(kindWord.toLowerCase()) &&
    !COMPANY_RE.test(tidied.slice(kindWord.length))
      ? tidy(tidied.slice(kindWord.length))
      : tidied;
  const leftover = withoutKind;
  const isKindAlone =
    kindWord !== null && tidied.toLowerCase() === kindWord.toLowerCase();
  const mapsName = linkUrl ? readMapsPlaceName(linkUrl) : null;
  const linkTitle =
    linkUrl && MAPS_HOST_RE.test(linkUrl)
      ? 'Place from Google Maps'
      : linkUrl
        ? 'Link'
        : null;
  const isPlaceholder =
    !isFlight &&
    linkUrl === null &&
    !NO_PLACE_KINDS.includes(eventType) &&
    (isUndecided || SOMETHING_RE.test(words) || isKindAlone || (kindWord !== null && !leftover));
  const isOuting =
    !isPlaceholder &&
    !isFlight &&
    linkUrl === null &&
    eventType === 'ACTIVITY' &&
    time.startTime !== null &&
    time.endTime !== null &&
    readsAsOuting(leftover);
  const title = capitalize(
    leftover ||
      mapsName ||
      kindWord ||
      linkTitle ||
      (isPlaceholder ? 'Something to do' : source.trim()),
  );
  const placeQuery =
    isPlaceholder || isOuting || !leftover || isKindAlone || isFlight ? (isPlaceholder ? null : mapsName) : leftover;
  return {
    source,
    title,
    placeQuery,
    linkUrl,
    eventType,
    mealType: eventType === 'DINING' && kindWord ? toMealType(kindWord) : null,
    dayIndex: day.dayIndex ?? previousDay,
    isDaySaid: day.dayIndex !== null,
    startTime: time.startTime,
    endTime: time.endTime,
    partOfDay,
    people: isJustMe
      ? 'JUST_ME'
      : isEveryone
        ? 'EVERYONE'
        : eventType === 'ERRAND'
          ? 'JUST_ME'
          : 'EVERYONE',
    isFlight,
    isPlaceholder,
    placeholderArea: isPlaceholder ? placeholderArea : null,
    isOuting,
  };
};

/** Reads a typed line such as "dinner Fri 7 Pizzeria Bianco" into event drafts. Plain code, no AI or network. */
export const readQuickAdd = (
  text: string,
  context: QuickAddContext,
): QuickAddLine[] => {
  const startDay = Math.min(
    Math.max(context.defaultDayIndex, 0),
    Math.max(context.dayCount - 1, 0),
  );
  return text
    .split(/\n|;|\bthen\b/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce<QuickAddLine[]>(
      (lines, part) => [
        ...lines,
        readLine(part, context, lines.at(-1)?.dayIndex ?? startDay),
      ],
      [],
    );
};

export interface IdeaDropContext extends QuickAddContext {
  existingTitles: string[];
  /** Splits a link and its lines into separate ideas. */
  isSeparate: boolean;
}

export interface IdeaDraft {
  key: string;
  title: string;
  link: string | null;
  notes: string | null;
  ideaType: 'RESTAURANT' | 'ACTIVITY';
  suggestedDays: number[];
  suggestedTimeBlocks: TimeBlock[];
  isStay: boolean;
  isDuplicate: boolean;
  needsTitle: boolean;
  /** One link with lines about it, read as one idea with a note. */
  hasNote: boolean;
}

const ALL_LINKS_RE = /https?:\/\/\S+/gi;
const LISTING_HOST_RE =
  /^https?:\/\/(?:[\w-]+\.)*(?:airbnb|vrbo|booking|hotels|expedia)\.[a-z.]+(?:[/?#]|$)/i;
const FOOD_RE =
  /\b(dinner|lunch|brunch|breakfast|tacos?|taqueria|pizza|pizzeria|caf[eé]|coffee|pub|restaurant|bakery|sushi|bbq|barbecue|ramen|burgers?|wine|beer|brewery|cocktails?|bistro|diner|deli|grill|steakhouse|noodles?|donuts?|bagels?|ice cream)\b/i;
const MEAL_EDGE_RE =
  /^(?:breakfast|brunch|lunch|dinner)\s+|\s+(?:breakfast|brunch|lunch|dinner)$/i;

const cleanLink = (link: string) => link.replace(/[.,;)!?]+$/, '');

const readIdeaWords = (source: string, context: QuickAddContext) => {
  const withoutLink = strip(source, LINK_RE);
  const day = readDay(withoutLink, context);
  const part = day.rest.match(PART_OF_DAY_RE);
  const words = tidy(
    strip(day.rest, PART_OF_DAY_RE).replace(/[!?.]+(?=\s|$)/g, ' '),
  );
  const trimmed = tidy(words.replace(MEAL_EDGE_RE, ' '));
  return {
    title: trimmed || words,
    foodText: day.rest,
    dayIndex: day.dayIndex,
    part: part ? toPartOfDay(part[1]) : null,
  };
};

const toIdeaDraft = (
  source: string,
  notes: string | null,
  context: IdeaDropContext,
): IdeaDraft => {
  const link = source.match(LINK_RE);
  const url = link ? cleanLink(link[0]) : null;
  const words = readIdeaWords(source, context);
  const isStay = url !== null && LISTING_HOST_RE.test(url);
  const mapsName = url ? readMapsPlaceName(url) : null;
  const rawTitle = words.title || mapsName || '';
  const title = rawTitle ? capitalize(rawTitle) : '';
  const isFood = FOOD_RE.test(`${words.foodText} ${mapsName ?? ''}`);
  return {
    key: '',
    title,
    link: url,
    notes,
    ideaType: isFood ? 'RESTAURANT' : 'ACTIVITY',
    suggestedDays: words.dayIndex === null ? [] : [words.dayIndex],
    suggestedTimeBlocks: words.part === null ? [] : [words.part],
    isStay,
    isDuplicate: isTitleTaken(title, context.existingTitles),
    needsTitle: title === '',
    hasNote: notes !== null,
  };
};

export const IDEA_DROP_LIMIT = 30;

/** Whether a title matches one already there, ignoring case and outer spaces. */
export const isTitleTaken = (title: string, titles: string[]) => {
  const normalized = title.trim().toLowerCase();
  return (
    normalized !== '' &&
    titles.some((existing) => existing.trim().toLowerCase() === normalized)
  );
};

const toBaseKey = (draft: IdeaDraft) =>
  draft.link ? `link:${draft.link}` : `line:${draft.title.toLowerCase()}`;

const withKeys = (drafts: IdeaDraft[]) =>
  drafts.map((draft, index) => {
    const base = toBaseKey(draft);
    const seen = drafts
      .slice(0, index)
      .filter((other) => toBaseKey(other) === base).length;
    return { ...draft, key: seen === 0 ? base : `${base}#${seen}` };
  });

/** The lines of dropped text, split on new lines and on a semicolon that isn't inside a link. */
export const splitIdeaLines = (text: string) =>
  text
    .split(/\n|;(?=\s|$)/)
    .map((part) => part.trim())
    .filter(Boolean);

/** Reads dropped text into idea drafts: one link with lines about it is one idea with a note, otherwise each line is an idea. Plain code, no AI or network. */
export const readIdeaDrop = (
  text: string,
  context: IdeaDropContext,
): IdeaDraft[] => {
  const lines = splitIdeaLines(text).slice(0, IDEA_DROP_LIMIT);
  const linkCount = Array.from(lines.join('\n').matchAll(ALL_LINKS_RE)).length;
  const linkIndex = lines.findIndex((line) => LINK_RE.test(line));
  if (linkCount === 1 && lines.length > 1 && !context.isSeparate) {
    const rest = lines.filter((_, index) => index !== linkIndex).join('\n');
    return withKeys([toIdeaDraft(lines[linkIndex], rest, context)]);
  }
  return withKeys(lines.map((line) => toIdeaDraft(line, null, context)));
};

export const readsAsFood = (text: string) => FOOD_RE.test(text);
