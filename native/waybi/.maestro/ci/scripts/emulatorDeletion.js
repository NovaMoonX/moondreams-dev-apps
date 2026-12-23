// Maestro's script for delete-account.yaml, run on the computer beside the root's Firebase emulators. It plays the
// hourly sweep's two halves for the account that owns +1 PHONE, so the check needs no hour to pass:
// STEP=start marks the request as being deleted (its day has come and the sweep has started), as the sweep's claim
// does; STEP=finish deletes the sign-in account and the request, as the sweep's last steps do.
var project = 'moondreams-dev-apps';
var NS = typeof RTDB_NS !== 'undefined' ? RTDB_NS : 'moondreams-dev-apps-default-rtdb';
var auth = 'http://localhost:9099/identitytoolkit.googleapis.com/v1/projects/' + project;
var owner = { 'Authorization': 'Bearer owner', 'Content-Type': 'application/json' };
var request = function (uid) {
  return 'http://localhost:9000/waybi/deletions/' + uid + '.json?ns=' + NS;
};

var found = http.post(auth + '/accounts:lookup', {
  headers: owner,
  body: JSON.stringify({ phoneNumber: ['+1' + PHONE] }),
});
var users = found.status === 200 ? json(found.body).users || [] : [];
if (users.length !== 1) throw new Error('No single account for the phone: ' + found.status + ' ' + found.body);
var uid = users[0].localId;

if (STEP === 'peek') {
  // Where the request landed: the app reads the namespace above; the Functions emulator may write another.
  var here = http.get(request(uid), { headers: owner });
  var other = http.get('http://localhost:9000/waybi/deletions/' + uid + '.json?ns=' + project, { headers: owner });
  console.log('deletion request in ' + NS + ': ' + here.body + '; in ' + project + ': ' + other.body);
  output.requestSeen = here.body !== 'null';
}

if (STEP === 'start') {
  var now = Date.now();
  var marked = http.request(request(uid), {
    method: 'PATCH',
    headers: owner,
    body: JSON.stringify({ deleteAt: now - 60000, startedAt: now }),
  });
  if (marked.status !== 200) throw new Error('Could not start the deletion: ' + marked.status + ' ' + marked.body);
}

if (STEP === 'finish') {
  var gone = http.post(auth + '/accounts:delete', { headers: owner, body: JSON.stringify({ localId: uid }) });
  if (gone.status !== 200) throw new Error('Could not delete the sign-in account: ' + gone.status + ' ' + gone.body);
  var cleared = http.request(request(uid), { method: 'DELETE', headers: owner });
  if (cleared.status !== 200) throw new Error('Could not remove the request: ' + cleared.status + ' ' + cleared.body);
}
