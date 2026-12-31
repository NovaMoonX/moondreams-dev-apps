import { Link } from 'react-router-dom';

import { WAYBI_APP_LABELS } from '@shared/waybi/copy';

import { DocList, DocSection, WaybiDoc } from './WaybiDoc';
import { WAYBI_SUPPORT_EMAIL } from './waybiContent';

// How to delete a Waybi account: the page Google Play's data deletion question links to. Its steps and button names
// match the app's Delete account on Your account (#1660); a change there changes this page in the same PR.

const mail = (
  <a href={`mailto:${WAYBI_SUPPORT_EMAIL}`}>{WAYBI_SUPPORT_EMAIL}</a>
);

export default function WaybiDeleteAccount() {
  return (
    <WaybiDoc
      title='Delete your account'
      intro={
        <p>
          You can delete your Waybi account and everything in it at any time.
        </p>
      }
    >
      <DocSection title='In the app'>
        <ol className='flex list-decimal flex-col gap-1.5 pl-6'>
          <li>
            Open Waybi and go to <strong>{WAYBI_APP_LABELS.yourAccount}</strong>: tap your picture at the
            top right.
          </li>
          <li>
            Tap <strong>{WAYBI_APP_LABELS.deleteAccount}</strong>.
          </li>
          <li>
            Tap <strong>{WAYBI_APP_LABELS.deleteConfirm}</strong> to confirm.
          </li>
        </ol>
        <p>
          Your circles stop seeing you right away, and your account is removed
          within 14 days. Until then you can tap{' '}
          <strong>{WAYBI_APP_LABELS.cancelDeletion}</strong> on{' '}
          <strong>{WAYBI_APP_LABELS.yourAccount}</strong> to keep it.
        </p>
      </DocSection>

      <DocSection title='Without the app'>
        <p>
          Write to {mail} from the email on your account, and we'll delete it
          for you within 14 days.
        </p>
      </DocSection>

      <DocSection title='What is deleted'>
        <DocList>
          <li>Your Waybi profile and your phone number</li>
          <li>Your current spot and the path you took</li>
          <li>Your circle memberships, and circles only you are in</li>
          <li>Shares you made with one person</li>
          <li>
            Your places, unless you chose to keep them in your circles. Places
            you keep show as added by someone who left, without your name.
          </li>
          <li>
            Reports you made, and any made about you, with their pictures
          </li>
        </DocList>
      </DocSection>

      <DocSection title='If you use other Moondreams Dev apps'>
        <p>
          Waybi shares one sign-in with the{' '}
          <Link to='/'>Moondreams Dev apps</Link> website. If you've signed in
          there too, that sign-in stays so your other apps keep working, while
          your phone number and everything in Waybi are removed.
        </p>
      </DocSection>

      <DocSection title='Deleting only some of it'>
        <p>
          You can leave a circle or take a break in the app at any time. For
          anything else, write to {mail}.
        </p>
      </DocSection>

      <DocSection title='What may be kept'>
        <p>
          Some of your account details are also in our daily backups, which are
          kept for 14 days, so they&apos;re gone from those within 14 days after
          your account is removed. Emails you send us are kept in our inbox for
          as long as we need them to answer you.
        </p>
      </DocSection>
    </WaybiDoc>
  );
}
