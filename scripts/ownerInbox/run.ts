// Rebuilds the "📥 Owner inbox" issue from every open PR's 📋 Status comment.
//
//   node scripts/ownerInbox/run.ts                 # needs GH_TOKEN and REPO (owner/name)
//   node scripts/ownerInbox/run.ts --dry-run       # prints the body instead of writing it
//   node scripts/ownerInbox/run.ts --from prs.json # builds from saved PRs with their raw status
//                                                  # comments (implies --dry-run)

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import {
  INBOX_MARKER,
  STATUS_MARKER,
  buildInbox,
  canReuseCi,
  findSessionLink,
  keepOwnerTicks,
  parseGallery,
  parseStatus,
  summarizeCi,
  toMergedPr,
  type CheckRun,
  type CiState,
  type InboxPr,
  type MergedPr,
} from './inbox.ts';

const INBOX_LABEL = 'owner-inbox';
const INBOX_TITLE = '📥 Owner inbox';
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const args = process.argv.slice(2);
const fromFile = args.includes('--from')
  ? args[args.indexOf('--from') + 1]
  : null;
const isDryRun = args.includes('--dry-run') || fromFile !== null;
const repo = process.env.REPO ?? '';
const token = process.env.GH_TOKEN ?? '';

// What the last run read for each PR, kept by actions/cache between runs (OWNER_INBOX_CACHE). Every run used to read
// all ~140 open PRs (their comments and their checks), about 300 reads a run, and the inbox alone used up the repo's
// 1,000 reads an hour (Dec 24, 21:01 UTC: owner-inbox and other checks failing with "API rate limit exceeded for
// installation"). GitHub doesn't answer "not modified" across Actions tokens, so the saving comes from skipping what
// can't have changed: a PR's comments are read again only when the PR's updated_at moved (a new or edited comment
// moves it), and its checks only when its head commit changed, they weren't green yet, a check just finished on that
// commit, or they were last read over an hour ago (canReuseCi).
interface CachedPr {
  updatedAt: string;
  sha: string;
  ci: CiState;
  /** When the checks were last read, so green ones are read again within the hour (canReuseCi). */
  checkedAt?: string;
  status: { body: string; updated_at: string } | null;
}
const cachePath = process.env.OWNER_INBOX_CACHE ?? '';
const loadCache = (): Record<string, CachedPr> => {
  if (!cachePath || !existsSync(cachePath)) return {};
  try {
    return JSON.parse(readFileSync(cachePath, 'utf8')) as Record<string, CachedPr>;
  } catch {
    return {};
  }
};
const lastRun = loadCache();
const thisRun: Record<string, CachedPr> = {};
let reads = 0;
let reused = 0;
let finished = false;
/**
 * A run that finished keeps only the PRs it saw, so closed PRs drop out; a run that stopped early keeps the earlier
 * ones too, so the next run still has them.
 */
process.on('exit', () => {
  if (cachePath) writeFileSync(cachePath, JSON.stringify(finished ? thisRun : { ...lastRun, ...thisRun }));
  console.log(`GitHub reads: ${reads}. Reads skipped because nothing had changed: ${reused}.`);
});

const api = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  if ((init.method ?? 'GET') === 'GET') reads += 1;
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new Error(
      `${init.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
};

/** Every page of a list endpoint, 100 at a time. */
const apiAll = async <T>(path: string, page = 1): Promise<T[]> => {
  const join = path.includes('?') ? '&' : '?';
  const items = await api<T[]>(`${path}${join}per_page=100&page=${page}`);
  return items.length < 100
    ? items
    : [...items, ...(await apiAll<T>(path, page + 1))];
};

interface ApiPull {
  number: number;
  title: string;
  html_url: string;
  body: string | null;
  draft: boolean;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  base: { ref: string };
  labels: { name: string }[];
  merged_at?: string | null;
  updated_at: string;
}
interface ApiComment {
  id: number;
  body: string;
  updated_at: string;
  author_association: string;
}
interface ApiCheckRuns {
  check_runs: CheckRun[];
}
interface ApiIssue {
  number: number;
  state: string;
  body: string | null;
  node_id: string;
  pull_request?: unknown;
}

const getCi = async (sha: string): Promise<CiState> => {
  const { check_runs: runs } = await api<ApiCheckRuns>(
    `/repos/${repo}/commits/${sha}/check-runs?per_page=100`,
  );
  return summarizeCi(runs);
};


/** The PR's newest trusted status comment, read only when the PR changed since the last run. */
const statusFor = async (pull: ApiPull, key: string) => {
  const before = lastRun[key];
  if (before && before.updatedAt === pull.updated_at) {
    reused += 1;
    return before.status;
  }
  const comments = await apiAll<ApiComment>(
    `/repos/${repo}/issues/${pull.number}/comments`,
  );
  const status = comments.findLast(
    (comment) =>
      comment.body.trimStart().startsWith(STATUS_MARKER) &&
      TRUSTED.has(comment.author_association),
  );
  return status ? { body: status.body, updated_at: status.updated_at } : null;
};

/** Commits a check just finished on: a run started by a finished check reads that commit's checks again. */
const freshShas = (): Set<string> => {
  const path = process.env.GITHUB_EVENT_PATH;
  if (process.env.GITHUB_EVENT_NAME !== 'workflow_run' || !path || !existsSync(path)) return new Set();
  try {
    const sha = (JSON.parse(readFileSync(path, 'utf8')) as { workflow_run?: { head_sha?: string } }).workflow_run?.head_sha;
    return new Set(sha ? [sha] : []);
  } catch {
    return new Set();
  }
};
const fresh = freshShas();

/** The head commit's checks, unless the last run's green on the same commit can stand (canReuseCi). */
const ciFor = async (pull: ApiPull, key: string): Promise<{ ci: CiState; checkedAt: string }> => {
  const before = lastRun[key];
  if (before && canReuseCi(before, pull.head.sha, Date.now(), fresh)) {
    reused += 1;
    return { ci: before.ci, checkedAt: before.checkedAt ?? new Date().toISOString() };
  }
  return { ci: await getCi(pull.head.sha), checkedAt: new Date().toISOString() };
};

const readPr = async (pull: ApiPull): Promise<InboxPr> => {
  const key = `open:${pull.number}`;
  const status = await statusFor(pull, key);
  const { ci, checkedAt } = await ciFor(pull, key);
  thisRun[key] = { updatedAt: pull.updated_at, sha: pull.head.sha, ci, checkedAt, status };
  return {
    number: pull.number,
    title: pull.title,
    url: pull.html_url,
    head: pull.head.ref,
    base: pull.base.ref,
    isDraft: pull.draft,
    labels: pull.labels.map((label) => label.name),
    ci,
    bodySessionUrl: findSessionLink(pull.body),
    status: status ? parseStatus(status.body, status.updated_at) : null,
    gallery: parseGallery(pull.body),
  };
};

const readOpenPrs = async (): Promise<InboxPr[]> => {
  const pulls = await apiAll<ApiPull>(`/repos/${repo}/pulls?state=open`);
  const own = pulls.filter((pull) => pull.head.repo?.full_name === repo);
  // One PR at a time keeps clear of GitHub's secondary rate limits.
  return own.reduce<Promise<InboxPr[]>>(
    async (done, pull) => [...(await done), await readPr(pull)],
    Promise.resolve([]),
  );
};

const writeInbox = async (body: string) => {
  const issues = await apiAll<ApiIssue>(
    `/repos/${repo}/issues?state=all&labels=${INBOX_LABEL}`,
  );
  const found = issues.find(
    (issue) => !issue.pull_request && issue.body?.includes(INBOX_MARKER),
  );
  if (found) {
    if (found.body === body && found.state === 'open')
      return console.log(`#${found.number} is already current`);
    await api(`/repos/${repo}/issues/${found.number}`, {
      method: 'PATCH',
      body: JSON.stringify({ body, state: 'open' }),
    });
    return console.log(`Updated #${found.number}`);
  }
  await api(`/repos/${repo}/labels`, {
    method: 'POST',
    body: JSON.stringify({
      name: INBOX_LABEL,
      color: '1D76DB',
      description: 'The owner inbox, rebuilt by a workflow',
    }),
  }).catch(() => undefined);
  const created = await api<ApiIssue>(`/repos/${repo}/issues`, {
    method: 'POST',
    body: JSON.stringify({ title: INBOX_TITLE, body, labels: [INBOX_LABEL] }),
  });
  // Pinning needs GraphQL and a token allowed to pin; an unpinned inbox still works.
  const pinned = await api<{ errors?: { message: string }[] }>('/graphql', {
    method: 'POST',
    body: JSON.stringify({
      query:
        'mutation($id: ID!) { pinIssue(input: { issueId: $id }) { issue { number } } }',
      variables: { id: created.node_id },
    }),
  }).catch((error: Error) => ({ errors: [{ message: error.message }] }));
  if (pinned.errors?.length) {
    console.log(
      `::warning::Couldn't pin #${created.number}, pin it by hand: ${pinned.errors[0].message}`,
    );
  }
  console.log(`Created #${created.number}`);
};

type SavedPr = Omit<InboxPr, 'status' | 'gallery'> & {
  body?: string | null;
  statusBody: string | null;
  statusUpdatedAt: string;
};

const readSaved = (path: string): InboxPr[] =>
  (JSON.parse(readFileSync(path, 'utf8')) as SavedPr[]).map(
    ({ body, statusBody, statusUpdatedAt, ...pr }) => ({
      ...pr,
      gallery: parseGallery(body ?? null),
      status: statusBody ? parseStatus(statusBody, statusUpdatedAt) : null,
    }),
  );

const MERGED_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const MERGED_READ_MAX = 20;

const readMergedPrs = async (): Promise<MergedPr[]> => {
  const pulls = await api<ApiPull[]>(
    `/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=50`,
  );
  const since = Date.now() - MERGED_KEEP_MS;
  // Newest first, so the receiving size budget keeps the newest PRs' lists.
  const recent = pulls
    .flatMap((pull) =>
      pull.merged_at && Date.parse(pull.merged_at) >= since
        ? [{ ...pull, merged_at: pull.merged_at }]
        : [],
    )
    .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))
    // Every status edit runs this, so comment reads stay well under the token's hourly budget.
    .slice(0, MERGED_READ_MAX);
  // One PR at a time, like the open ones; a PR with no session has no one to read its lists, and a failed read leaves only that PR's lists empty.
  return recent.reduce<Promise<MergedPr[]>>(async (done, pull) => {
    const status = findSessionLink(pull.body)
      ? await statusFor(pull, `merged:${pull.number}`).then((found) => {
          thisRun[`merged:${pull.number}`] = { updatedAt: pull.updated_at, sha: pull.head.sha, ci: 'none', status: found };
          return found;
        }).catch((error: Error) => {
          console.log(
            `::warning::Status of merged #${pull.number} not read: ${error.message}`,
          );
          return null;
        })
      : null;
    return [...(await done), toMergedPr(pull, status)];
  }, Promise.resolve([]));
};

interface CommentEvent {
  action?: string;
  comment?: ApiComment & { author_association: string };
  changes?: { body?: { from?: string } };
}

// A session rewriting its status comment can drop the owner's ticks; the edit's previous body says which they were.
const restoreOwnerTicks = async () => {
  const path = process.env.GITHUB_EVENT_PATH;
  if (process.env.GITHUB_EVENT_NAME !== 'issue_comment' || !path) return;
  const event = JSON.parse(readFileSync(path, 'utf8')) as CommentEvent;
  const before = event.changes?.body?.from;
  const comment = event.comment;
  if (event.action !== 'edited' || !before || !comment) return;
  if (!TRUSTED.has(comment.author_association)) return;
  if (!comment.body.trimStart().startsWith(STATUS_MARKER)) return;
  // The run can start minutes after its event, so it works on the comment as it is now, never the event's copy.
  const live = await api<ApiComment>(`/repos/${repo}/issues/comments/${comment.id}`);
  const kept = keepOwnerTicks(before, live.body);
  if (kept === live.body) return;
  await api(`/repos/${repo}/issues/comments/${comment.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ body: kept }),
  });
  console.log(`Ticked the owner's boxes again on comment ${comment.id}`);
};

if (!isDryRun) {
  await restoreOwnerTicks().catch((error: Error) =>
    console.log(`::warning::Couldn't keep the owner's ticks: ${error.message}`),
  );
}
const prs = fromFile ? readSaved(fromFile) : await readOpenPrs();
const body = buildInbox(prs, new Date().toISOString());
const pipelineKey = process.env.PIPELINE_KEY ?? '';
const pipelineUrl =
  process.env.PIPELINE_URL ??
  'https://us-central1-moondreams-dev-apps.cloudfunctions.net/recordPipelineEvent';

/** Undoes `toPlain`'s escaping, which the issue needs and the dashboard (React escapes for itself) doesn't. */
const fromPlain = (text: string) =>
  text
    .replace(/@\u200b/g, '@')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const toPipelinePr = (pr: InboxPr): InboxPr => ({
  ...pr,
  title: fromPlain(pr.title),
  status: pr.status && {
    ...pr.status,
    sessionTitle: pr.status.sessionTitle && fromPlain(pr.status.sessionTitle),
    state: pr.status.state && fromPlain(pr.status.state),
    ownerItems: pr.status.ownerItems.map((item) => ({
      text: fromPlain(item.text),
      options: item.options.map((option) => ({
        ...option,
        label: fromPlain(option.label),
      })),
      isMulti: item.isMulti,
      isTask: item.isTask,
      settled: item.settled,
    })),
    mustDo: pr.status.mustDo && pr.status.mustDo.map(fromPlain),
    goodToKnow: pr.status.goodToKnow.map(fromPlain),
    decisions: pr.status.decisions.map(fromPlain),
    followUps: pr.status.followUps.map(fromPlain),
  },
  gallery: pr.gallery.map((step) => ({
    ...step,
    label: fromPlain(step.label),
    note: step.note && fromPlain(step.note),
  })),
});

const reportToPipeline = async (list: InboxPr[], merged: MergedPr[]) => {
  const response = await fetch(pipelineUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: {
        key: pipelineKey,
        kind: 'inbox',
        prs: list.map(toPipelinePr),
        merged: merged.map((pr) => ({
          ...pr,
          title: pr.title && fromPlain(pr.title),
          decisions: pr.decisions.map(fromPlain),
          followUps: pr.followUps.map(fromPlain),
        })),
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
};

if (isDryRun) {
  console.log(body);
} else {
  await writeInbox(body);
  if (pipelineKey) {
    const merged = await readMergedPrs().catch((error: Error) => {
      console.log(`::warning::Merged PRs not read: ${error.message}`);
      return [];
    });
    await reportToPipeline(prs, merged).catch((error: Error) =>
      console.log(`::warning::Pipeline view not updated: ${error.message}`),
    );
  }
}
finished = true;
