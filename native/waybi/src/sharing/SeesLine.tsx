import { cn } from '@moondreams/native-ui';
import { Text, useWindowDimensions, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import type { MyBadge } from '@/circles/myBadge';
import { LEVEL_CHOICES } from '@/data/circles';
import { BreakIcon } from '@/ui/BreakIcon';

import { seesLines } from './seesNow';

/** Live whose pace hasn't been read yet, or can't be: the level's name, without the green dot that says all is well. */
export const LIVE_UNREAD: MyBadge = {
  word: LEVEL_CHOICES.find(({ level }) => level === 'stream')?.chip ?? 'Live',
  tone: 'plain',
};

/** The height of a line of `text-sm`, which grows with the phone's text size, so the dot stays level with the word. */
const LINE = 20;

/** Keeps "5 people" together when the line wraps. */
const together = (words: string) => words.replace(/ /g, '\u00a0');

/**
 * What someone sees of you now, the same for a circle and for one person: the level in bold, with a dot for Live or for
 * something off and the break icon on a break, then a quieter fact ("3 people", "until 9 PM").
 */
export function SeesLine({
  tone,
  sees,
  ends,
  isQuiet = false,
  rest,
  hasOwnLine = false,
}: {
  tone: MyBadge['tone'];
  sees: string;
  /** When a timed Live ends: "until 9 PM". */
  ends?: string | null;
  /** Nothing is seen now (a break, Hidden), so the words aren't in the level's color. */
  isQuiet?: boolean;
  rest: string | null;
  /** The fact stands under the level at every text size, where beside it the two would read as one. */
  hasOwnLine?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const { level, beside, under } = seesLines({ sees, ends, rest, hasOwnLine, fontScale });
  return (
    <View>
      <View className='flex-row'>
        {tone === 'plain' ? null : (
          <View className='justify-center pr-1.5' style={{ height: LINE * fontScale }}>
            {tone === 'break' ? (
              <BreakIcon size={16} color={muted} strokeWidth={2.2} />
            ) : (
              <View className={cn('size-2 rounded-full', tone === 'live' ? 'bg-live' : 'bg-stale')} />
            )}
          </View>
        )}
        <Text className='text-muted-foreground min-w-0 shrink font-sans text-sm'>
          <Text
            className={cn(
              'font-sans-extrabold',
              tone === 'live'
                ? 'text-live'
                : tone === 'attention'
                  ? 'text-stale'
                  : isQuiet
                    ? 'text-muted-foreground'
                    : 'text-primary',
            )}
          >
            {level}
          </Text>
          {beside === null ? '' : ` · ${together(beside)}`}
        </Text>
      </View>
      {/* Under the name like every other line, not under the level, which the green dot pushes in. */}
      {under.map((line) => (
        <Text key={line} className='text-muted-foreground font-sans text-sm'>
          {line}
        </Text>
      ))}
    </View>
  );
}
