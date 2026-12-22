export interface PushMessage {
  kind: 'tapped' | 'arrived';
  title: string;
  body: string;
  /** The page it opens, on this site: path, query and hash. */
  path: string;
  /** The sender wants it shown in the page when the site is in front, where the browser shows no notification. */
  isShownInPage: boolean;
}

const KINDS: Record<string, PushMessage['kind']> = {
  'notification-clicked': 'tapped',
  'push-received': 'arrived',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const toText = (value: unknown) => (typeof value === 'string' ? value : '');

/** Reads what the messaging worker posts to open pages about a push; null for any other message, and for a push with no page on this site. */
export function readPushMessage(
  data: unknown,
  origin: string,
): PushMessage | null {
  if (!isRecord(data) || data.isFirebaseMessaging !== true) return null;
  const kind = KINDS[toText(data.messageType)];
  const link = isRecord(data.fcmOptions) ? toText(data.fcmOptions.link) : '';
  if (!kind || link === '' || !URL.canParse(link, origin)) return null;
  const url = new URL(link, origin);
  if (url.origin !== origin) return null;
  const notification = isRecord(data.notification) ? data.notification : {};
  return {
    kind,
    title: toText(notification.title),
    body: toText(notification.body),
    path: `${url.pathname}${url.search}${url.hash}`,
    isShownInPage: isRecord(data.data) && data.data.showInPage === 'true',
  };
}
