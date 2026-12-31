import { router } from 'expo-router';
import { MapPin } from 'lucide-react-native';

import { useMyCircles } from '@/data/alerts';
import { useArrivalsAnswer } from '@/data/arrivals';
import { IconMark, Row } from '@/sharing/parts';

import { hasArrivalsRow } from './arrivalsModel';
import { askCircles } from './ask';

/**
 * "When you arrive or leave: Off", first under Alerts about you on Sharing, while the answer decides something in a
 * circle. Opens the question.
 */
export function ArrivalsRow({ uid }: { uid: string }) {
  const { answer } = useArrivalsAnswer(uid);
  const { circles } = useMyCircles(uid);
  if (answer === undefined || circles === null || !hasArrivalsRow(askCircles(uid, circles))) return null;
  const state = answer === true ? 'On' : 'Off';
  return (
    <Row
      testID='arrivals-row'
      mark={<IconMark icon={MapPin} />}
      title='When you arrive or leave'
      value={state}
      spoken={`When you arrive or leave: ${state}`}
      onPress={() => router.push('/arrivals')}
    />
  );
}
