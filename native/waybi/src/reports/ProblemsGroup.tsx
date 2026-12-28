import { router } from 'expo-router';
import { Bug, ChevronRight, Inbox, type LucideIcon, Vibrate } from 'lucide-react-native';
import { Pressable, Switch, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { GroupHeading } from '@/circles/parts';
import { useShowError } from '@/debug/DebugDetails';

import { useWaitingReports } from './outbox';
import { useColor } from './parts';
import { reportsLine } from './reportModel';
import { setShakeSetting, useShakeSetting } from './shakeSetting';
import { useMyReports } from './useMyReports';
import { useOpenReport } from './useOpenReport';

const ROW = 'bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3';

function DoorRow({
  testID,
  icon: Icon,
  title,
  under,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  title: string;
  under?: string;
  onPress: () => void;
}) {
  const [ink, muted] = [useColor('foreground'), useColor('muted-foreground')];
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityLabel={under ? `${title}. ${under}` : title}
      onPress={onPress}
      className={`${ROW} active:opacity-80`}
    >
      <Icon size={20} color={ink} strokeWidth={2} />
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
        {under ? <Text className='text-muted-foreground font-sans text-sm'>{under}</Text> : null}
      </View>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}

/**
 * The **Problems** group on Your account: **Report a problem** in words, beside the bug that opens it on every tab, then
 * the person's reports, and whether shaking the phone asks for one.
 */
export function ProblemsGroup() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const line = reportsLine(useMyReports(uid).reports);
  const waiting = useWaitingReports(uid).length;
  const isShakeOn = useShakeSetting();
  const openReport = useOpenReport();
  const showError = useShowError();
  const [ink, plum, knob] = [useColor('foreground'), useColor('primary'), useColor('popover')];
  const under = line ?? (waiting > 0 ? `${waiting} waiting to be sent` : 'What you told us and where it stands');
  return (
    <View className='gap-2' testID='problems'>
      <GroupHeading>Problems</GroupHeading>
      <DoorRow testID='account-report' icon={Bug} title='Report a problem' onPress={() => void openReport()} />
      <DoorRow
        testID='open-your-reports'
        icon={Inbox}
        title='Your reports'
        under={under}
        onPress={() => router.push('/reports')}
      />
      <View className={ROW}>
        <Vibrate size={20} color={ink} strokeWidth={2} />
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
