import { Redirect } from 'expo-router';
import { Text } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { ReportPage, SentRows, StaysOut } from '@/reports/parts';
import { usePersonDraft } from '@/reports/personDraft';
import { personLeftOut, personSentRows } from '@/reports/personReport';

// What's sent, for a report about a person: all of it, and what stays out.
export default function WhatsSentAboutAPerson() {
  const { user } = useAuth();
  const draft = usePersonDraft();
  if (draft === null) return <Redirect href='/' />;
  const { person, reason, hasWords } = draft;
  return (
    <ReportPage title='What’s sent'>
      <SentRows rows={personSentRows(user?.displayName ?? null, person.name, reason, hasWords)} />
      <StaysOut title='What stays out' body={personLeftOut(person.name)} />
      <Text className='text-muted-foreground font-sans text-sm'>
        Only Waybi’s maker reads a report about a person, never AI. The picture is deleted after 30 days, and the rest after a year.
      </Text>
    </ReportPage>
  );
}
