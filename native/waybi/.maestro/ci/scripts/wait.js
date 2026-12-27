// Maestro has no plain wait step: this waits WAIT_MS (default 4000) so the map can redraw after a spot changes.
var until = Date.now() + (typeof WAIT_MS !== 'undefined' ? Number(WAIT_MS) : 4000);
while (Date.now() < until) {
  // waiting
}
output.waited = true;
