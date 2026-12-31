import { useState } from 'react';
import { Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useDraft } from '@/reports/draft';
import { useIsOnline } from '@/reports/outbox';
import { ReportPage, SentRows, StaysOut } from '@/reports/parts';
import { readDetails } from '@/reports/readDetails';
import { leftOutLine, sentRows } from '@/reports/sentCopy';

// What's sent: every detail in the report being written, read the same way as when it is sent.
export default function WhatsSent() {
  const { user } = useAuth();
  const draft = useDraft();
  const isOnline = useIsOnline();
  const [details] = useState(() => readDetails({ screen: draft.about.name, errorCode: draft.errorCode, isOnline: null }));
  return (
    <ReportPage title='What’s sent'>
      <SentRows rows={sentRows({ ...details, isOnline }, user?.displayName ?? null, draft.isPictureIn)} />
      <StaysOut {...leftOutLine(draft.isPictureIn)} />
      <Text className='text-muted-foreground font-sans text-sm'>
        Waybi’s maker reads it, with help from AI. Pictures are deleted after 30 days, and the rest after a year.
      </Text>
    </ReportPage>
  );
}
