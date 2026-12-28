// The version gate for update-required.yaml: GATE=no-link asks for a newer version with no store link, GATE=link
// with Waybi's Play link, GATE=off removes the gate so the app opens again. Written to the Firestore emulator as the
// release workflows write appConfig/waybi (src/versionGate/versionGate.ts reads it live).
/* global GATE */
const URL = 'http://127.0.0.1:8080/v1/projects/moondreams-dev-apps/databases/(default)/documents/appConfig/waybi';
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
// The Firestore emulator now and then drops a write with 499 CANCELLED (fold-folded, #1917, Dec 25): try up to
// three times, and fail only if all three are refused.
const send = (method, body) => {
  let res;
  for (let i = 0; i < 3; i++) {
    res = http.request(URL, body ? { method, headers: owner, body } : { method, headers: owner });
    if (res.status < 300 || (method === 'DELETE' && res.status === 404)) return res;
    if (res.status !== 499 && res.status < 500) return res;
  }
  return res;
};
if (GATE === 'off') {
  const res = send('DELETE');
  if (res.status >= 300 && res.status !== 404) throw new Error(`gate off: ${res.status} ${res.body}`);
} else {
  const fields = { androidVersion: { stringValue: '999.0.0' }, iosVersion: { stringValue: '999.0.0' } };
  if (GATE === 'link') {
    fields.androidStoreUrl = { stringValue: 'https://play.google.com/store/apps/details?id=dev.moondreams.waybi' };
    fields.iosStoreUrl = { stringValue: 'https://apps.apple.com/app/id0000000000' };
  }
  const res = send('PATCH', JSON.stringify({ fields }));
  if (res.status >= 300) throw new Error(`gate ${GATE}: ${res.status} ${res.body}`);
}
