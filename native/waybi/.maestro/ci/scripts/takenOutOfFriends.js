// The test person is taken out of Friends by Sam, for .maestro/screens/remove-from-circle.yaml: what removeWaybiMember
// writes, with the grants the sharing sync takes away after it. Kept here, not in screens/lib, since a change there runs
// every screens flow.
const PROJECT = 'moondreams-dev-apps';
const NS = `${PROJECT}-default-rtdb`;
const res = http.request(`http://127.0.0.1:9000/waybi.json?ns=${NS}`, {
  method: 'PATCH',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({
    [`circles/seed-circle-friends/members/${output.me}`]: null,
    [`userCircles/${output.me}/seed-circle-friends`]: null,
    [`access/seed-sam/${output.me}`]: null,
    [`access/${output.me}/seed-sam`]: null,
  }),
});
if (res.status >= 300) throw new Error(`takenOutOfFriends: ${res.status} ${res.body}`);
