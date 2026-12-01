import PostalMime from 'postal-mime';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FIELD = 200 * 1024;
/** Kept under the function's request cap, so the email is never bounced for its size. */
const MAX_BODY = 5 * 1024 * 1024;
const SHOWN_IMAGE = /^image\/(png|jpe?g|gif|webp)$/;
const REJECTIONS = {
  403: 'Message not accepted',
  404: 'No such address',
  413: 'Message too large',
};

const ROUTES = {
  runway: (env) => ({ url: env.INGEST_URL, secret: env.INGEST_SECRET }),
  amc: (env) => ({ url: env.A_LIST_INGEST_URL, secret: env.INGEST_SECRET }),
};

const routeFor = (to, env) => {
  const prefix = /^([a-z]+)-/.exec(String(to).trim().toLowerCase())?.[1];
  return prefix && Object.hasOwn(ROUTES, prefix) ? ROUTES[prefix](env) : null;
};

const readResult = (headers, name) => {
  const line = headers
    .filter((header) => header.key === 'authentication-results')
    .map((header) => header.value)
    .join(' ');
  return (
    new RegExp(`\\b${name}=([a-z]+)`, 'i').exec(line)?.[1]?.toLowerCase() ??
    'none'
  );
};

const readDkimDomain = (headers) => {
  const passed = headers
    .filter((header) => header.key === 'authentication-results')
    .flatMap((header) => header.value.split(';'))
    .find((clause) => /^\s*dkim=pass\b/i.test(clause));
  const domain = /\bheader\.d=([a-z0-9.-]+)/i.exec(passed ?? '')?.[1];
  return domain ? domain.toLowerCase().slice(0, 255) : '';
};

const decodeSafely = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const toContentId = (value) =>
  decodeSafely(String(value ?? ''))
    .trim()
    .replace(/^<|>$/g, '')
    .toLowerCase();

/** The email's HTML with each picture it carries inside itself (a `cid:` image, often the logo) written in place, so a picture of the email shows it. */
export const withInlineImages = (html, attachments) => {
  const images = new Map(
    attachments
      .filter((part) => part.contentId && SHOWN_IMAGE.test(part.mimeType ?? ''))
      .map((part) => [
        toContentId(part.contentId),
        `data:${part.mimeType};base64,${part.content}`,
      ]),
  );
  if (images.size === 0) return html;
  return html.replace(
    /cid:([^"'\s)>]+)/gi,
    (whole, id) => images.get(toContentId(id)) ?? whole,
  );
};

const byteLength = (text) => new TextEncoder().encode(text).length;

/** The request body with the fullest HTML that fits: inline pictures written in, then without them, then a readable slice. */
export const toBody = (fields, mail) => {
  const raw = mail.html ?? '';
  const choices = [
    withInlineImages(raw, mail.attachments ?? []),
    raw,
    raw.slice(0, MAX_FIELD),
  ];
  const bodyFor = (html) => JSON.stringify({ ...fields, html });
  const fitting = choices.find((html) => byteLength(bodyFor(html)) <= MAX_BODY);
  return bodyFor(fitting ?? '');
};

export default {
  async email(message, env) {
    if (message.rawSize > MAX_BYTES) {
      message.setReject('Message too large');
      return;
    }
    const route = routeFor(message.to, env);
    if (!route?.url) {
      message.setReject(REJECTIONS[404]);
      return;
    }
    try {
      const mail = await PostalMime.parse(message.raw, {
        attachmentEncoding: 'base64',
      });
      const response = await fetch(route.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-app-email-secret': route.secret,
        },
        body: toBody(
          {
            to: message.to,
            // The envelope sender is the forwarder's (a Gmail rule sends as postmaster@…google.com); the header From is the bank or store.
            from: mail.from?.address || message.from,
            subject: mail.subject ?? '',
            text: (mail.text ?? '').slice(0, MAX_FIELD),
            messageId:
              mail.messageId ?? message.headers.get('message-id') ?? '',
            spf: readResult(mail.headers, 'spf'),
            dkim: readResult(mail.headers, 'dkim'),
            dkimDomain: readDkimDomain(mail.headers),
            receivedAt: Date.now(),
          },
          mail,
        ),
      });
      const reason = REJECTIONS[response.status];
      if (reason) message.setReject(reason);
    } catch {
      // A server error or a message that cannot be read is dropped, never bounced.
    }
  },
};
