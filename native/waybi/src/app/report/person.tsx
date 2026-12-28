import { Button, Textarea } from '@moondreams/native-ui';
import { Redirect, router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { sendReport } from '@/reports/outbox';
import { LinkRow, ReportPage } from '@/reports/parts';
import { changePersonDraft, type PersonDraft, usePersonDraft } from '@/reports/personDraft';
import { notToldLine, type PersonReason, REASONS, reportTitle } from '@/reports/personReport';
import { MAX_WORDS } from '@/reports/reportModel';
import { useAskToLeave } from '@/reports/useAskToLeave';

// Report someone (drawing approved Dec 28), opened from the sheet on their page or a circle's list: what's wrong, a few
// words if they want, and what is sent. Like a problem, it is saved on the phone first and goes out from there.

function Reasons({ value, onChange }: { value: PersonReason | null; onChange: (reason: PersonReason) => void }) {
  return (
    <View accessibilityRole='radiogroup' accessibilityLabel='What’s wrong?' className='gap-2'>
      {REASONS.map(({ reason, label }) => {
        const isPicked = reason === value;
        return (
          <Pressable
            key={reason}
            testID={`reason-${reason}`}
            accessibilityRole='radio'
            accessibilityState={{ checked: isPicked }}
            accessibilityLabel={label}
            onPress={() => onChange(reason)}
            className={
              isPicked
                ? 'bg-secondary border-primary min-h-12 flex-row items-center gap-[14px] rounded-[18px] border-2 px-[14px] py-2.5'
                : 'bg-muted min-h-12 flex-row items-center gap-[14px] rounded-[18px] px-4 py-3'
            }
          >
            <View
              className={
                isPicked
                  ? 'border-primary size-[22px] rounded-full border-[7px]'
                  : 'border-muted-foreground size-[22px] rounded-full border-2'
              }
            />
            <Text className='font-sans-extrabold text-foreground min-w-0 flex-1 text-base'>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PersonForm({ uid, draft }: { uid: string; draft: PersonDraft }) {
  const { person, reason } = draft;
  const showError = useShowError();
  const askToLeave = useAskToLeave();
  const [words, setWords] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const leave = useLeaveGuard(words.trim() !== '', askToLeave);

  const send = async () => {
    if (reason === null || isSaving) return;
    setIsSaving(true);
    try {
      const about = { uid: person.uid, name: person.name, reason };
      const outcome = await sendReport(uid, { words: words.trim(), details: null, log: null, about }, null);
      if (outcome === 'kept') return leave(() => router.replace('/report/thanks'));
      showError('Too many reports are waiting on your phone. Get online to send them first.', new Error('The outbox is full'));
    } catch (error) {
      showError('Waybi couldn’t save your report. Try again.', error);
    }
    setIsSaving(false);
  };

  return (
    <ReportPage
      title={reportTitle(person.name)}
      footer={
        <>
          <Button testID='send-person-report' size='full' disabled={reason === null} loading={isSaving} onPress={() => void send()}>
            Send
          </Button>
          <Text className='text-muted-foreground text-center font-sans text-sm'>{notToldLine(person.name)}</Text>
        </>
      }
    >
      <View className='gap-2'>
        <Text className='font-sans-extrabold text-foreground text-[15px]'>What’s wrong?</Text>
        <Reasons value={reason} onChange={(next) => changePersonDraft({ reason: next })} />
      </View>
      <Textarea
        testID='person-report-words'
        label='Tell us more'
        placeholder='You can leave this out'
        value={words}
        onChangeText={(text) => {
          setWords(text.slice(0, MAX_WORDS));
          changePersonDraft({ hasWords: text.trim() !== '' });
        }}
      />
      <LinkRow
        testID='open-person-whats-sent'
        icon={ShieldCheck}
        label='What’s sent'
        onPress={() => router.push('/report/person-sent')}
      />
    </ReportPage>
  );
}

export default function ReportAPerson() {
  const { user } = useAuth();
  const draft = usePersonDraft();
  // Opened by its address, there is nobody to report: the map is where people are.
  if (!user || draft === null) return <Redirect href='/' />;
  return <PersonForm uid={user.uid} draft={draft} />;
}
