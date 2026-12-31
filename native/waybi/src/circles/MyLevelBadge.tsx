import { cn } from '@moondreams/native-ui';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { memberShows } from '@/data/breakTimes';
import { LEVEL_CHOICES } from '@/data/circles';
import { useStillOnServer } from '@/data/pendingChoices';
import type { CircleMember, SharingLevel } from '@/data/sharing';
import { requiredMissing, usePermissions } from '@/lib/permissions';
import type { LivePause } from '@/live/liveDot';
import { BreakIcon } from '@/ui/BreakIcon';

import { type MyBadge, myBadge, shareBadge } from './myBadge';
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
  /** Why this phone's Live isn't at full pace (`watchMyLivePause`); undefined until it is read. */
  pause: LivePause | null | undefined;
  noSignal: boolean;
};

/**
 * What a circle sees of the signed-in person now (src/circles/myBadge.ts): the badge, and the words a screen reader
 * says for it, with the record the circle has (`sees`), for its end times. Null until what it depends on is read, so a badge never shows a guess.
 */
export function useMyBadge({
  uid,
  cid,
  name,
  me,
  nowMs,
  pause,
  noSignal,
}: Mine): { badge: MyBadge; spoken: string; sees: CircleMember } | null {
  const notSent = useNotSentShown(uid, cid);
  const server = useStillOnServer(uid, cid, me);
  const permissions = usePermissions();
  if (me === null || permissions === null) return null;
  // The phone's own copy already holds a change that hasn't been sent; the circle has what the server has.
  const sees = { ...me, ...server };
  const badge = myBadge({
    shows: memberShows(sees, nowMs),
    words: WORDS,
    notSent,
    missing: requiredMissing(permissions),
    pause,
    noSignal,
  });
  if (badge === null) return null;
  return {
    badge,
    sees,
    spoken: notSent ? notSentLine(name, stillSees(server ?? me, nowMs)) : `Your sharing: ${badge.word}.`,
  };
}

/** What one person you share with for a while sees now. Null until what it depends on is read, as `useMyBadge`. */
export function useMyShareBadge({ pause, noSignal }: Pick<Mine, 'pause' | 'noSignal'>): MyBadge | null {
  const permissions = usePermissions();
  if (permissions === null) return null;
  return shareBadge({ words: WORDS, missing: requiredMissing(permissions), pause, noSignal });
}

/**
 * `onTint` for a badge on a tinted row, where the usual fill would disappear. `maxScale` where the badge shares one line
 * with a name: its words stop growing there and are never cut short, so the name gives way instead.
 */
export function MyLevelBadge({
  badge,
  onTint = false,
  maxScale,
}: {
  badge: MyBadge;
  onTint?: boolean;
  maxScale?: number;
}) {
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  return (
    <View
      testID='my-level-badge'
      className={cn(
        'flex-row items-center gap-1.5 rounded-full px-2 py-0.5',
        maxScale === undefined ? 'shrink' : 'shrink-0',
        onTint ? 'bg-popover' : 'bg-secondary',
      )}
    >
      {badge.tone === 'plain' ? null : badge.tone === 'break' ? (
        <BreakIcon size={14} color={ink} strokeWidth={2.2} />
      ) : (
        <View className={cn('h-2 w-2 rounded-full', badge.tone === 'live' ? 'bg-live' : 'bg-stale')} />
      )}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={maxScale}
        className='font-sans-extrabold text-secondary-foreground shrink text-[12px]'
      >
        {badge.word}
      </Text>
    </View>
  );
}
