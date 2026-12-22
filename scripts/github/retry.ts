// GitHub API calls that wait out a rate limit instead of failing the run.

const TEN_MINUTES = 10 * 60_000;
const FIRST_BACKOFF = 60_000;

interface RetryOptions {
  maxWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (message: string) => void;
}

/** Whether a GitHub response is a primary or secondary rate limit. */
export const isRateLimited = (
  status: number,
  headers: Headers,
  body: string,
): boolean =>
  status === 429 ||
  (status === 403 &&
    (headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(body)));

/** How long to wait before the next try: retry-after, else until x-ratelimit-reset, else a doubling backoff from a minute. */
export const rateLimitWaitMs = (
  headers: Headers,
  attempt: number,
  nowMs: number,
): number => {
  const retryAfter = Number(headers.get('retry-after'));
  if (retryAfter > 0) return retryAfter * 1000;
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (headers.get('x-ratelimit-remaining') === '0' && reset > 0) {
    return Math.max(reset * 1000 - nowMs, 0) + 1000;
  }
  return FIRST_BACKOFF * 2 ** attempt;
};

/** Runs a fetch again while GitHub answers with a rate limit, waiting at most ten minutes in all; returns the last response. */
export const fetchWithRateLimitRetry = async (
  doFetch: () => Promise<Response>,
  {
    maxWaitMs = TEN_MINUTES,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
    log = (message) => console.log(message),
  }: RetryOptions = {},
): Promise<Response> => {
  const attempt = async (tries: number, waited: number): Promise<Response> => {
    const response = await doFetch();
    if (response.status !== 403 && response.status !== 429) return response;
    const body = await response.text();
    const replay = new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
    if (!isRateLimited(response.status, response.headers, body)) return replay;
    const wait = rateLimitWaitMs(response.headers, tries, now());
    if (waited + wait > maxWaitMs) return replay;
    log(
      `::warning::GitHub rate limit (${response.status}); trying again in ${Math.ceil(wait / 1000)}s.`,
    );
    await sleep(wait);
    return attempt(tries + 1, waited + wait);
  };
  return attempt(0, 0);
};

export class GithubApiError extends Error {
  readonly rateLimited: boolean;
  constructor(message: string, rateLimited: boolean) {
    super(message);
    this.rateLimited = rateLimited;
  }
}

/** A JSON call to api.github.com with the token, waiting out rate limits; throws GithubApiError when it still fails. */
export const githubApi = async <T>(
  path: string,
  token: string,
  init: RequestInit = {},
  options?: RetryOptions,
): Promise<T> => {
  const response = await fetchWithRateLimitRetry(
    () =>
      fetch(`https://api.github.com${path}`, {
        ...init,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...init.headers,
        },
      }),
    options,
  );
  if (!response.ok) {
    const body = await response.text();
    throw new GithubApiError(
      `${init.method ?? 'GET'} ${path}: ${response.status} ${body}`,
      isRateLimited(response.status, response.headers, body),
    );
  }
  return (await response.json()) as T;
};
