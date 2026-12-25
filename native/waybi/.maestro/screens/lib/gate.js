// The version gate for the update-required screens flow (#1671): GATE 'on' asks this phone for a version above any
// build (appConfig/waybi.androidVersion 99.0.0), so the app shows Time for an update; GATE 'off' deletes the doc
// again, so the flows after it open the app as usual. The app reads appConfig/waybi live, so no restart is needed.
/* global GATE */
const DOC =
  'http://127.0.0.1:8080/v1/projects/moondreams-dev-apps/databases/(default)/documents/appConfig/waybi';
const owner = {
  Authorization: 'Bearer owner',
  'Content-Type': 'application/json',
};

const on = typeof GATE === 'undefined' || GATE !== 'off';
const res = on
  ? http.request(`${DOC}?updateMask.fieldPaths=androidVersion`, {
      method: 'PATCH',
      headers: owner,
      body: JSON.stringify({
        fields: { androidVersion: { stringValue: '99.0.0' } },
      }),
    })
  : http.request(DOC, { method: 'DELETE', headers: owner });
if (res.status >= 300)
  throw new Error(`gate ${on ? 'on' : 'off'}: ${res.status} ${res.body}`);
