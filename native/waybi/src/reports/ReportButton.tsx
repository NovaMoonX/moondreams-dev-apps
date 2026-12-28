import { cn } from '@moondreams/native-ui';
import { Bug } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';

import { WORDS_MAX_SCALE } from './buttonFit';
import { useColor } from './parts';
import { useQuestions } from './useMyReports';
import { useOpenReport } from './useOpenReport';

/**
 * **Report a problem**, in the same spot on every tab (owner, Dec 27: "a clear button in the UI as well"). With its
 * words wherever they fit; `isRound` where they don't, on a narrow map. A small number shows while a report has a
 * question for the person.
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
