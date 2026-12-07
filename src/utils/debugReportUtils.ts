import { hideAmountsAndNames, hideInJsonText } from '@/utils/hideDetailsUtils';

export interface ReportSection {
  heading: string;
  value: unknown;
}

const toText = (value: unknown) => {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? 'undefined';
  } catch (error) {
    return `Couldn't show this value: ${error instanceof Error ? error.message : String(error)}`;
  }
};

/** One plain-text report: title, page, version, time, then each section as "## heading" with its JSON (or string). */
export function buildReport({
  title,
  sections,
  isHidingDetails = false,
  page,
  version,
  now = new Date(),
}: {
  title: string;
  sections: ReportSection[];
  isHidingDetails?: boolean;
  page: string;
  version: string;
  now?: Date;
}) {
  const head = [
    title,
    `Page: ${page}`,
    `Version: ${version}`,
    `Time: ${now.toISOString()}`,
  ].join('\n');
  const body = sections.map(({ heading, value }) => {
    const shown = !isHidingDetails
      ? value
      : typeof value === 'string'
        ? hideInJsonText(value)
        : hideAmountsAndNames(value);
    return `## ${heading}\n${toText(shown)}`;
  });
  return [head, ...body].join('\n\n');
}
