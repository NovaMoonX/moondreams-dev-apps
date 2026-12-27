// Maestro's script for sign-in-again.yaml, run on the computer beside the root's Auth emulator (localhost:9099).
// STEP=seed makes the account that owns +1 PHONE, if it isn't there yet; STEP=code puts the newest code the emulator
// "texted" to it in output.code.
var base = 'http://localhost:9099';
var project = 'moondreams-dev-apps';
var phone = '+1' + PHONE;
var owner = { headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } };

if (STEP === 'seed') {
  var made = http.post(base + '/identitytoolkit.googleapis.com/v1/projects/' + project + '/accounts', {
    headers: owner.headers,
    body: JSON.stringify({ phoneNumber: phone, displayName: 'Sam Rivera' }),
  });
  // 400 PHONE_NUMBER_EXISTS: seeded by an earlier run.
  if (made.status !== 200 && made.body.indexOf('PHONE_NUMBER_EXISTS') === -1)
    throw new Error('Could not seed the phone account: ' + made.status + ' ' + made.body);
}

if (STEP === 'code') {
  var listed = json(http.get(base + '/emulator/v1/projects/' + project + '/verificationCodes', owner).body);
  var codes = (listed.verificationCodes || []).filter(function (entry) {
    return entry.phoneNumber === phone;
  });
  if (codes.length === 0) throw new Error('The Auth emulator has no code for ' + phone);
  output.code = codes[codes.length - 1].code;
}
