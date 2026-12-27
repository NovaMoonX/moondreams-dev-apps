export type NotificationChannel = 'push' | 'email';
/** `'expired'`: it came due long after its time (an outage), so it was dropped instead of sent. */
export type ReminderStatus = 'pending' | 'sent' | 'cancelled' | 'expired';
/** `'yearly'` reminders (a birthday, an anniversary) roll `scheduledFor` forward a year and stay `pending` after firing, instead of moving to `sent`. */
export type ReminderRecurrence = 'none' | 'yearly';

export interface Reminder {
  id: string;
  appId: string;
  targetUids: string[];
  title: string;
  body: string;
  scheduledFor: number;
  status: ReminderStatus;
  channels: NotificationChannel[];
  relatedEntityPath: string | null;
  /** Where tapping the notification goes: a same-origin path and query (`/waypoint?trip=…`). Missing on reminders saved before links existed. */
  link: string | null;
  recurrence: ReminderRecurrence;
  /** How long after `scheduledFor` it still matters: a phone that was off for longer never gets it. Null on reminders saved before the field: the sender then picks a time by app. */
  usefulForMs: number | null;
  /** What the reminder is about, as the app that wrote it names things (Helm: "habitId/windowId"); null on reminders saved before the field. */
  subjectRefs: string[] | null;
  /** `false` when the page that scheduled it tells the person by itself (a ringing timer), so the in-app toast skips it. Null or missing: it toasts. */
  inAppToast: boolean | null;
  /** When the sender last pushed it; null until then, and missing on reminders saved before it was read. */
  lastSentAt: number | null;
  createdBy: string;
  createdAt: number;
}
