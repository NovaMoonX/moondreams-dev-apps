// Where a tap on a Waybi notification goes (owner, Dec 23: every notification opens what it's about). Pure, so
// `npm run look:check` runs it.
// - Look now (`/look/...`): its own screen.
// - A check-in reply or a place alert (`/person/{uid}`): the map, centred on that person with the list showing them,
//   until their page lands with #1722 and takes over.
// - A problem report's news (`/reports/{number}`): that report's own page (#1956).
// - A check-in ask (`/check-in/{uid}`): its answer screen once that's built (#1808); until then the map on the
//   person who asked, so the tap still shows who wants to hear from them.

export type PushTarget = string | { pathname: '/(tabs)/map'; params: { focus: string } } | null;

const ID = '[A-Za-z0-9_-]{1,128}';

export function pushTarget(path: unknown): PushTarget {
  if (typeof path !== 'string') return null;
  if (new RegExp(`^/look/(from/)?${ID}$`).test(path)) return path;
  if (new RegExp(`^/reports/${ID}$`).test(path)) return path;
  const person = new RegExp(`^/(?:person|check-in)/(${ID})$`).exec(path);
  if (person) return { pathname: '/(tabs)/map', params: { focus: person[1] } };
  return null;
}
