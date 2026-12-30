import { Button } from '@moondreams/native-ui';
import { isStuck } from '@shared/reports/outbox';
import { router } from 'expo-router';
import { Check, ChevronRight, CloudUpload, WifiOff } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import { hasDraft } from '@/reports/draft';
import {
  forgetLastSent,
  removeWaiting,
  sendAgain,
  useCanSend,
  useIsOnline,
  useLastSent,
  useWaitingReports,
  type Waiting,
} from '@/reports/outbox';
import { Banner, Chip, ReportPage, StatusChip, useColor } from '@/reports/parts';
import { type MyReport, reportLine, thanksLine, whenLine } from '@/reports/reportModel';
import { useMyReports } from '@/reports/useMyReports';
import { useOpenReport } from '@/reports/useOpenReport';

// Your reports: everything the person reported and where each stands, with the ones still on this phone first. It opens
// after Send, so the thanks shows only once the server has the report; until then it says where the report is.

function Card({ words, when, chip, right }: { words: string; when: string; chip: ReactNode; right?: ReactNode }) {
  return (
    <View className='flex-row items-center gap-2.5'>
      <View className='min-w-0 flex-1 gap-2'>
        <View>
          <Text numberOfLines={2} className='font-sans-extrabold text-foreground text-base'>
            {words}
          </Text>
          <Text className='text-muted-foreground font-sans text-sm'>{when}</Text>
        </View>
        {chip}
      </View>
      {right}
    </View>
  );
}

const CARD = 'bg-muted gap-3 rounded-[18px] py-3.5 pl-4 pr-3';

function ReportCard({ report, nowMs }: { report: MyReport; nowMs: number }) {
  const muted = useColor('muted-foreground');
  return (
    <Pressable
      testID={`report-${report.number}`}
      accessibilityRole='button'
      onPress={() => router.push({ pathname: '/reports/[number]', params: { number: report.number } })}
      className={`${CARD} active:opacity-80`}
    >
      <Card
        words={reportLine(report)}
        when={whenLine(report.sentAtMs, nowMs)}
        chip={<StatusChip report={report} />}
        right={<ChevronRight size={16} color={muted} strokeWidth={2.5} />}
      />
    </Pressable>
  );
}

function WaitingCard({ uid, waiting, nowMs }: { uid: string; waiting: Waiting; nowMs: number }) {
  const showError = useShowError();
  const canSend = useCanSend();
  const stuck = isStuck(waiting);
  const save = (change: Promise<void>) =>
    void change.catch((error: unknown) => showError('Waybi couldn’t save that. Try again.', error));
  return (
    <View className={CARD}>
      <Card
        words={reportLine({ words: waiting.report.words, reason: waiting.report.about?.reason ?? null })}
        when={whenLine(waiting.madeAtMs, nowMs)}
        chip={<Chip label={stuck ? 'Not sent' : canSend && waiting.tries === 0 ? 'Sending' : 'Waiting'} />}
      />
      {stuck ? (
        <View className='flex-row flex-wrap gap-2'>
          <Button size='sm' onPress={() => save(sendAgain(uid, waiting.key))}>
            Try again
          </Button>
          <Button size='sm' variant='tertiary' onPress={() => save(removeWaiting(uid, waiting.key))}>
            Remove
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/** Where the report sent just now is: arrived, on its way, or still on the phone. */
function SentBanner({ waiting, name }: { waiting: Waiting[]; name: string | null }) {
  const lastSent = useLastSent();
  const canSend = useCanSend();
  const goingOut = waiting.filter((each) => !isStuck(each));
  const isHere = waiting.some(({ key }) => key === lastSent);
  if (goingOut.some(({ key }) => lastSent === null || key === lastSent))
    return canSend ? (
      <Banner icon={CloudUpload} tone='plain'>
        Saved on your phone. It’s on its way.
      </Banner>
    ) : (
      <Banner icon={WifiOff} tone='plain'>
        Saved on your phone. It goes out when you’re back online.
      </Banner>
    );
  if (lastSent === null || isHere) return null;
  return (
    <Banner icon={Check} tone='done'>
      {thanksLine(name)}
    </Banner>
  );
}

export default function YourReports() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { reports, loaded } = useMyReports(uid);
  const waiting = useWaitingReports(uid);
  const isOnline = useIsOnline();
  const openReport = useOpenReport();
  const [nowMs] = useState(() => Date.now());
  const isEmpty = reports.length === 0 && waiting.length === 0;

  useEffect(() => forgetLastSent, []);

  // Opened from the form, the form with its words is still underneath: this goes back to it.
  const report = () => (hasDraft() ? router.dismissTo('/report') : void openReport());

  return (
    <ReportPage
      title='Your reports'
      footer={
        <Button testID='report-another' size='full' variant='outline' onPress={report}>
          Report a problem
        </Button>
      }
    >
      <SentBanner waiting={waiting} name={user?.displayName ?? null} />
      {isEmpty ? (
        <Text className='text-muted-foreground font-sans text-base'>
          {loaded
            ? 'Nothing yet. When you report a problem, it shows here, and you’re notified when it’s fixed.'
            : isOnline === false
              ? 'Your reports show here when you’re back online.'
              : 'Getting your reports…'}
        </Text>
      ) : (
        <View className='gap-3'>
          {uid === null
            ? null
            : waiting.map((each) => <WaitingCard key={each.key} uid={uid} waiting={each} nowMs={nowMs} />)}
          {reports.map((each) => (
            <ReportCard key={each.number} report={each} nowMs={nowMs} />
          ))}
        </View>
      )}
    </ReportPage>
  );
}
