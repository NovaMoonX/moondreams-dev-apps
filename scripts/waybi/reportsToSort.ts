import {
  isProblemNumber,
  type ReportStatus,
} from '../../functions/src/apps/waybi/problemReports.ts';
import {
  HEADINGS,
  lastColumn,
  STATUS_WORDS,
} from '../../functions/src/apps/waybi/reportDesk.ts';

// Which problem reports the morning session sorts, from what it read of the owner's sheet. A report about a person is
// hers alone to read and act on (the People tab), so this takes the Reports tab and nothing else: given anything more it
// stops, rather than leaving out what it shouldn't have been shown. How the session uses it: docs/waybi/report-sorting.md.

/** The one part of the sheet the morning session asks Google for. Never the whole sheet, which would bring every tab. */
export const SORTED_RANGE = `'Reports'!A1:${lastColumn('Reports')}`;

const TO_SORT: ReportStatus = 'new';
const FILE = /^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view$/;

export type ToSort = { number: string; words: string; picture: string | null };

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** The tab in a range as Google writes it back: `Reports!A1:G30`, or in quotes. */
const tabOf = (range: unknown) =>
  /^(.*)![^!]*$/.exec(text(range))?.[1].replace(/^'(.*)'$/, '$1') ?? null;

/**
 * The reports waiting to be sorted, with the links to their files. Throws when it was given another tab, more than one
 * range, or rows under other headings.
 */
export function reportsToSort(read: unknown): ToSort[] {
  const { range, values, ...rest } = (
    typeof read === 'object' && read !== null ? read : {}
  ) as Record<string, unknown>;
  const extra = Object.keys(rest).filter((key) => key !== 'majorDimension');
  if (tabOf(range) !== 'Reports' || extra.length > 0)
    throw new Error(`Read only ${SORTED_RANGE}: nothing else is sorted.`);
  const rows = Array.isArray(values) ? (values as unknown[][]) : [];
  const [headings = [], ...reports] = rows;
  if (HEADINGS.Reports.some((name, at) => text(headings[at]) !== name))
    throw new Error("The Reports tab's first row isn't its headings.");
  return reports.flatMap(([number, status, , , , words, picture]) =>
    isProblemNumber(number) &&
    text(status) === STATUS_WORDS[TO_SORT] &&
    FILE.test(text(words))
      ? [
          {
            number,
            words: text(words),
            picture: FILE.test(text(picture)) ? text(picture) : null,
          },
        ]
      : [],
  );
}
