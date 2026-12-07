import { useState } from 'react';

import { normalizeEmail } from '@/utils/emailUtils';

/** The people ticked under "From your trips": uids invited by name, and past addresses invited as typed. */
export function usePeoplePicks() {
  const [uids, setUids] = useState<string[]>([]);
  const [emails, setEmails] = useState<string[]>([]);

  const toggle = (list: string[]) => (value: string) =>
    list.includes(value)
      ? list.filter((entry) => entry !== value)
      : [...list, value];

  return {
    uids,
    emails,
    toggleUid: (uid: string) => setUids(toggle(uids)(uid)),
    toggleEmail: (email: string) =>
      setEmails(toggle(emails)(normalizeEmail(email))),
    keep: (nextUids: string[], nextEmails: string[]) => {
      setUids(nextUids);
      setEmails(nextEmails);
    },
    clear: () => {
      setUids([]);
      setEmails([]);
    },
    isDirty: uids.length > 0 || emails.length > 0,
  };
}

export type PeoplePicks = ReturnType<typeof usePeoplePicks>;
