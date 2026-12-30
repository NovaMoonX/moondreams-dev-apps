// Gives Kai a sign-in on the Auth emulator, after lib/start.yaml. The seed only writes Kai's data, and the server takes
// no report about someone whose account is gone (reports about people, #1966). Kept out of the seed, so the other flows
// stay as they were. Already there from an earlier flow is fine.
const ACCOUNTS = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/moondreams-dev-apps/accounts';
const made = http.post(ACCOUNTS, {
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ localId: 'seed-kai', email: 'kai@example.com', displayName: 'Kai' }),
});
if (made.status >= 300 && !/DUPLICATE_LOCAL_ID|EMAIL_EXISTS/.test(made.body)) {
  throw new Error(`Kai's account: ${made.status} ${made.body}`);
}
