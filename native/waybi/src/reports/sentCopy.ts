import type { ReportDetails } from '../../../../packages/shared/src/reports/details';

import type { PictureShows } from './screens';

// The words that tell someone what their report gives away. They follow what is really in it: a picture of the map
// shows where people are, so the form can't also say that such things are never sent (caught in the first drawings).

const WORDS: Record<PictureShows, string> = {
  where: 'where you or your people are',
  places: 'your places',
  people: 'people in your circles',
  code: 'an invite code',
  account: 'your account details',
};
const ORDER: PictureShows[] = ['where', 'people', 'places', 'code', 'account'];

const joined = (parts: string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** The line beside the picture, whether it is in the report or still waiting to be added. */
export const pictureLine = (shows: readonly PictureShows[]): string =>
  shows.length === 0
    ? 'It shows this screen as it was.'
    : `It can show ${joined(ORDER.filter((item) => shows.includes(item)).map((item) => WORDS[item]))}.`;

/** What Waybi itself leaves out. With a picture in, it speaks only for the rest of the report. */
export const leftOutLine = (hasPicture: boolean): { title: string; body: string } => ({
  title: hasPicture ? 'Besides your picture' : 'What stays out',
  body: 'Waybi doesn’t add where you are, where you’ve been or who is in your circles.',
});

export type SentRow = { label: string; value: string };

const PLATFORMS = { android: 'Android', ios: 'iOS', web: 'Web' } as const;
const LOCATION = { always: 'Allowed all the time', 'while-using': 'Allowed while Waybi is open', off: 'Off' } as const;
const NOT_KNOWN = 'Not known';
const either = (value: boolean | null, yes: string, no: string) => (value === null ? NOT_KNOWN : value ? yes : no);

function textSize(scale: number | null): string {
  if (scale === null) return NOT_KNOWN;
  if (scale === 1) return 'Normal';
  return `${scale > 1 ? 'Large' : 'Small'} (${scale})`;
}

/**
 * Everything in a report, a row each, in the words of **What's sent**. `npm run reports:check` fails when a detail that
 * is sent has no row here.
 */
export function sentRows(details: ReportDetails, name: string | null, hasPicture: boolean): SentRow[] {
  const { appVersion, build, phone, platform, systemVersion, windowWidth, windowHeight, theme, locationAccess } = details;
  return [
    { label: 'From', value: name ?? 'You' },
    { label: 'Your words', value: 'As you typed them' },
    { label: 'Picture', value: hasPicture ? 'Added by you' : 'None' },
    { label: 'Screen', value: details.screen },
    { label: 'Waybi', value: build === null ? appVersion : `${appVersion} (${build})` },
    { label: 'Phone', value: [phone, [PLATFORMS[platform], systemVersion].filter(Boolean).join(' ')].filter(Boolean).join(', ') },
    {
      label: 'Screen size',
      value: windowWidth === null || windowHeight === null ? NOT_KNOWN : `${Math.round(windowWidth)} × ${Math.round(windowHeight)}`,
    },
    { label: 'Text size', value: textSize(details.textScale) },
    { label: 'Colors', value: theme === null ? NOT_KNOWN : theme === 'dark' ? 'Dark' : 'Light' },
    // Never "No signal": the connection to Waybi can rest by itself on a phone with a perfect signal.
    { label: 'Connected to Waybi', value: either(details.isOnline, 'Yes', 'No') },
    { label: 'Location', value: locationAccess === null ? NOT_KNOWN : LOCATION[locationAccess] },
    { label: 'Battery saver', value: either(details.isBatterySaverOn, 'On', 'Off') },
    ...(details.errorCode === null ? [] : [{ label: 'Last error', value: details.errorCode }]),
    { label: 'Waybi’s own log', value: 'Counts and battery. No places.' },
  ];
}
