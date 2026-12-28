// Google Play's answer to whether it has an update for this phone (#1935). Android only: on iPhone, and on a build
// without this module, there is no answer.
import { requireOptionalNativeModule } from 'expo';

export type PlayUpdate = {
  /** `available`: Play can install a newer build now. `none`: Play has nothing newer for this phone (yet). */
  availability: 'available' | 'none' | 'unknown';
  versionCode: number | null;
};

type Native = { playUpdate(): Promise<PlayUpdate> };

const native = requireOptionalNativeModule<Native>('WaybiUpdates');

/** Play's answer, or null with no module (iPhone, or an older build). Never throws. */
export async function playUpdate(): Promise<PlayUpdate | null> {
  if (!native) return null;
  try {
    return await native.playUpdate();
  } catch {
    return { availability: 'unknown', versionCode: null };
  }
}
