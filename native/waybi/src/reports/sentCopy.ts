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
