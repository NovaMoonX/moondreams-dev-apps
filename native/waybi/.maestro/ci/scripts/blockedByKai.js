// Kai blocks the test person, for .maestro/screens/blocked-by-someone.yaml: the block as Kai's phone writes it, with the
// grant the sharing sync takes away after it, so the pictures never wait on that. Kept here, not in screens/lib, since
// a change there runs every screens flow.
const PROJECT = 'moondreams-dev-apps';
const NS = `${PROJECT}-default-rtdb`;
const res = http.request(`http://127.0.0.1:9000/waybi.json?ns=${NS}`, {
  method: 'PATCH',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({
    [`blocks/seed-kai/${output.me}`]: { at: Date.now(), name: 'Test Person' },
    [`access/seed-kai/${output.me}`]: null,
  }),
});
if (res.status >= 300) throw new Error(`blockedByKai: ${res.status} ${res.body}`);
