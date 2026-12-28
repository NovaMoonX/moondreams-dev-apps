import { cn } from '@moondreams/native-ui';
import { Text, useWindowDimensions, View } from 'react-native';

import type { MyBadge } from '@/circles/myBadge';
import { LEVEL_CHOICES } from '@/data/circles';

/** Live whose pace hasn't been read yet, or can't be: the level's name, without the green dot that says all is well. */
export const LIVE_UNREAD: MyBadge = {
  word: LEVEL_CHOICES.find(({ level }) => level === 'stream')?.chip ?? 'Live',
  tone: 'plain',
};

/** From this text size on, what follows has its own line, so no dot is left hanging where a line wraps. */
const LARGE_TEXT = 1.15;

/** Keeps "5 people" together when the line wraps. */
const together = (words: string) => words.replace(/ /g, '\u00a0');
const asOwnLine = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * What someone sees of you now, the same for a circle and for one person: the level in bold, with a dot for Live or for
 * something off, then a quieter fact ("3 people", "until 9 PM").
 */
export function SeesLine({
  tone,
  sees,
  isQuiet = false,
  rest,
  hasOwnLine = false,
}: {
  tone: MyBadge['tone'];
  sees: string;
  /** Nothing is seen now (a break, Hidden), so the words aren't in the level's color. */
  isQuiet?: boolean;
  rest: string | null;
  /** The fact stands under the level at every text size, where beside it the two would read as one. */
  hasOwnLine?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const isUnder = hasOwnLine || fontScale >= LARGE_TEXT;
  return (
    <View className='flex-row'>
      {tone === 'plain' ? null : (
        <View className='h-5 justify-center pr-1.5'>
          <View className={cn('size-2 rounded-full', tone === 'live' ? 'bg-live' : 'bg-stale')} />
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
          {sees}
        </Text>
        {rest === null ? '' : isUnder ? `\n${together(asOwnLine(rest))}` : ` · ${together(rest)}`}
      </Text>
    </View>
  );
}
