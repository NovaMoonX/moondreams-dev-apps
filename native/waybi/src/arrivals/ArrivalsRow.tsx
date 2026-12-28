import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Text } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useMyCircles } from '@/data/alerts';
import { useArrivalsAnswer } from '@/data/arrivals';

import { hasArrivalsRow } from './arrivalsModel';
import { askCircles } from './ask';

/** "When you arrive or leave: Off" on Sharing, while the answer decides something in a circle. Opens the question. */
export function ArrivalsRow({ uid }: { uid: string }) {
  const { answer } = useArrivalsAnswer(uid);
  const { circles } = useMyCircles(uid);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  if (answer === undefined || circles === null || !hasArrivalsRow(askCircles(uid, circles))) return null;
  const state = answer === true ? 'On' : 'Off';
  return (
    <Pressable
      testID='arrivals-row'
      accessibilityRole='button'
      accessibilityLabel={`When you arrive or leave: ${state}`}
      onPress={() => router.push('/arrivals')}
      className='bg-muted mt-2 min-h-14 flex-row items-center gap-[10px] rounded-[18px] px-4 py-3 active:opacity-80'
    >
      <Text className='font-sans-extrabold text-foreground min-w-0 flex-1 text-base'>When you arrive or leave</Text>
      <Text className='font-sans-bold text-muted-foreground text-[15px]'>{state}</Text>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}
