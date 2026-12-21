import { useState } from 'react';

import { normalizeEmail } from '@/utils/emailUtils';
import type { PickerEntry } from '@apps/waypoint/hooks/usePickerEntries';

/** The people ticked under "From your trips": uids invited by name, and past addresses invited as typed. Only ticks still on the picker's list count. */
export function usePeoplePicks(entries: PickerEntry[] | null) {
  const [pickedUids, setPickedUids] = useState<string[]>([]);
  const [pickedEmails, setPickedEmails] = useState<string[]>([]);

  const shownUids = new Set(
    entries?.flatMap((entry) => (entry.uid ? [entry.uid] : [])),
  );
  const shownEmails = new Set(
    entries?.flatMap((entry) => (entry.email ? [entry.email] : [])),
  );
  const uids = pickedUids.filter((uid) => shownUids.has(uid));
  const emails = pickedEmails.filter((email) => shownEmails.has(email));

  const toggle = (list: string[], value: string) =>
    list.includes(value)
      ? list.filter((entry) => entry !== value)
      : [...list, value];

  return {
    uids,
    emails,
    toggleUid: (uid: string) => setPickedUids(toggle(uids, uid)),
    toggleEmail: (email: string) =>
      setPickedEmails(toggle(emails, normalizeEmail(email))),
    keep: (nextUids: string[], nextEmails: string[]) => {
      setPickedUids(nextUids);
      setPickedEmails(nextEmails);
    },
    clear: () => {
      setPickedUids([]);
      setPickedEmails([]);
    },
    isDirty: uids.length > 0 || emails.length > 0,
  };
}

export type PeoplePicks = ReturnType<typeof usePeoplePicks>;
