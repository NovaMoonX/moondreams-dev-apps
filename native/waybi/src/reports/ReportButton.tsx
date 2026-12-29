import { Bug } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';

import { useColor } from './parts';
import { useQuestions } from './useMyReports';
import { useOpenReport } from './useOpenReport';

/**
 * **Report a problem** on the map, and only there (owner, Dec 29: "the bug icon only needs to be on the map tab"): a
 * round button with its words for screen readers. In words it is a row on Your account (ProblemsGroup). A small number
 * shows while a report has a question for the person. Drawn at 44 points, it takes touches over 48, the least Android
 * asks for.
 */
export function ReportButton() {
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
      className='bg-popover border-border size-11 shrink-0 items-center justify-center rounded-full border active:opacity-80'
    >
      <Bug size={20} color={ink} strokeWidth={2} />
      {questions > 0 ? (
        <View className='bg-primary border-popover absolute -right-1 -top-1 h-5 min-w-5 items-center justify-center rounded-full border-2 px-1'>
          <Text
            maxFontSizeMultiplier={1}
            className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'
          >
            {questions}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
