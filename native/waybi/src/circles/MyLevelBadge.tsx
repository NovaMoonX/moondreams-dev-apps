import { cn } from '@moondreams/native-ui';
import { Text, View } from 'react-native';

import { memberShows } from '@/data/breakTimes';
import { LEVEL_CHOICES } from '@/data/circles';
import { useStillOnServer } from '@/data/pendingChoices';
import type { CircleMember, SharingLevel } from '@/data/sharing';
import { requiredMissing, usePermissions } from '@/lib/permissions';
import type { LivePause } from '@/live/liveDot';

import { type MyBadge, myBadge } from './myBadge';
import { notSentLine, stillSees, useNotSentShown } from './NotSentYet';

const WORDS = Object.fromEntries(LEVEL_CHOICES.map(({ level, chip }) => [level, chip])) as Record<SharingLevel, string>;

type Mine = {
  uid: string;
  cid: string;
  name: string;
  /** The person's own record in the circle; null until it is read. */
  me: CircleMember | null;
  /** The server's time, so a break ends here when it ends for the circle. */
  nowMs: number;
  /** Why this phone's Live isn't at full pace (`watchMyLivePause`). */
  pause: LivePause | null;
};

/**
 * What a circle sees of the signed-in person now (src/circles/myBadge.ts): the badge, and the words a screen reader
 * says for it. Null until the person's own record is read, so a badge never shows a guess.
 */
export function useMyBadge({ uid, cid, name, me, nowMs, pause }: Mine): { badge: MyBadge; spoken: string } | null {
  const notSent = useNotSentShown(uid, cid);
  const server = useStillOnServer(uid, cid, me);
  const permissions = usePermissions();
  if (me === null) return null;
  const badge = myBadge({
    shows: memberShows(me, nowMs),
    words: WORDS,
    notSent,
    missing: permissions ? requiredMissing(permissions) : null,
    pause,
  });
  return {
    badge,
    spoken: notSent ? notSentLine(name, stillSees(server ?? me, nowMs)) : `Your sharing: ${badge.word}.`,
  };
}

/** `onTint` for a badge on a tinted row, where the usual fill would disappear. */
export function MyLevelBadge({ badge, onTint = false }: { badge: MyBadge; onTint?: boolean }) {
  return (
    <View
      testID='my-level-badge'
      className={cn(
        'shrink flex-row items-center gap-1.5 rounded-full px-2 py-0.5',
        onTint ? 'bg-popover' : 'bg-secondary',
      )}
    >
      {badge.tone === 'plain' ? null : (
        <View className={cn('h-2 w-2 rounded-full', badge.tone === 'live' ? 'bg-live' : 'bg-stale')} />
      )}
      <Text numberOfLines={1} className='font-sans-extrabold text-secondary-foreground shrink text-[12px]'>
        {badge.word}
      </Text>
    </View>
  );
}
