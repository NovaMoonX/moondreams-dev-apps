import { Button, Textarea } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Inbox, ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { dropDraft, losePicture, useDraft } from '@/reports/draft';
import { isOnlineNow, sendReport } from '@/reports/outbox';
import { Chip, LinkRow, ReportPage } from '@/reports/parts';
import { PictureCard } from '@/reports/PictureCard';
import { readDetails, readLog } from '@/reports/readDetails';
import { MAX_WORDS } from '@/reports/reportModel';
import { useAskToLeave } from '@/reports/useAskToLeave';
import { useQuestions } from '@/reports/useMyReports';

// Report a problem (drawn for the owner, Dec 27): what happened, in the person's own words, and a picture of the screen
// they came from that stays out until they add it. Sending saves the report on the phone first, so it needs no signal.
export default function ReportAProblem() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const draft = useDraft();
  const questions = useQuestions(uid);
  const showError = useShowError();
  const askToLeave = useAskToLeave();
  const [words, setWords] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isBlank = words.trim() === '';

  useEffect(() => dropDraft, []);

  const leave = useLeaveGuard(!isBlank, askToLeave);

  const send = async () => {
    if (uid === null || isBlank || isSaving) return;
    setIsSaving(true);
    try {
      const details = readDetails({
        screen: draft.about.name,
        errorCode: draft.errorCode,
        isOnline: isOnlineNow(),
      });
      const report = { words: words.trim(), details, log: readLog() };
      const outcome = await sendReport(uid, report, draft.isPictureIn ? draft.picture : null);
      if (outcome === 'kept') return leave(() => router.dismissTo('/reports'));
      if (outcome === 'picture-gone') {
        losePicture();
        showError('The picture is gone from your phone. Send again to go without it.', new Error('No picture file'));
      } else showError('Too many reports are waiting on your phone. Get online to send them first.', new Error('The outbox is full'));
    } catch (error) {
      showError('Waybi couldn’t save your report. Try again.', error);
    }
    setIsSaving(false);
  };

  return (
    <ReportPage
      title='Report a problem'
      footer={
        <Button testID='send-report' size='full' disabled={isBlank} loading={isSaving} onPress={() => void send()}>
          Send
        </Button>
      }
    >
      <Textarea
        testID='report-words'
        label='What happened?'
        placeholder='Tell us what you saw'
        value={words}
        onChangeText={(text) => setWords(text.slice(0, MAX_WORDS))}
      />
      <View className='gap-2'>
        <Text className='font-sans-extrabold text-foreground text-[15px]'>Picture of your screen</Text>
        <PictureCard draft={draft} />
      </View>
      <View className='gap-2'>
        <LinkRow testID='open-whats-sent' icon={ShieldCheck} label='What’s sent' onPress={() => router.push('/report/sent')} />
        <LinkRow
          testID='open-your-reports'
          icon={Inbox}
          label='Your reports'
          hint={questions > 0 ? 'A question for you' : undefined}
          right={questions > 0 ? <Chip label={String(questions)} tone='ask' /> : null}
          onPress={() => router.push('/reports')}
        />
      </View>
    </ReportPage>
  );
}
