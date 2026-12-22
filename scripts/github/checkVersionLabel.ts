// The "version-label" check: needs GH_TOKEN, REPO, PR and LABELS (a JSON list of the event's label names).

import { GithubApiError, githubApi } from './retry.ts';
import { pickedVersionLabels, versionLabelVerdict } from './versionLabel.ts';

const repo = process.env.REPO ?? '';
const pr = process.env.PR ?? '';
const token = process.env.GH_TOKEN ?? '';
const payloadLabels = JSON.parse(process.env.LABELS || '[]') as string[];

interface ApiFile {
  filename: string;
  previous_filename?: string;
}

const readFiles = async (page = 1): Promise<string[]> => {
  const files = await githubApi<ApiFile[]>(
    `/repos/${repo}/pulls/${pr}/files?per_page=100&page=${page}`,
    token,
  );
  const names = files.flatMap((file) =>
    file.previous_filename
      ? [file.filename, file.previous_filename]
      : [file.filename],
  );
  return files.length < 100
    ? names
    : [...names, ...(await readFiles(page + 1))];
};

const why = (error: unknown) =>
  error instanceof GithubApiError && error.rateLimited
    ? 'GitHub rate limit'
    : String(error);

const files = await readFiles().catch((error: unknown) => {
  console.log(
    `::warning::Changed files not read (${why(error)}); going by the labels alone.`,
  );
  return null;
});

// A re-run reuses the first run's event, so a label added since is only seen by asking again.
const labels =
  pickedVersionLabels(payloadLabels) === 1
    ? payloadLabels
    : await githubApi<{ name: string }[]>(
        `/repos/${repo}/issues/${pr}/labels?per_page=100`,
        token,
      )
        .then((list) => list.map((label) => label.name))
        .catch((error: unknown) => {
          console.log(
            `::warning::Labels not read again (${why(error)}); going by the event's labels.`,
          );
          return payloadLabels;
        });

const verdict = versionLabelVerdict(files, labels);
if (verdict.pass) {
  console.log(verdict.message);
} else {
  console.log(`::error::${verdict.message}`);
  process.exitCode = 1;
}
