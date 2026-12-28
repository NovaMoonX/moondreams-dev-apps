import { cn } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { CirclePicture } from '@/circles/CirclePicture';
import { useMyBadge } from '@/circles/MyLevelBadge';
import { breakIsOpenEnded, memberShows } from '@/data/breakTimes';
import { peopleLine } from '@/data/circles';
import type { LivePause } from '@/live/liveDot';

import { shortClock } from './clock';
import { Row, RowLine } from './parts';
import { seesNow } from './seesNow';
import type { MyCircle } from './useSharing';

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
  const name = circle.meta?.name ?? ' ';
  const me = circle.members?.find((member) => member.uid === uid) ?? null;
  const mine = useMyBadge({ uid, cid: circle.cid, name, me, nowMs, pause, noSignal });
  const people = circle.members ? peopleLine(circle.members, uid) : null;
  const shows = me ? memberShows(me, nowMs) : null;
  const sees =
    mine && me && shows
      ? seesNow({
          badge: mine.badge,
          shows,
          breakEnds:
            me.breakUntil === null || breakIsOpenEnded(me.breakUntil) ? null : shortClock(me.breakUntil, nowMs),
          liveEnds: me.goLive && me.level !== 'stream' ? shortClock(me.goLive.until, nowMs) : null,
        })
      : null;
  return (
    <Row
      testID={`sharing-circle-${circle.cid}`}
      mark={<CirclePicture cid={circle.cid} name={circle.meta?.name ?? null} size={44} />}
      title={name}
      isName
      spoken={[name, sees ? (sees === mine?.badge.word ? mine.spoken : `Your sharing: ${sees}.`) : null, people]
        .filter(Boolean)
        .map((part) => `${part}`.replace(/\.?$/, '.'))
        .join(' ')}
      onPress={() => router.push({ pathname: '/circles/[cid]', params: { cid: circle.cid } })}
    >
      {sees === null || !mine ? (
        <RowLine>{people ?? ' '}</RowLine>
      ) : (
        <View className='flex-row'>
          {mine.badge.tone === 'plain' ? null : (
            <View className='h-5 justify-center pr-1.5'>
              <View className={cn('size-2 rounded-full', mine.badge.tone === 'live' ? 'bg-live' : 'bg-stale')} />
            </View>
          )}
          <Text className='text-muted-foreground min-w-0 shrink font-sans text-sm'>
            <Text
              className={cn(
                'font-sans-extrabold',
                mine.badge.tone === 'live'
                  ? 'text-live'
                  : mine.badge.tone === 'attention'
                    ? 'text-stale'
                    : shows === 'onBreak' || shows === 'nothing'
                      ? 'text-muted-foreground'
                      : 'text-primary',
              )}
            >
              {sees}
            </Text>
            {people ? ` · ${together(people)}` : ''}
          </Text>
        </View>
      )}
    </Row>
  );
}
