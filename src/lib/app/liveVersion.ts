const FETCH_TIMEOUT_MS = 6000;

/** The version of the build the site serves right now, from the file published with it; null when it can't be read (offline, a local server). */
export const fetchLiveVersion = async () => {
  try {
    const response = await fetch('/version.json', {
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const body: unknown = response.ok ? await response.json() : null;
    const version =
      body && typeof body === 'object' && 'version' in body
        ? body.version
        : null;
    return typeof version === 'string' ? version : null;
  } catch {
    return null;
  }
};

export type VersionStatus = 'latest' | 'outdated' | 'ahead' | 'unknown';

const compareVersions = (a: string, b: string) => {
  const [pa, pb] = [a, b].map((v) => v.split('.').map((n) => Number.parseInt(n, 10) || 0));
  return [0, 1, 2].map((i) => (pa[i] ?? 0) - (pb[i] ?? 0)).find((d) => d !== 0) ?? 0;
};

/** How a running build compares to the published one; a local `dev` build counts as ahead. */
export const getVersionStatus = (current: string, latest: string | null): VersionStatus => {
  if (!latest) return 'unknown';
  if (current === 'dev') return 'ahead';
  const diff = compareVersions(current, latest);
  if (diff === 0) return 'latest';
  return diff < 0 ? 'outdated' : 'ahead';
};
