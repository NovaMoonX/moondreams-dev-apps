// Puts the test person in a circle with one other person, both with a spot on the map, straight into the Firebase
// emulators (as their `owner`, which the rules let write anything), or takes it all away again with MODE=clear.
// MODE=nospot takes away only Robin Map's spot, for the pin check in map-pins.yaml.
// Run by .maestro/ci/map-theme.yaml and map-pins.yaml through Maestro's runScript, on the computer running the emulators. The sharing
// function isn't on the emulators in CI, so the access grants it would write are written here too.
var HOST = typeof FIREBASE_HOST !== 'undefined' ? FIREBASE_HOST : '127.0.0.1';
var NS = typeof RTDB_NS !== 'undefined' ? RTDB_NS : 'moondreams-dev-apps-default-rtdb';
var CIRCLE = 'ci-map-theme';
var FRIEND = 'ci-robin';

// The test person's uid: the same fake Google sign-in the app's test button makes (src/auth/signIn.ts), which the
// Auth emulator answers with the same account.
var claims = JSON.stringify({ sub: 'waybi-test-person', email: 'test.person@example.com', email_verified: true, name: 'Test Person' });
var signIn = http.post('http://' + HOST + ':9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    postBody: 'id_token=' + encodeURIComponent(claims) + '&providerId=google.com',
    requestUri: 'http://localhost',
    returnSecureToken: true,
    returnIdpCredential: true,
  }),
});
if (signIn.status !== 200) throw new Error('Auth emulator sign-in failed: ' + signIn.status + ' ' + signIn.body);
var uid = json(signIn.body).localId;

var now = Date.now();
var clear = typeof MODE !== 'undefined' && MODE === 'clear';
var grant = { via: CIRCLE, from: 0 };
var spot = function (lat, lon, ageMs) {
  return { lat: lat, lon: lon, accuracyM: 12, atMs: now - ageMs, updatedAt: now - ageMs };
};
var update = {};
if (typeof MODE !== 'undefined' && MODE === 'nospot') {
  update['waybi/live/' + FRIEND] = null;
} else {
update['waybi/circles/' + CIRCLE] = clear
  ? null
  : {
      meta: { name: 'Map check', createdBy: uid, createdAt: now - 60000 },
      members: (function () {
        var members = {};
        members[uid] = { joinedAt: now - 60000, level: 'live', name: 'Test Person' };
        members[FRIEND] = { joinedAt: now - 50000, level: 'live', name: 'Robin Map' };
        return members;
      })(),
    };
update['waybi/userCircles/' + uid + '/' + CIRCLE] = clear ? null : true;
update['waybi/userCircles/' + FRIEND] = clear ? null : (function () { var ids = {}; ids[CIRCLE] = true; return ids; })();
update['waybi/access/' + FRIEND + '/' + uid] = clear ? null : { spot: grant, places: grant };
update['waybi/access/' + uid + '/' + FRIEND] = clear ? null : { spot: grant, places: grant };
update['waybi/live/' + FRIEND] = clear ? null : spot(44.9862, -93.2551, 4 * 60000);
update['waybi/live/' + uid] = clear ? null : spot(44.9778, -93.265, 30000);
}

var write = http.request('http://' + HOST + ':9000/.json?ns=' + NS, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
  body: JSON.stringify(update),
});
if (write.status !== 200) throw new Error('Database emulator write failed: ' + write.status + ' ' + write.body);
output.mapPins = { uid: uid, cleared: clear };
