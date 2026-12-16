import { useState, type ReactNode } from 'react';

import { Mail } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import EmailAddressText from '@/components/emailForwarding/EmailAddressText';
import { EMAIL_FORWARDING_WORDS } from '@/components/emailForwarding/emailForwardingWords';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import LinkedText from '@/components/LinkedText';
import Subview from '@/components/Subview';
import { withoutStyleRules } from '@/utils/emailUtils';
import { formatDateTime } from '@/utils/formatUtils';

interface EmailMessageSheetProps {
  from: string;
  subject: string;
  /** When it reached the address, an instant shown in local time. */
  receivedAt: number;
  /** The lines the server kept as an excerpt, shown behind "View the email" with any style sheet a sender wrote into its text taken out; the row is left out when nothing readable is left and no whole text was kept. */
  text: string;
  /** The whole email's readable text when the server kept it, shown in place of the excerpt; null or omitted when none was kept. */
  wholeText?: string | null;
  onClose: () => void;
  /** What the app did with it ("Added to your list"), with its reason when there is one. */
  outcome?: ReactNode;
  /** The app's actions on it (open the record, filter out more like it), usually an `ActionGroup`. */
  children?: ReactNode;
  /** Icon buttons on the title's line (an app's eye that shows private text). */
  headerActions?: ReactNode;
  /** Draws subject and text through the app's own treatment, such as masking; default plain. */
  renderText?: (text: string) => ReactNode;
  /** Replaces the sheet's title ("Email"). */
  title?: string;
}

interface EmailHeaderProps {
  from: string;
  subject: string;
  receivedAt: number;
  renderText: (text: string) => ReactNode;
}

function EmailHeader({
  from,
  subject,
  receivedAt,
  renderText,
}: EmailHeaderProps) {
  return (
    <dl className='border-border bg-card grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-2xl border p-4 text-sm'>
      <dt className='text-muted-foreground'>{EMAIL_FORWARDING_WORDS.from}</dt>
      <dd className='min-w-0 break-words'>
        {ADDRESS.test(from) ? <EmailAddressText address={from} /> : from}
      </dd>
      <dt className='text-muted-foreground'>
        {EMAIL_FORWARDING_WORDS.subject}
      </dt>
      <dd className='min-w-0 font-medium break-words'>
        {renderText(subject || EMAIL_FORWARDING_WORDS.noSubject)}
      </dd>
      <dt className='text-muted-foreground'>
        {EMAIL_FORWARDING_WORDS.received}
      </dt>
      <dd className='min-w-0 break-words'>{formatDateTime(receivedAt)}</dd>
    </dl>
  );
}

const ADDRESS = /^[^\s<>@]+@[^\s<>@]+$/;

const splitSender = (from: string) => {
  const named = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/.exec(from.trim());
  const name = named?.[1].replace(/^"|"$/g, '').trim() ?? '';
  return { name, address: named?.[2] ?? from.trim() };
};

// A company's name is its domain's first word, not the mailbox ("receipts@amctheatres.com" is A).
const senderInitial = (name: string, address: string) =>
  (name || (address.split('@')[1] ?? address)).charAt(0).toUpperCase() || '?';

function EmailReading({
  from,
  subject,
  receivedAt,
  text,
  isExcerpt,
  renderText,
}: Omit<EmailHeaderProps, 'from'> & {
  from: string;
  text: string;
  isExcerpt: boolean;
}) {
  const { name, address } = splitSender(from);
  return (
    <div className='space-y-5'>
      {isExcerpt && (
        <InlineNotice tone='info'>
          {EMAIL_FORWARDING_WORDS.excerptNote}
        </InlineNotice>
      )}
      <article className='space-y-5'>
        <h2 className='text-xl leading-snug font-semibold break-words'>
          {renderText(subject || EMAIL_FORWARDING_WORDS.noSubject)}
        </h2>
        <div className='flex items-center gap-3'>
          <span
            aria-hidden
            className='bg-primary/15 text-primary dark:text-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-base font-semibold'
          >
            {senderInitial(name, address)}
          </span>
          <div className='min-w-0 text-sm'>
            <p className='font-medium break-words'>
              {name ||
                (ADDRESS.test(address) ? (
                  <EmailAddressText address={address} />
                ) : (
                  address
                ))}
            </p>
            <p className='text-muted-foreground break-words'>
              {name !== '' && ADDRESS.test(address) && (
                <>
                  <EmailAddressText address={address} />
                  {' · '}
                </>
              )}
              {formatDateTime(receivedAt)}
            </p>
          </div>
        </div>
        <div className='border-border border-t pt-5'>
          {renderText === identity ? (
            <LinkedText text={text} className='text-[15px] leading-relaxed' />
          ) : (
            <div className='text-[15px] leading-relaxed break-words whitespace-pre-line'>
              {renderText(text)}
            </div>
          )}
        </div>
      </article>
    </div>
  );
}

const identity = (value: string): ReactNode => value;

/** A drawer that looks like an email: From, Subject and Received, what the app did with it, then "View the email" (the kept text on its own screen) and the app's actions. */
function EmailMessageSheet({
  from,
  subject,
  receivedAt,
  text,
  wholeText = null,
  onClose,
  outcome,
  children,
  headerActions,
  renderText = identity,
  title = EMAIL_FORWARDING_WORDS.emailTitle,
}: EmailMessageSheetProps) {
  const [isEmailShown, setIsEmailShown] = useState(false);
  const shownText = withoutStyleRules(wholeText ?? text);
  const isExcerpt = wholeText === null;

  if (isEmailShown && shownText !== '') {
    return (
      <Subview
        overlay
        title={title}
        onClose={() => setIsEmailShown(false)}
        headerAction={headerActions}
      >
        <EmailReading
          from={from}
          subject={subject}
          receivedAt={receivedAt}
          text={shownText}
          isExcerpt={isExcerpt}
          renderText={renderText}
        />
      </Subview>
    );
  }

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={title}
      actions={headerActions}
    >
      <div className='space-y-4 pb-4'>
        <EmailHeader
          from={from}
          subject={subject}
          receivedAt={receivedAt}
          renderText={renderText}
        />
        {outcome}
        {shownText !== '' && (
          <ActionGroup>
            <ActionRow
              isGrouped
              hasChevron
              icon={<Mail />}
              label={EMAIL_FORWARDING_WORDS.showWholeEmail}
              subtitle={EMAIL_FORWARDING_WORDS.showWholeEmailSubtitle}
              onClick={() => setIsEmailShown(true)}
            />
          </ActionGroup>
        )}
        {children}
      </div>
    </FormSheet>
  );
}

export default EmailMessageSheet;
