// Finds where Waybi keeps one person's own records, from the rules files, so check:waybi-deletion can fail when the
// deletion job's lists miss one. Kept apart from the check so a fixture can be read the same way as the real files.

type RuleNode = { [key: string]: RuleNode | string | boolean };

const escape = (text: string) => text.replace(/[$]/g, '\\$');

/** Whether a rule subtree compares this `$`-variable to the signed-in person's id. */
function comparesToAuth(subtree: unknown, variable: string) {
  const text = JSON.stringify(subtree);
  const v = escape(variable);
  return new RegExp(
    `auth\\.uid\\s*[!=]==?\\s*${v}\\b|${v}\\s*[!=]==?\\s*auth\\.uid`,
  ).test(text);
}

/** Every `waybi/<node>` whose first child is a `$`-variable the rules compare to auth.uid, sorted. */
export function personNodesInDatabaseRules(rules: unknown): string[] {
  const waybi = (rules as { rules?: { waybi?: RuleNode } }).rules?.waybi ?? {};
  return Object.entries(waybi)
    .filter(
      ([node, child]) => !node.startsWith('.') && typeof child === 'object',
    )
    .filter(([, child]) =>
      Object.entries(child as RuleNode).some(
        ([key, subtree]) => key.startsWith('$') && comparesToAuth(subtree, key),
      ),
    )
    .map(([node]) => node)
    .sort();
}

/** Every Firestore collection matched as `/apps/waybi/<collection>/{uid}` or `/apps/{appId}/<collection>/{uid}`. */
export function personCollectionsInFirestoreRules(rules: string): string[] {
  const found = [
    ...rules.matchAll(/match\s+\/apps\/(?:waybi|\{appId\})\/(\w+)\/\{uid\}/g),
  ].map((match) => match[1]);
  return [...new Set(found)].sort();
}

/** What the rules key by the person that the lists don't name. */
export const missing = (found: string[], listed: readonly string[]) =>
  found.filter((name) => !listed.includes(name));

/**
 * Every `waybi/<node>` a source file names as a path (`waybi/breaks/${uid}`, `'/waybi/alertsFor/{viewer}'`), sorted.
 * Catches a node the rules leave Admin-only (`.read: false`), which the rules scan can't see as the person's.
 */
export function waybiNodesInCode(source: string): string[] {
  const found = [
    ...source.matchAll(/['"`]\/?waybi\/([A-Za-z][A-Za-z0-9]*)\b/g),
  ].map((match) => match[1]);
  return [...new Set(found)].sort();
}
