// Three reports of the test person's own, as the server writes them (waybi/myReports), for .maestro/screens/reports.yaml:
// one with a question, one fixed in a version nobody has yet, one staying the same. output.me is from the shared seed.
const DB = 'http://127.0.0.1:9000';
const NS = 'moondreams-dev-apps-default-rtdb';
const now = Date.now();
const day = 24 * 60 * 60 * 1000;
const report = (words, daysAgo, status, answer, fixedIn) => ({
  words,
  sentAt: now - daysAgo * day,
  status,
  changedAt: now - 60 * 1000,
  fixedIn: fixedIn || null,
  messages: answer ? { a1: { from: 'waybi', at: now - 60 * 60 * 1000, text: answer } } : null,
});
const reports = {
  'WB-901': report('The map opened zoomed out to the whole state.', 3, 'question', 'Had you just switched to another circle?'),
  'WB-902': report("Kai's photo is cut off", 9, 'fixed', 'This is fixed. Get the new Waybi to see it.', '99.0.0'),
  'WB-903': report('I want the map to be green', 12, 'same', "Thanks for the idea. We're keeping these colors so people stand out on the map."),
};
const res = http.request(`${DB}/waybi/myReports/${output.me}.json?ns=${NS}`, {
  method: 'PATCH',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify(reports),
});
if (res.status >= 300) throw new Error(`seed waybi/myReports: ${res.status} ${res.body}`);
