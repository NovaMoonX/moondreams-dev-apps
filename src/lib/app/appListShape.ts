import { readRememberedAccounts } from '@/lib/auth/rememberedAccounts';

/** How the person's app list last looked on this device, so its loading state can be drawn at the size the list will be. Counts only. */
export interface AppListShape {
  starred: number;
  others: number;
  isSignedIn: boolean;
}

const KEY = 'home:app-list-shape';
const USUAL_COUNT = 8;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 50;

export function readAppListShape(): AppListShape | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof stored !== 'object' || stored === null) return null;
    const { starred, others, isSignedIn } = stored as Partial<AppListShape>;
    return isCount(starred) && isCount(others)
      ? { starred, others, isSignedIn: isSignedIn === true }
      : null;
  } catch {
    return null;
  }
}

/** The shape to draw now: the last one while the sign-in is unknown (`null`) or still the same, else a usual list for someone signed in and none for a visitor, whom a device with no account yet is taken for. */
export function fitAppListShape(
  last: AppListShape | null,
  isSignedIn: boolean | null,
): AppListShape {
  if (
    last !== null &&
    (isSignedIn === null || last.isSignedIn === isSignedIn)
  ) {
    return last;
  }
  const isVisitor =
    isSignedIn === null ? readRememberedAccounts().length === 0 : !isSignedIn;
  return {
    starred: 0,
    others: isVisitor ? 0 : USUAL_COUNT,
    isSignedIn: isSignedIn === true,
  };
}

export function keepAppListShape(shape: AppListShape) {
  try {
    localStorage.setItem(KEY, JSON.stringify(shape));
  } catch {
    // Private browsing can refuse storage; the next loading state is then drawn at the usual size.
  }
}
