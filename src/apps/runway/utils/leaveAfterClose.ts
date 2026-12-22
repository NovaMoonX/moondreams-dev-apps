const SETTLED_MS = 80;
const LONGEST_MS = 400;

/** Each subview or sheet that unmounts steps its own history entry back, which would undo a URL change made first; this waits until the last of those steps is done. */
export function leaveAfterSubviewCloses(go: () => void) {
  const state: { timer: number } = { timer: 0 };
  const run = () => {
    window.removeEventListener('popstate', wait);
    go();
  };
  const wait = () => {
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(run, SETTLED_MS);
  };
  window.addEventListener('popstate', wait);
  state.timer = window.setTimeout(run, LONGEST_MS);
}
