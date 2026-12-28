// Cuts the phone off from the test servers, or brings them back (scripts/ciNetCut.sh): ACTION is "cut" or
// "restore". Airplane mode alone left the database connection open on the emulator (#1979, Dec 28), so a flow about
// having no signal cuts the network too. Fails the flow if the runner couldn't do it.
/* global ACTION */
const PORT = 8099;
const res = http.post(`http://127.0.0.1:${PORT}/${ACTION}`, { body: '' });
if (res.status !== 200) throw new Error(`couldn't ${ACTION} the phone's network: ${res.body}`);
output.network = ACTION === 'cut' ? 'cut' : 'open';
