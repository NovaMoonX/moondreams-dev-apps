import { collection, doc, setDoc, updateDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';

import type { NotificationChannel, Reminder, ReminderRecurrence } from './types';

export interface ScheduleReminderInput {
  id?: string;
  appId: string;
  targetUids: string[];
  title: string;
  body: string;
  scheduledFor: number;
  createdBy: string;
  channels?: NotificationChannel[];
  relatedEntityPath?: string | null;
  /** Same-origin path and query the notification opens (`/waypoint?trip=…`). Required so a new call site can't forget it. */
  link: string;
  /** How long after `scheduledFor` it still matters: a phone that was off for longer never gets it. Required so a new call site has to decide. */
  usefulForMs: number;
  /** `'yearly'` re-fires this same reminder on the same month/day every year (e.g. a birthday) instead of firing once. Defaults to `'none'`. */
  recurrence?: ReminderRecurrence;
  /** `false` when the calling page already tells the person by itself, so the in-app toast skips this one. Defaults to toasting. */
  inAppToast?: boolean;
}

const remindersCollectionRef = () => collection(db, 'reminders');

/** Thin, app-agnostic helper any app can call to schedule a push reminder. */
export async function scheduleReminder(input: ScheduleReminderInput): Promise<Reminder> {
  const reminderId = input.id ?? doc(remindersCollectionRef()).id;

  const reminder: Reminder = {
    id: reminderId,
    appId: input.appId,
    targetUids: input.targetUids,
    title: input.title,
    body: input.body,
    scheduledFor: input.scheduledFor,
    status: 'pending',
    channels: input.channels ?? ['push'],
    relatedEntityPath: input.relatedEntityPath ?? null,
    link: input.link,
    recurrence: input.recurrence ?? 'none',
    usefulForMs: input.usefulForMs,
    inAppToast: input.inAppToast ?? null,
    subjectRefs: null,
    lastSentAt: null,
    createdBy: input.createdBy,
    createdAt: Date.now(),
  };

  await setDoc(doc(remindersCollectionRef(), reminderId), reminder);

  return reminder;
}

/** Cancels a pending reminder before it fires. */
export async function cancelReminder(reminderId: string): Promise<void> {
  await updateDoc(doc(db, 'reminders', reminderId), { status: 'cancelled' });
}
