// Tells the runner (scripts/ciNetCut.sh) that WHAT has cleared, so the job log shows how long after the signal came
// back it took (#1990). WHAT uses dashes for spaces.
/* global WHAT */
const res = http.post(`http://127.0.0.1:8099/cleared/${WHAT}`, { body: '' });
output.cleared = res.body;
