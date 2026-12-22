// The "Owner review" gate: a pull request passes only when Nova has answered every `(who: owner)` line on the admin dashboard.
//
//   node scripts/ownerInbox/ownerReviewRun.ts check   # PR, HEAD_SHA, GH_TOKEN, REPO: judges one PR (the required check run)
//   node scripts/ownerInbox/ownerReviewRun.ts rerun   # PR (blank: every open PR), GH_TOKEN, REPO: re-runs each PR's check on its head
//   node scripts/ownerInbox/ownerReviewRun.ts check --dry-run --from saved.json
//                                                     # judges a saved { prNumber, body, statusBody, answered } with no network

import { appendFileSync, readFileSync } from 'node:fs';

import { STATUS_MARKER } from './inbox.ts';
import {
  OWNER_REVIEW_NAME,
  collectOwnerLines,
  fetchAnswers,
  reviewOwnerLines,
  type Answers,
} from './ownerReview.ts';

const WORKFLOW_FILE = 'owner-review.yml';
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const WAIT_STEP_MS = 10_000;
const WAIT_MAX_STEPS = 18;

const args = process.argv.slice(2);
const mode = args[0];
const fromFile = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const repo = process.env.REPO ?? '';
const token = process.env.GH_TOKEN ?? '';
const answersUrl =
  process.env.OWNER_ANSWERS_URL ??
  'https://us-central1-moondreams-dev-apps.cloudfunctions.net/readOwnerReviewAnswers';

const api = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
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

interface ApiPull {
  number: number;
  state: string;
  body: string | null;
  head: { sha: string };
}
interface ApiComment {
  body: string;
  author_association: string;
}
interface ApiRun {
  id: number;
  status: string;
  head_sha: string;
  run_attempt: number;
}

const readStatusBody = async (number: number) =>
  (await apiAll<ApiComment>(`/repos/${repo}/issues/${number}/comments`)).findLast(
    (comment) =>
      comment.body.trimStart().startsWith(STATUS_MARKER) &&
      TRUSTED.has(comment.author_association),
  )?.body ?? null;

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

const check = async () => {
  const saved = fromFile
    ? (JSON.parse(readFileSync(fromFile, 'utf8')) as {
        prNumber: number;
        body: string | null;
        statusBody: string | null;
        answered: string[] | null;
      })
    : null;
  const prNumber = saved?.prNumber ?? Number(process.env.PR);
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new Error('Set PR to a pull request number.');
  const pull = saved ? null : await api<ApiPull>(`/repos/${repo}/pulls/${prNumber}`);
  const body = saved ? saved.body : (pull?.body ?? null);
  const statusBody = saved ? saved.statusBody : await readStatusBody(prNumber);
  const lines = collectOwnerLines(statusBody, body);
  const answers: Answers | null = saved
    ? saved.answered === null
      ? { ok: false, reason: 'the saved file has no answers' }
      : { ok: true, ids: new Set(saved.answered) }
    : lines.length === 0
      ? null
      : await fetchAnswers(answersUrl, prNumber);
  const review = reviewOwnerLines(lines, answers);
  const report = [`### ${OWNER_REVIEW_NAME}: ${review.title}`, '', ...review.lines].join('\n');
  console.log(report);
  writeSummary(report);
  if (pull) {
    await warnIfNotOnHead(process.env.HEAD_SHA || pull.head.sha).catch((error: Error) =>
      console.log(`::warning::Couldn't see where this check landed: ${error.message}`),
    );
  }
  if (!review.isPassing) {
    console.log(`::error title=${OWNER_REVIEW_NAME}::${review.title}`);
    process.exitCode = 1;
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The newest check run of this workflow for the head, once it has finished: a re-run can only start then. */
const waitForRun = async (headSha: string, step = 0): Promise<ApiRun | null> => {
  const { workflow_runs: runs } = await api<{ workflow_runs: ApiRun[] }>(
    `/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?event=pull_request_target&head_sha=${headSha}&per_page=1`,
  );
  const [run] = runs;
  if (!run || run.status === 'completed') return run ?? null;
  if (step >= WAIT_MAX_STEPS) return run;
  await sleep(WAIT_STEP_MS);
  return waitForRun(headSha, step + 1);
};

// Only a pull_request_target run puts the check on the PR's head, so a comment or the dashboard re-runs that run instead of judging here.
const rerunOne = async (prNumber: number) => {
  const pull = await api<ApiPull>(`/repos/${repo}/pulls/${prNumber}`);
  if (pull.state !== 'open') return console.log(`#${prNumber} is closed; nothing to re-run.`);
  const run = await waitForRun(pull.head.sha);
  if (run === null) {
    return console.log(`::notice::#${prNumber} has no ${OWNER_REVIEW_NAME} run for ${pull.head.sha.slice(0, 7)} yet. Its next push or edit starts one.`);
  }
  if (run.status !== 'completed') {
    return console.log(`::warning::#${prNumber}'s ${OWNER_REVIEW_NAME} run ${run.id} is still going after three minutes; re-run it once it ends.`);
  }
  await api(`/repos/${repo}/actions/runs/${run.id}/rerun`, { method: 'POST' });
  console.log(`Re-ran ${OWNER_REVIEW_NAME} for #${prNumber} (run ${run.id}, attempt ${run.run_attempt + 1}).`);
};

const rerun = async () => {
  const named = Number(process.env.PR);
  const numbers =
    Number.isInteger(named) && named > 0
      ? [named]
      : (await apiAll<ApiPull>(`/repos/${repo}/pulls?state=open`)).map((pull) => pull.number);
  // One at a time keeps clear of GitHub's secondary rate limits.
  await numbers.reduce<Promise<void>>(
    async (done, number) => {
      await done;
      await rerunOne(number).catch((error: Error) => {
        console.log(`::warning::Couldn't re-run #${number}: ${error.message}`);
        // A named PR's check may now be out of date (an Undo left it passing), so the run says it failed.
        if (numbers.length === 1) process.exitCode = 1;
      });
    },
    Promise.resolve(),
  );
};

if (mode === 'check') await check();
else if (mode === 'rerun') await rerun();
else throw new Error('Say check or rerun.');
