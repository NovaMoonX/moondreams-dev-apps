// Reads `firebase deploy` output for which functions it started on and which it finished (Dec 29, #2048: ten functions
// hit Google's per-minute limit, never printed a result, and the deploy still went green). Kept free of everything but
// plain strings so `npm run check:fb-deploy-output` runs it with no packages.

const STARTED = /(?:updating|creating) Node\.js \d+ \([^)]*\) function ([A-Za-z0-9_-]+)\(([a-z0-9-]+)\)/g;
const FINISHED =
  /functions\[([A-Za-z0-9_-]+)\(([a-z0-9-]+)\)\] (?:Successful (?:update|create) operation|Skipped \(No changes detected\))/g;
// Colour codes the CLI adds around names.
const ANSI = /\x1b\[[0-9;]*m/g;

/** Functions the deploy started on but never reported as updated, created or skipped, as `name` (sorted). */
export function unfinishedFunctions(output: string): string[] {
  const text = output.replace(ANSI, '');
  const started = new Set([...text.matchAll(STARTED)].map((m) => m[1]));
  for (const m of text.matchAll(FINISHED)) started.delete(m[1]);
  return [...started].sort();
}
