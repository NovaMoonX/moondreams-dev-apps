import { File } from 'expo-file-system';

import { createStore, useStore } from '@/lib/valueStore';

import type { ScreenPicture } from '../../modules/waybi-picture';

import { type ReportScreen, reportScreen } from './screens';

// The report being written: the screen it is about, and the picture taken of it before the form covered it. The picture
// waits here, out of the report, until the person adds it, and is deleted with the draft.

export type ReportDraft = {
  about: ReportScreen;
  picture: ScreenPicture | null;
  isPictureIn: boolean;
  errorCode: string | null;
};

const draft = createStore<ReportDraft | null>(null);

/** For a form opened by its address, with nothing before it to picture. */
const NOTHING_KNOWN: ReportDraft = {
  about: reportScreen(['unknown']),
  picture: null,
  isPictureIn: false,
  errorCode: null,
};

export const useDraft = (): ReportDraft => useStore(draft) ?? NOTHING_KNOWN;
export const hasDraft = () => draft.get() !== null;

export function throwAwayPicture(picture: ScreenPicture | null) {
  if (picture === null) return;
  try {
    const file = new File(picture.uri);
    if (file.exists) file.delete();
  } catch (error) {
    // The next picture clears the folder, and it is in the phone's cache.
    console.warn('Waybi could not delete a picture', error);
  }
}

export function startDraft(next: Pick<ReportDraft, 'about' | 'picture' | 'errorCode'>) {
  dropDraft();
  draft.set({ ...next, isPictureIn: false });
}

export function setPictureIn(isPictureIn: boolean) {
  const now = draft.get();
  if (now?.picture) draft.set({ ...now, isPictureIn });
}

/** The picture's file has gone, so the form stops offering it. */
export function losePicture() {
  const now = draft.get();
  if (now) draft.set({ ...now, picture: null, isPictureIn: false });
}

export function dropDraft() {
  throwAwayPicture(draft.get()?.picture ?? null);
  draft.set(null);
}
