import { generateUuid } from '@/utils/idUtils';

const returning: { token: string | null; host: AskHost | null } = {
  token: null,
  host: null,
};

export type AskHost = 'header' | 'card' | 'day';

/** Notes on the current history entry that `host` had Ask open, before a door leaves it. */
export const markAskReturn = (host: AskHost) => {
  returning.token = generateUuid();
  returning.host = host;
  window.history.replaceState(
    { ...window.history.state, askReturn: returning.token },
    '',
  );
};

/** True once, when the current entry is the one `host` left Ask on. */
export const takeAskReturn = (host: AskHost) => {
  const { askReturn, ...entry } = window.history.state ?? {};
  if (returning.host !== host || askReturn !== returning.token) return false;
  if (returning.token === null) return false;
  returning.token = null;
  window.history.replaceState(entry, '');
  return true;
};
