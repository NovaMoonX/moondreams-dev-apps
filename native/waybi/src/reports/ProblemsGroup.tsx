import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Switch, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { GroupHeading } from '@/circles/parts';
import { useShowError } from '@/debug/DebugDetails';

import { useWaitingReports } from './outbox';
import { useColor } from './parts';
import { reportsLine } from './reportModel';
import { setShakeSetting, useShakeSetting } from './shakeSetting';
import { useMyReports } from './useMyReports';

/** The **Problems** group on Your account: the person's reports, and whether shaking the phone asks for one. */
export function ProblemsGroup() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const line = reportsLine(useMyReports(uid).reports);
  const waiting = useWaitingReports(uid).length;
  const isShakeOn = useShakeSetting();
  const showError = useShowError();
  const [muted, plum, knob] = [useColor('muted-foreground'), useColor('primary'), useColor('popover')];
  const under = line ?? (waiting > 0 ? `${waiting} waiting to be sent` : 'What you told us and where it stands');
  return (
    <View className='gap-2' testID='problems'>
      <GroupHeading>Problems</GroupHeading>
      <Pressable
        testID='open-your-reports'
        accessibilityRole='button'
        accessibilityLabel={`Your reports. ${under}`}
        onPress={() => router.push('/reports')}
        className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3 active:opacity-80'
      >
        <View className='min-w-0 flex-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>Your reports</Text>
          <Text className='text-muted-foreground font-sans text-sm'>{under}</Text>
        </View>
        <ChevronRight size={16} color={muted} strokeWidth={2.5} />
      </Pressable>
      <View className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
        <Text className='font-sans-extrabold text-foreground min-w-0 flex-1 text-base'>Shake to report</Text>
        <Switch
          testID='shake-switch'
          accessibilityLabel='Shake to report'
          value={isShakeOn}
          onValueChange={(isOn) =>
            void setShakeSetting(isOn).catch((error: unknown) => showError('Couldn’t save this setting. Try again.', error))
          }
          trackColor={{ true: plum }}
          // Android's own knob is teal; ours matches the app's surfaces.
          thumbColor={knob}
        />
      </View>
    </View>
  );
}
