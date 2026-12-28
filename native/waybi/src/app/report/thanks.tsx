import { Button, Screen } from '@moondreams/native-ui';
import { isStuck } from '@shared/reports/outbox';
import { useNavigation } from 'expo-router';
import { Check, CloudUpload, type LucideIcon, Phone, WifiOff } from 'lucide-react-native';
import { useCallback, useEffect } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { usePersonSheet } from '@/blocks/PersonSheet';
import { Copy, goBack } from '@/circles/parts';
import { forgetLastSent, useIsOnline, useLastSent, useWaitingReports } from '@/reports/outbox';
import { useColor } from '@/reports/parts';
import { dropPersonDraft, usePersonDraft } from '@/reports/personDraft';
import { AFTER_SEND, type Arrival, blockTooLabel, DANGER_LINE } from '@/reports/personReport';

// After reporting someone (drawing approved Dec 28): where the report is, help first if it's urgent, and one tap to block
// them too. It says thanks only once the server has the report.

const ICONS: Record<Arrival, LucideIcon> = { here: Check, sending: CloudUpload, waiting: WifiOff, stuck: WifiOff };

export default function ReportThanks() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const draft = usePersonDraft();
  const key = useLastSent();
  const isOnline = useIsOnline();
  const waiting = useWaitingReports(uid).find((each) => each.key === key);
  const navigation = useNavigation();
  // Only from here: a block that finishes after this screen was left would close the one under it.
  const leave = useCallback(() => {
    if (navigation.isFocused()) goBack();
  }, [navigation]);
  const { open, sheet } = usePersonSheet(uid, leave);
  const [live, tint] = [useColor('live'), useColor('secondary-foreground')];
  const primary = useColor('primary');

  useEffect(
    () => () => {
      forgetLastSent();
      dropPersonDraft();
    },
    [],
  );
  // Turned away for good, which the person has just been told, or opened by its address: nothing to say here.
  const isNothing = key === null || draft === null;
  useEffect(() => {
    if (isNothing) leave();
  }, [isNothing, leave]);
  if (isNothing) return <Screen>{null}</Screen>;

  const arrival: Arrival =
    waiting === undefined ? 'here' : isStuck(waiting) ? 'stuck' : isOnline === false ? 'waiting' : 'sending';
  const { title, body } = AFTER_SEND[arrival];
  const Icon = ICONS[arrival];
  const { person, circle } = draft;
  const width = 'w-full max-w-[560px] self-center';
  return (
    <>
      <Screen
        className='pt-12'
        footer={
          <View className={`${width} gap-2`}>
            {person.blocked ? null : (
              <Button testID='block-too' size='full' onPress={() => open(person, circle, 'block')}>
                {blockTooLabel(person.name)}
              </Button>
            )}
            <Button testID='report-done' size='full' variant={person.blocked ? 'primary' : 'tertiary'} onPress={leave}>
              Done
            </Button>
          </View>
        }
      >
        <View className={`${width} gap-6`}>
          <View accessibilityLiveRegion='polite' className='items-center gap-3'>
            <View
              className={`size-[72px] items-center justify-center rounded-full ${arrival === 'here' ? 'bg-live-ring' : 'bg-secondary'}`}
            >
              <Icon size={32} color={arrival === 'here' ? live : tint} strokeWidth={2.5} />
            </View>
            <Text testID={`report-${arrival}`} accessibilityRole='header' className='font-title text-foreground text-center text-2xl'>
              {title}
            </Text>
            <Text className='text-muted-foreground text-center font-sans text-base'>
              <Copy text={body} bold='text-muted-foreground' />
            </Text>
          </View>
          <View accessible className='bg-muted flex-row items-center gap-3 rounded-[18px] p-4'>
            <Phone size={20} color={primary} strokeWidth={2} />
            <Text className='font-sans-bold text-foreground min-w-0 flex-1 text-[15px]'>{DANGER_LINE}</Text>
          </View>
        </View>
      </Screen>
      {sheet}
    </>
  );
}
