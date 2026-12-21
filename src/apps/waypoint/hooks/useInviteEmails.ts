import { useState } from 'react';

import { isValidEmail, normalizeEmail } from '@/utils/emailUtils';

const splitEmails = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');

/** The addresses typed so far for invitations: lower-cased, de-duplicated, the person's own, invalid and already-invited ones refused. */
export function useInviteEmails(
  email: string | null,
  takenEmails: string[] = [],
  declinedEmails: string[] = [],
) {
  const [emails, setEmails] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const myEmail = email ? normalizeEmail(email) : null;

  const read = () => {
    const typed = splitEmails(text);
    const bad = typed.find((part) => !isValidEmail(part));
    if (bad !== undefined) {
      return {
        error: `"${bad}" doesn't look like an email address.`,
        list: emails,
      };
    }
    if (typed.some((part) => normalizeEmail(part) === myEmail)) {
      return { error: "That's you: you're already on the trip.", list: emails };
    }
    const taken = typed.find((part) =>
      takenEmails.includes(normalizeEmail(part)),
    );
    if (taken !== undefined) {
      return { error: `${taken} is already invited.`, list: emails };
    }
    const declined = typed.find((part) =>
      declinedEmails.includes(normalizeEmail(part)),
    );
    if (declined !== undefined) {
      return {
        error: `${declined} said this trip isn't for them.`,
        list: emails,
      };
    }
    return {
      error: null,
      list: [
        ...new Set([...emails, ...typed.map((part) => normalizeEmail(part))]),
      ],
    };
  };

  const add = () => {
    const { error: problem, list } = read();
    setError(problem);
    if (problem !== null) return false;
    setEmails(list);
    setText('');
    return true;
  };

  const clear = () => {
    setEmails([]);
    setText('');
    setError(null);
  };

  return {
    emails,
    text,
    error,
    setEmails,
    setText: (value: string) => {
      setText(value);
      setError(null);
    },
    setError,
    read,
    add,
    clear,
    isDirty: emails.length > 0 || text.trim() !== '',
  };
}

export type InviteEmails = ReturnType<typeof useInviteEmails>;
