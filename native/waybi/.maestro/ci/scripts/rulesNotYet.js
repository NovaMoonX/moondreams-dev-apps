// Nobody has agreed to Waybi's rules yet, for .maestro/screens/rules.yaml, whichever flow ran before it.
const NS = 'moondreams-dev-apps-default-rtdb';
const res = http.request(`http://127.0.0.1:9000/waybi/rulesOk.json?ns=${NS}`, {
  method: 'DELETE',
  headers: { Authorization: 'Bearer owner' },
});
if (res.status >= 300) throw new Error(`rulesNotYet: ${res.status} ${res.body}`);
