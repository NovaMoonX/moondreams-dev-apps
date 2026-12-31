import { router } from 'expo-router';

import { CirclePicture } from '@/circles/CirclePicture';
import { useMyBadge } from '@/circles/MyLevelBadge';
import { breakIsOpenEnded, memberShows } from '@/data/breakTimes';
import { shortClock } from '@/data/clock';
import { peopleLine } from '@/data/peopleLine';
import type { LivePause } from '@/live/liveDot';

import { Row, RowLine } from './parts';
import { LIVE_UNREAD, SeesLine } from './SeesLine';
import { seesNow } from './seesNow';
import type { MyCircle } from './useSharing';

/**
 * A circle and what it sees of you now, in the same words as the badge on the map's circle button (`useMyBadge`), so the
 * two never disagree. Opens the circle's page, where the level is picked and a break is taken.
 */
export function CircleRow({
  circle,
  uid,
  nowMs,
  pause,
  noSignal,
}: {
  circle: MyCircle;
  uid: string;
  nowMs: number;
  pause: LivePause | null | undefined;
  noSignal: boolean;
}) {
  const name = circle.meta?.name ?? ' ';
  const me = circle.members?.find((member) => member.uid === uid) ?? null;
  const mine = useMyBadge({ uid, cid: circle.cid, name, me, nowMs, pause, noSignal });
  const people = circle.members ? peopleLine(circle.members, uid) : null;
  // From the record the circle has, not this phone's copy: a break picked here that hasn't been sent hasn't started.
  const shown = mine?.sees ?? me;
  const shows = shown ? memberShows(shown, nowMs) : null;
  const isLive = shows === 'live' || shows === 'goLive';
  const badge = mine?.badge ?? (isLive ? LIVE_UNREAD : null);
  const now =
    badge && shown && shows
      ? seesNow({
          badge,
          shows,
          breakEnds:
            shown.breakUntil === null || breakIsOpenEnded(shown.breakUntil)
              ? null
              : shortClock(shown.breakUntil, nowMs),
          liveEnds: shown.goLive && shown.level !== 'stream' ? shortClock(shown.goLive.until, nowMs) : null,
        })
      : null;
  const sees = now ? [now.sees, now.ends].filter(Boolean).join(' ') : null;
  return (
    <Row
      testID={`sharing-circle-${circle.cid}`}
      mark={<CirclePicture cid={circle.cid} name={circle.meta?.name ?? null} size={44} />}
      title={name}
      isName
      spoken={[name, sees ? (mine && sees === mine.badge.word ? mine.spoken : `Your sharing: ${sees}.`) : null, people]
        .filter(Boolean)
        .map((part) => `${part}`.replace(/\.?$/, '.'))
        .join(' ')}
      onPress={() => router.push({ pathname: '/circles/[cid]', params: { cid: circle.cid } })}
    >
      {now === null || !badge ? (
        <RowLine>{people ?? ' '}</RowLine>
      ) : (
        <SeesLine tone={badge.tone} {...now} isQuiet={shows === 'onBreak' || shows === 'nothing'} rest={people} />
      )}
    </Row>
  );
}
