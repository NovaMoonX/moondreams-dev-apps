import { cn } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Text, useWindowDimensions, View } from 'react-native';

import { CirclePicture } from '@/circles/CirclePicture';
import type { MyBadge } from '@/circles/myBadge';
import { useMyBadge } from '@/circles/MyLevelBadge';
import { breakIsOpenEnded, memberShows } from '@/data/breakTimes';
import { LEVEL_CHOICES } from '@/data/circles';
import { peopleLine } from '@/data/peopleLine';
import type { LivePause } from '@/live/liveDot';

import { shortClock } from './clock';
import { Row, RowLine } from './parts';
import { seesNow } from './seesNow';
import type { MyCircle } from './useSharing';

/** Live whose pace hasn't been read yet, or can't be: the level's name, without the green dot that says all is well. */
const LIVE_UNREAD: MyBadge = {
  word: LEVEL_CHOICES.find(({ level }) => level === 'stream')?.chip ?? 'Live',
  tone: 'plain',
};

/** From this text size on, how many people are in it has its own line, so no dot is left hanging where a line wraps. */
const LARGE_TEXT = 1.15;

/** Keeps "5 people" together when the line wraps. */
const together = (words: string) => words.replace(/ /g, '\u00a0');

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
  const { fontScale } = useWindowDimensions();
  const name = circle.meta?.name ?? ' ';
  const me = circle.members?.find((member) => member.uid === uid) ?? null;
  const mine = useMyBadge({ uid, cid: circle.cid, name, me, nowMs, pause, noSignal });
  const people = circle.members ? peopleLine(circle.members, uid) : null;
  // From the record the circle has, not this phone's copy: a break picked here that hasn't been sent hasn't started.
  const shown = mine?.sees ?? me;
  const shows = shown ? memberShows(shown, nowMs) : null;
  const isLive = shows === 'live' || shows === 'goLive';
  const badge = mine?.badge ?? (isLive ? LIVE_UNREAD : null);
  const sees =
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
      {sees === null || !badge ? (
        <RowLine>{people ?? ' '}</RowLine>
      ) : (
        <View className='flex-row'>
          {badge.tone === 'plain' ? null : (
            <View className='h-5 justify-center pr-1.5'>
              <View className={cn('size-2 rounded-full', badge.tone === 'live' ? 'bg-live' : 'bg-stale')} />
            </View>
          )}
          <Text className='text-muted-foreground min-w-0 shrink font-sans text-sm'>
            <Text
              className={cn(
                'font-sans-extrabold',
                badge.tone === 'live'
                  ? 'text-live'
                  : badge.tone === 'attention'
                    ? 'text-stale'
                    : shows === 'onBreak' || shows === 'nothing'
                      ? 'text-muted-foreground'
                      : 'text-primary',
              )}
            >
              {sees}
            </Text>
            {people ? `${fontScale >= LARGE_TEXT ? '\n' : ' · '}${together(people)}` : ''}
          </Text>
        </View>
      )}
    </Row>
  );
}
