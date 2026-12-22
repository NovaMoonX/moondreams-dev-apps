import { memberShows } from './breakTimes';

// Whether a viewer sees someone Live (owner, Dec 21, https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313): only Live
// shows the green dot, and only while updates keep arriving (`src/data/freshness.ts` decides that part). This is the
// one place that says who is Live, so the map and a person's page agree. Pure, so a check can run it on a fixed clock.

type Member = Parameters<typeof memberShows>[0];

/**
 * Live for this viewer: a one-to-one share to the viewer that's still running, or, in the circle on show, the person at
 * Live or with a Go Live running (`memberShows` gives `live` or `goLive`, which never happens on a break or at Nothing).
 */
export function liveFor(
  member: Member | null | undefined,
  shareToViewer: { until: number } | null | undefined,
  nowMs: number,
): boolean {
  if (shareToViewer != null && shareToViewer.until > nowMs) return true;
  if (member == null) return false;
  const shows = memberShows(member, nowMs);
  return shows === 'live' || shows === 'goLive';
}
