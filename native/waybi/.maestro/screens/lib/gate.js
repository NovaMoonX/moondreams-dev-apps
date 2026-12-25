// The version gate for update-required.yaml: GATE=no-link asks for a newer version with no store link, GATE=link
// with Waybi's Play link, GATE=off removes the gate so the app opens again. Written to the Firestore emulator as the
// release workflows write appConfig/waybi (src/versionGate/versionGate.ts reads it live).
/* global GATE */
const URL = 'http://127.0.0.1:8080/v1/projects/moondreams-dev-apps/databases/(default)/documents/appConfig/waybi';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
if (GATE === 'off') {
  const res = http.request(URL, { method: 'DELETE', headers: owner });
  if (res.status >= 300 && res.status !== 404) throw new Error(`gate off: ${res.status} ${res.body}`);
} else {
  const fields = { androidVersion: { stringValue: '999.0.0' }, iosVersion: { stringValue: '999.0.0' } };
  if (GATE === 'link') {
    fields.androidStoreUrl = { stringValue: 'https://play.google.com/store/apps/details?id=dev.moondreams.waybi' };
    fields.iosStoreUrl = { stringValue: 'https://apps.apple.com/app/id0000000000' };
  }
  const res = http.request(URL, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields }) });
  if (res.status >= 300) throw new Error(`gate ${GATE}: ${res.status} ${res.body}`);
}
