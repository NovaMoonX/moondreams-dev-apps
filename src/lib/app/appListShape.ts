/** How the person's app list last looked on this device, so its loading state can be drawn at the size the list will be. Counts only. */
export interface AppListShape {
  starred: number;
  others: number;
  isSignedIn: boolean;
}

const KEY = 'home:app-list-shape';
const FIRST_VISIT: AppListShape = { starred: 0, others: 8, isSignedIn: false };

const isCount = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 50;

export function readAppListShape(): AppListShape {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof stored !== 'object' || stored === null) return FIRST_VISIT;
    const { starred, others, isSignedIn } = stored as Partial<AppListShape>;
    return isCount(starred) && isCount(others)
      ? { starred, others, isSignedIn: isSignedIn === true }
      : FIRST_VISIT;
  } catch {
    return FIRST_VISIT;
  }
}

export function keepAppListShape(shape: AppListShape) {
  try {
    localStorage.setItem(KEY, JSON.stringify(shape));
  } catch {
    // Private browsing can refuse storage; the next loading state is then drawn at its first-visit size.
  }
}
