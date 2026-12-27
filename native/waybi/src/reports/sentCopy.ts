import type { PictureShows } from './screens';

// The words that tell someone what their report gives away. They follow what is really in it: a picture of the map
// shows where people are, so the form can't also say that such things are never sent (caught in the first drawings).

const PICTURE_SHOWS: Record<PictureShows, string> = {
  where: 'It shows people and where they are.',
  places: 'It shows your places.',
  people: 'It shows your circles or the people in them.',
  code: 'It shows an invite code.',
  account: 'It shows your account details.',
  nothing: 'It shows this screen as it was.',
};

/** The line beside the picture, whether it is in the report or still waiting to be added. */
export const pictureLine = (shows: PictureShows): string => PICTURE_SHOWS[shows];

/** What Waybi itself leaves out. With a picture in, it speaks only for the rest of the report. */
export const leftOutLine = (hasPicture: boolean): { title: string; body: string } => ({
  title: hasPicture ? 'Besides your picture' : 'What stays out',
  body: 'Waybi doesn’t add where you are, where you’ve been or who is in your circles.',
});
