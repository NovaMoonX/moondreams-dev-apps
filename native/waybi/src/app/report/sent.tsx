import { useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useDraft } from '@/reports/draft';
import { useIsOnline } from '@/reports/outbox';
import { ReportPage } from '@/reports/parts';
import { readDetails } from '@/reports/readDetails';
import { leftOutLine, sentRows } from '@/reports/sentCopy';

// What's sent: every detail in the report being written, read the same way as when it is sent.
export default function WhatsSent() {
  const { user } = useAuth();
  const draft = useDraft();
  const isOnline = useIsOnline();
  const [details] = useState(() => readDetails({ screen: draft.about.name, errorCode: draft.errorCode, isOnline: null }));
  const leftOut = leftOutLine(draft.isPictureIn);
  return (
    <ReportPage title='What’s sent'>
      <View className='gap-2.5'>
        {sentRows({ ...details, isOnline }, user?.displayName ?? null, draft.isPictureIn).map(({ label, value }) => (
          <View key={label} accessible className='flex-row items-baseline justify-between gap-4'>
            <Text className='text-muted-foreground font-sans shrink-0 text-[15px]'>{label}</Text>
            <Text className='font-sans-bold text-foreground min-w-0 shrink text-right text-[15px]'>{value}</Text>
          </View>
        ))}
      </View>
      <View className='bg-secondary gap-1 rounded-[18px] p-3.5'>
        <Text className='font-sans-extrabold text-secondary-foreground text-[15px]'>{leftOut.title}</Text>
        <Text className='text-secondary-foreground font-sans text-sm'>{leftOut.body}</Text>
      </View>
      <Text className='text-muted-foreground font-sans text-sm'>
        Waybi’s maker reads it, with help from AI. Pictures are deleted after 30 days, and the rest after a year.
      </Text>
    </ReportPage>
  );
}
