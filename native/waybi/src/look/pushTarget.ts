// Where a tap on a Waybi notification goes (owner, Dec 23: every notification opens what it's about). Pure, so
// `npm run look:check` runs it.
// - Look now (`/look/...`): its own screen.
// - A check-in reply or a place alert (`/person/{uid}`): the map, centred on that person with the list showing them,
//   until their page lands with #1722 and takes over.
// - A problem report's news (`/reports/{number}`): that report's own page (#1956).
// - A check-in ask (`/check-in/{uid}`): its answer screen (#1808).
// - An ask to see your day (`/day-ask/{uid}`): its answer screen.
// Reports and check-in asks are opened by src/reports/useReportNews.ts, so useLookPushes leaves those two to it and a
// tap never opens two screens.

export type PushTarget = string | { pathname: '/(tabs)/map'; params: { focus: string } } | null;

const ID = '[A-Za-z0-9_-]{1,128}';

export function pushTarget(path: unknown): PushTarget {
  if (typeof path !== 'string') return null;
  if (new RegExp(`^/look/(from/)?${ID}$`).test(path)) return path;
  if (new RegExp(`^/reports/${ID}$`).test(path)) return path;
  if (new RegExp(`^/(?:check-in|day-ask)/${ID}$`).test(path)) return path;
  const person = new RegExp(`^/person/(${ID})$`).exec(path);
  if (person) return { pathname: '/(tabs)/map', params: { focus: person[1] } };
  return null;
}
