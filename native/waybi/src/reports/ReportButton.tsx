import { cn } from '@moondreams/native-ui';
import { Bug } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';

import { useColor } from './parts';
import { useQuestions } from './useMyReports';
import { useOpenReport } from './useOpenReport';

/** The words stop growing here, so they fit beside a tab's title at the largest text. */
const WORDS_MAX_SCALE = 1.1;

/**
 * **Report a problem**, at the top right of every tab (owner, Dec 27: "a clear button in the UI as well"). With its
 * words beside a tab's title; `isRound` on the map, where the circle's name needs the room, and wherever the words
 * don't fit. A small number shows while a report has a question for the person. Drawn at 44 points, it takes touches
 * over 48, the least Android asks for.
 */
export function ReportButton({ isRound = false }: { isRound?: boolean }) {
  const { user } = useAuth();
  const questions = useQuestions(user?.uid ?? null);
  const openReport = useOpenReport();
  const ink = useColor('foreground');
  const waiting = questions === 1 ? 'A question is waiting for you' : `${questions} questions are waiting for you`;
  return (
    <Pressable
      testID='report-a-problem'
      accessibilityRole='button'
      accessibilityLabel={questions > 0 ? `Report a problem. ${waiting}` : 'Report a problem'}
      onPress={() => void openReport()}
      hitSlop={2}
      className={cn(
        'bg-popover border-border h-11 shrink-0 flex-row items-center justify-center gap-1.5 rounded-full border active:opacity-80',
        isRound ? 'w-11' : 'pl-2.5 pr-3',
      )}
    >
      <Bug size={isRound ? 20 : 18} color={ink} strokeWidth={2} />
      {isRound ? null : (
        <Text maxFontSizeMultiplier={WORDS_MAX_SCALE} className='font-sans-extrabold text-foreground text-sm'>
          Report a problem
        </Text>
      )}
      {questions > 0 ? (
        <View className='bg-primary border-popover absolute -right-1 -top-1 h-5 min-w-5 items-center justify-center rounded-full border-2 px-1'>
          <Text maxFontSizeMultiplier={1} className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>
            {questions}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
