import { Button, cn, Textarea } from '@moondreams/native-ui';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { APP_VERSION } from '@/constants/version';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError, callFunction } from '@/lib/firebase/callable';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { useIsOnline } from '@/reports/outbox';
import { ReportPage, StatusChip } from '@/reports/parts';
import { useAskToLeave } from '@/reports/useAskToLeave';
import { conversation, MAX_WORDS, type MyReport, type ReportMessage, whenLine } from '@/reports/reportModel';
import { useMyReports } from '@/reports/useMyReports';
import { isOlder, openStore, storeFor } from '@/versionGate/versionGate';

// One report: what the person wrote and what Waybi said back, with the next step at the bottom. A question gets its
// answer box straight away; a fix gets the update; anything else can still be answered.

function Bubble({ message, nowMs }: { message: ReportMessage; nowMs: number }) {
  const isWaybi = message.from === 'waybi';
  return (
    <View accessible className={cn('gap-1.5', isWaybi ? 'items-start' : 'items-end')}>
      <Text className='font-sans-bold text-muted-foreground text-[13px]'>
        {`${isWaybi ? 'Waybi' : 'You'} · ${whenLine(message.atMs, nowMs)}`}
      </Text>
      <View className={cn('max-w-[88%] rounded-[18px] px-3.5 py-3', isWaybi ? 'bg-secondary' : 'bg-muted')}>
        <Text className={cn('font-sans text-[15px]', isWaybi ? 'text-secondary-foreground' : 'text-foreground')}>
          {message.text}
        </Text>
      </View>
    </View>
  );
}

function AnswerBox({ report, onSent }: { report: MyReport; onSent: () => void }) {
  const showError = useShowError();
  const [words, setWords] = useState('');
  const [isSending, setIsSending] = useState(false);
  // One key for this answer however many times it's tried, so an answer that arrived unheard isn't kept twice.
  const [key, setKey] = useState(randomUUID);
  const isBlank = words.trim() === '';
  const askToLeave = useAskToLeave();
  useLeaveGuard(!isBlank, askToLeave);
  const send = async () => {
    if (isBlank || isSending) return;
    setIsSending(true);
    try {
      await callFunction('answerWaybiReport', { number: report.number, key, words: words.trim() });
      setWords('');
      setKey(randomUUID());
      onSent();
    } catch (error) {
      const isFull = error instanceof CallableError && error.details?.reason === 'too-many';
      showError(
        isFull ? 'This report has all the answers it can hold. Report the problem again.' : 'Your answer didn’t go out. Try again.',
        error,
      );
    }
    setIsSending(false);
  };
  return (
    <>
      <Textarea
        testID='report-answer'
        accessibilityLabel='Your answer'
        placeholder='Write your answer'
        rows={1}
        value={words}
        onChangeText={(text) => setWords(text.slice(0, MAX_WORDS))}
      />
      <Button testID='send-answer' size='full' disabled={isBlank} loading={isSending} onPress={() => void send()}>
        Send
      </Button>
    </>
  );
}

function NextStep({ report, hasFix }: { report: MyReport; hasFix: boolean }) {
  const showError = useShowError();
  const [isAnswering, setIsAnswering] = useState(false);
  if (report.status === 'question' || isAnswering)
    return <AnswerBox key={report.number} report={report} onSent={() => setIsAnswering(false)} />;
  if (report.status === 'fixed' && !hasFix) {
    const store = storeFor(Platform.OS, null);
    return (
      <Button
        testID='get-the-update'
        size='full'
        onPress={() =>
          void openStore(store.urls).catch((error: unknown) => showError(`Couldn’t open ${store.name}. Open it yourself to update.`, error))
        }
      >
        Get the update
      </Button>
    );
  }
  return (
    <Button testID='reply-to-report' size='full' variant='outline' onPress={() => setIsAnswering(true)}>
      {report.status === 'new' || report.status === 'fixing' ? 'Add more' : 'Reply'}
    </Button>
  );
}

export default function YourReport() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { user } = useAuth();
  const { reports, loaded } = useMyReports(user?.uid ?? null);
  const isOnline = useIsOnline();
  const [nowMs] = useState(() => Date.now());
  const report = reports.find((each) => each.number === number);
  if (!report)
    return (
      <ReportPage title='Your report'>
        <Text className='text-muted-foreground font-sans text-base'>
          {loaded
            ? 'This report isn’t here any more. Reports are deleted after a year, or sooner if an account is deleted.'
            : isOnline === false
              ? 'Your report shows here when you’re back online.'
              : 'Getting your report…'}
        </Text>
      </ReportPage>
    );
  // A fix with no version was made on the server, so everyone has it.
  const hasFix = report.fixedIn === null || !isOlder(APP_VERSION, report.fixedIn);
  return (
    <ReportPage title='Your report' footer={<NextStep report={report} hasFix={hasFix} />}>
      {/* A question speaks for itself, with its answer box below. */}
      {report.status === 'question' ? null : <StatusChip report={report} />}
      {conversation(report, hasFix).map((message) => (
        <Bubble key={`${message.from}-${message.atMs}`} message={message} nowMs={nowMs} />
      ))}
    </ReportPage>
  );
}
