// The "Owner review" gate: a pull request passes only when Nova has answered every `(who: owner)` line on the admin dashboard.
//
//   node scripts/ownerInbox/ownerReviewRun.ts check   # PR, HEAD_SHA, GH_TOKEN, REPO: judges one PR (the required check run)
//   node scripts/ownerInbox/ownerReviewRun.ts rerun   # PR (blank: every open PR), GH_TOKEN, REPO: re-runs each PR's check on its head
//   node scripts/ownerInbox/ownerReviewRun.ts check --dry-run --from saved.json
//                                                     # judges a saved { prNumber, body, statusBody, answered, history? } with no network
//
// The check reads every version of the PR body and of each status comment (GitHub's edit history, through GraphQL), so a
// line once raised can't be reworded or deleted away: it waits until the dashboard records an answer for its newest wording.

import { appendFileSync, readFileSync } from 'node:fs';

import { STATUS_MARKER } from './inbox.ts';
import {
  OWNER_REVIEW_NAME,
  collectOwnerReview,
  fetchAnswers,
  reviewOwnerLines,
  type Answers,
  type OwnerScan,
  type Revision,
  type Source,
} from './ownerReview.ts';

const WORKFLOW_FILE = 'owner-review.yml';
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
/** The same pages of 100 comments the dashboard's server reads for the status comment (`MAX_STATUS_PAGES`). */
export const MAX_STATUS_PAGES = 5;
const MAX_EDIT_PAGES = 10;
const WAIT_STEP_MS = Number(process.env.WAIT_STEP_MS ?? 15_000);
// Inside the re-run job's 30-minute timeout, with room for the re-run call itself.
const WAIT_MAX_MS = Number(process.env.WAIT_MAX_MS ?? 25 * 60_000);
// A run GitHub has just been asked for can take a moment to be listed.
const FIND_MAX_MS = Number(process.env.FIND_MAX_MS ?? 60_000);

const args = process.argv.slice(2);
const mode = args[0];
const fromFile = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const repo = process.env.REPO ?? '';
const token = process.env.GH_TOKEN ?? '';
const apiRoot = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const answersUrl =
  process.env.OWNER_ANSWERS_URL ??
  'https://us-central1-moondreams-dev-apps.cloudfunctions.net/readOwnerReviewAnswers';

const headers = () => ({
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'X-GitHub-Api-Version': '2022-11-28',
});

const api = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`${apiRoot}${path}`, {
    ...init,
    headers: { ...headers(), ...init.headers },
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`);
  }
  return (response.status === 201 || response.status === 204
    ? null
    : await response.json()) as T;
};

const apiAll = async <T>(path: string, page = 1): Promise<T[]> => {
  const join = path.includes('?') ? '&' : '?';
  const items = await api<T[]>(`${path}${join}per_page=100&page=${page}`);
  return items.length < 100 ? items : [...items, ...(await apiAll<T>(path, page + 1))];
};

const graphql = async <T>(query: string, variables: Record<string, unknown>): Promise<T> => {
  const body = await api<{ data?: T; errors?: { message: string }[] }>('/graphql', {
    method: 'POST',
    body: JSON.stringify({ query, variables }),
  });
  if (body.errors?.length || !body.data) {
    throw new Error(`GraphQL: ${body.errors?.map((error) => error.message).join('; ') ?? 'no data'}`);
  }
  return body.data;
};

interface ApiPull {
  number: number;
  state: string;
  body: string | null;
  head: { sha: string };
}
interface ApiRun {
  id: number;
  status: string;
  head_sha: string;
  run_attempt: number;
}

interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}
interface Edit {
  editedAt: string;
  deletedAt: string | null;
  /** GitHub keeps the whole text of each version here. */
  diff: string | null;
}
interface Edits {
  pageInfo: PageInfo;
  nodes: Edit[];
}
interface GqlComment {
  id: string;
  body: string;
  authorAssociation: string;
  updatedAt: string;
}

const EDITS = 'userContentEdits(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { editedAt deletedAt diff } }';

const PULL_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) { body updatedAt ${EDITS} } }
}`;
const COMMENTS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    comments(first: 100, after: $after) { pageInfo { hasNextPage endCursor }
      nodes { id body authorAssociation updatedAt } }
  } }
}`;
const COMMENT_EDITS_QUERY = `query($id: ID!, $after: String) { node(id: $id) { ... on IssueComment { ${EDITS} } } }`;

const [owner, name] = repo.split('/');

class TooLong extends Error {}

// Every page of an edit list, past the first, up to MAX_EDIT_PAGES; more is too long to read and fails the check.
const readMoreEdits = async (
  first: Edits,
  next: (after: string) => Promise<Edits>,
  page = 1,
): Promise<Edit[]> => {
  if (!first.pageInfo.hasNextPage || first.pageInfo.endCursor === null) return first.nodes;
  if (page >= MAX_EDIT_PAGES) throw new TooLong(`more than ${MAX_EDIT_PAGES * 100} edits`);
  const more = await next(first.pageInfo.endCursor);
  return [...first.nodes, ...(await readMoreEdits(more, next, page + 1))];
};

const readComments = async (number: number, after: string | null = null, page = 1): Promise<GqlComment[]> => {
  const data = await graphql<{ repository: { pullRequest: { comments: { pageInfo: PageInfo; nodes: GqlComment[] } } } }>(
    COMMENTS_QUERY,
    { owner, name, number, after },
  );
  const { pageInfo, nodes } = data.repository.pullRequest.comments;
  if (!pageInfo.hasNextPage) return nodes;
  if (page >= MAX_STATUS_PAGES) {
    throw new TooLong(`more than ${MAX_STATUS_PAGES * 100} comments, more than the dashboard reads for its status comment`);
  }
  return [...nodes, ...(await readComments(number, pageInfo.endCursor, page + 1))];
};

const toEditRevisions = (edits: Edit[], source: Source): Revision[] =>
  edits.flatMap((edit) =>
    edit.diff === null ? [] : [{ text: edit.diff, source, at: Date.parse(edit.editedAt) || 0, isCurrent: false }],
  );

const isStatus = (text: string | null) => (text ?? '').trimStart().startsWith(STATUS_MARKER);

/** Every version of a pull request's body and of its trusted status comments; the newest status comment and the body are the current ones. */
export const readRevisions = async (number: number): Promise<{ revisions: Revision[]; notes: string[] }> => {
  const pullData = await graphql<{ repository: { pullRequest: { body: string; updatedAt: string; userContentEdits: Edits } } }>(
    PULL_QUERY,
    { owner, name, number, after: null },
  );
  const pull = pullData.repository.pullRequest;
  const bodyEdits = await readMoreEdits(pull.userContentEdits, async (after) =>
    (await graphql<{ repository: { pullRequest: { userContentEdits: Edits } } }>(PULL_QUERY, { owner, name, number, after }))
      .repository.pullRequest.userContentEdits,
  );
  // Only a trusted comment can be a status comment, so only theirs need their history read; one at a time, for the rate limits.
  const comments = (await readComments(number)).filter((comment) => TRUSTED.has(comment.authorAssociation));
  const readCommentEdits = async (id: string, after: string | null) =>
    (await graphql<{ node: { userContentEdits: Edits } }>(COMMENT_EDITS_QUERY, { id, after })).node.userContentEdits;
  const withEdits = await comments.reduce<Promise<{ comment: GqlComment; edits: Edit[] }[]>>(
    async (done, comment) => [
      ...(await done),
      { comment, edits: await readMoreEdits(await readCommentEdits(comment.id, null), (after) => readCommentEdits(comment.id, after)) },
    ],
    Promise.resolve([]),
  );
  // A comment counts as a status comment if any version of it was one, so dropping the marker hides nothing.
  const statusComments = withEdits.filter(
    ({ comment, edits }) => isStatus(comment.body) || edits.some((edit) => isStatus(edit.diff)),
  );
  const current = statusComments.filter(({ comment }) => isStatus(comment.body)).at(-1)?.comment ?? null;
  const deleted = [...bodyEdits, ...statusComments.flatMap(({ edits }) => edits)].filter(
    (edit) => edit.diff === null || edit.deletedAt !== null,
  ).length;
  return {
    revisions: [
      { text: current?.body ?? null, source: 'status', at: Infinity, isCurrent: true },
      { text: pull.body, source: 'body', at: Infinity, isCurrent: true },
      ...toEditRevisions(bodyEdits, 'body'),
      ...statusComments.flatMap(({ comment, edits }): Revision[] => [
        ...(comment === current ? [] : [{ text: comment.body, source: 'status' as const, at: Date.parse(comment.updatedAt) || 0, isCurrent: false }]),
        ...toEditRevisions(edits, 'status'),
      ]),
    ],
    notes:
      deleted === 0
        ? []
        : [`${deleted} earlier version${deleted === 1 ? ' was' : 's were'} deleted from GitHub's edit history, so ${deleted === 1 ? 'its' : 'their'} lines couldn't be read.`],
  };
};

const writeSummary = (text: string) => {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) appendFileSync(path, `${text}\n`);
};

// The required check must sit on the PR's head; a run that lands elsewhere would leave the PR without it, so say so loudly.
const warnIfNotOnHead = async (headSha: string) => {
  const runId = process.env.GITHUB_RUN_ID;
  if (!runId) return;
  const { check_runs: runs } = await api<{ check_runs: { name: string; html_url: string }[] }>(
    `/repos/${repo}/commits/${headSha}/check-runs?check_name=${encodeURIComponent(OWNER_REVIEW_NAME)}&filter=latest`,
  );
  if (!runs.some((run) => run.html_url.includes(`/runs/${runId}/`))) {
    console.log(`::warning::This run's "${OWNER_REVIEW_NAME}" check isn't on the PR's head ${headSha.slice(0, 7)}. A required check needs it there.`);
  }
};

interface Saved {
  prNumber: number;
  body: string | null;
  statusBody: string | null;
  answered: string[] | null;
  /** Earlier versions, oldest or newest in any order. */
  history?: { source: Source; text: string | null; at: number }[];
}

const toSavedScan = (saved: Saved): OwnerScan =>
  collectOwnerReview([
    { text: saved.statusBody, source: 'status', at: Infinity, isCurrent: true },
    { text: saved.body, source: 'body', at: Infinity, isCurrent: true },
    ...(saved.history ?? []).map((revision) => ({ ...revision, isCurrent: false })),
  ]);

const readLiveScan = async (prNumber: number): Promise<OwnerScan> => {
  try {
    const { revisions, notes } = await readRevisions(prNumber);
    const scan = collectOwnerReview(revisions);
    return { ...scan, notes: [...scan.notes, ...notes] };
  } catch (error) {
    // Without the history a removed line could pass unseen, so the check fails until it can read it.
    return {
      lines: [],
      problems: [`Couldn't read the PR's edit history (${error instanceof Error ? error.message.slice(0, 300) : 'unknown error'}). Re-run the check.`],
      notes: [],
    };
  }
};

const check = async () => {
  const saved = fromFile ? (JSON.parse(readFileSync(fromFile, 'utf8')) as Saved) : null;
  const prNumber = saved?.prNumber ?? Number(process.env.PR);
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new Error('Set PR to a pull request number.');
  const scan = saved ? toSavedScan(saved) : await readLiveScan(prNumber);
  const answers: Answers | null = saved
    ? saved.answered === null
      ? { ok: false, reason: 'the saved file has no answers' }
      : { ok: true, ids: new Set(saved.answered) }
    : scan.lines.length === 0
      ? null
      : await fetchAnswers(answersUrl, prNumber);
  const review = reviewOwnerLines(scan, answers);
  const report = [`### ${OWNER_REVIEW_NAME}: ${review.title}`, '', ...review.lines].join('\n');
  console.log(report);
  writeSummary(report);
  if (!saved) {
    const pull = await api<ApiPull>(`/repos/${repo}/pulls/${prNumber}`).catch(() => null);
    const head = process.env.HEAD_SHA || pull?.head.sha;
    if (head) {
      await warnIfNotOnHead(head).catch((error: Error) =>
        console.log(`::warning::Couldn't see where this check landed: ${error.message}`),
      );
    }
  }
  if (!review.isPassing) {
    console.log(`::error title=${OWNER_REVIEW_NAME}::${review.title}`);
    process.exitCode = 1;
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const newestRun = async (headSha: string) => {
  const { workflow_runs: runs } = await api<{ workflow_runs: ApiRun[] }>(
    `/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?event=pull_request_target&head_sha=${headSha}&per_page=1`,
  );
  return runs[0] ?? null;
};

/**
 * The newest check run of this workflow for the head, once it has finished: GitHub re-runs only a finished run, and one
 * still going may have read the answers before the change that woke this job. Waits up to WAIT_MAX_MS, then gives back
 * the run as it is.
 */
export const waitForRun = async (
  find: () => Promise<ApiRun | null>,
  { stepMs = WAIT_STEP_MS, maxMs = WAIT_MAX_MS, findMs = FIND_MAX_MS, now = Date.now } = {},
): Promise<ApiRun | null> => {
  const started = now();
  for (;;) {
    const run = await find();
    if (run !== null && run.status === 'completed') return run;
    const waited = now() - started;
    if ((run === null && waited >= findMs) || waited >= maxMs) return run;
    await sleep(stepMs);
  }
};

// Only a pull_request_target run puts the check on the PR's head, so a comment or the dashboard re-runs that run instead of judging here.
const rerunOne = async (prNumber: number) => {
  const pull = await api<ApiPull>(`/repos/${repo}/pulls/${prNumber}`);
  if (pull.state !== 'open') return console.log(`#${prNumber} is closed; nothing to re-run.`);
  const run = await waitForRun(() => newestRun(pull.head.sha));
  if (run === null) {
    throw new Error(`#${prNumber} has no ${OWNER_REVIEW_NAME} run for ${pull.head.sha.slice(0, 7)}, so its check can't take the change. Push to it or edit its body to start one, or run this workflow for it again.`);
  }
  if (run.status !== 'completed') {
    throw new Error(`#${prNumber}'s ${OWNER_REVIEW_NAME} run ${run.id} was still going after ${Math.round(WAIT_MAX_MS / 60_000)} minutes, so its check may not have read the change. Re-run it once it ends.`);
  }
  await api(`/repos/${repo}/actions/runs/${run.id}/rerun`, { method: 'POST' });
  console.log(`Re-ran ${OWNER_REVIEW_NAME} for #${prNumber} (run ${run.id}, attempt ${run.run_attempt + 1}).`);
};

// A PR whose check couldn't be re-run may now read wrong (an Undo left it passing), so the job fails where it shows.
const rerun = async () => {
  const named = Number(process.env.PR);
  const numbers =
    Number.isInteger(named) && named > 0
      ? [named]
      : (await apiAll<ApiPull>(`/repos/${repo}/pulls?state=open`)).map((pull) => pull.number);
  // One at a time keeps clear of GitHub's secondary rate limits.
  const failed = await numbers.reduce<Promise<number[]>>(async (done, number) => {
    const sofar = await done;
    try {
      await rerunOne(number);
      return sofar;
    } catch (error) {
      console.log(`::error title=${OWNER_REVIEW_NAME} re-run::Couldn't re-run #${number}: ${error instanceof Error ? error.message : 'unknown error'}`);
      return [...sofar, number];
    }
  }, Promise.resolve([]));
  if (failed.length > 0) {
    writeSummary(`### ${OWNER_REVIEW_NAME} re-run failed for ${failed.map((number) => `#${number}`).join(', ')}`);
    process.exitCode = 1;
  }
};

const isMain = process.argv[1]?.endsWith('ownerReviewRun.ts');
if (isMain && mode === 'check') await check();
else if (isMain && mode === 'rerun') await rerun();
else if (isMain) throw new Error('Say check or rerun.');
