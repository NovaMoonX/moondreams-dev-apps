// A picture of Waybi's own screen as it is right now, for a problem report (src/reports/openReport.ts). It stays in the
// phone's cache; nothing leaves the phone unless the person adds it to a report.
import { requireOptionalNativeModule } from 'expo';

export type ScreenPicture = { uri: string; width: number; height: number };

const native = requireOptionalNativeModule<{ take(longSide: number): Promise<ScreenPicture | null> }>('WaybiPicture');

/** Pixels on the picture's long side: small text stays readable, and it fits the server's limit. */
const LONG_SIDE = 1600;

/** The screen as a JPEG file, or null where it can't be taken (Android 7, or a build without the module). */
export const takeScreenPicture = async (): Promise<ScreenPicture | null> => (native ? native.take(LONG_SIDE) : null);
