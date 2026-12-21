import { Link } from 'react-router-dom';

import { DocList, DocSection, WaybiDoc } from './WaybiDoc';
import { WAYBI_POLICY_DATE, WAYBI_SUPPORT_EMAIL } from './waybiContent';

// Waybi's privacy policy, the page Google Play and the App Store link to. Every line says what the app does in
// code today or at the beta, never more: a change to what Waybi collects, keeps or sends changes this page and
// WAYBI_POLICY_DATE in the same PR (docs/conventions/security-privacy.md, a privacy claim names what code enforces).

const mail = (
  <a href={`mailto:${WAYBI_SUPPORT_EMAIL}`}>{WAYBI_SUPPORT_EMAIL}</a>
);

export default function WaybiPrivacy() {
  return (
    <WaybiDoc
      title='Privacy policy'
      intro={
        <>
          <p className='waybi-muted text-[15px]'>
            Effective {WAYBI_POLICY_DATE}
          </p>
          <p>
            Waybi lets you share where you are with the people you pick. This
            page says what Waybi collects, who sees it, and how to remove it.
          </p>
        </>
      }
    >
      <DocSection title='What Waybi collects'>
        <DocList>
          <li>
            <strong>Your account:</strong> your name, email address and profile
            photo from Google or Apple when you sign in, and your phone number
            if you add one.
          </li>
          <li>
            <strong>Where you are:</strong> your phone's location, including
            while Waybi is in the background, so your circles stay up to date.
          </li>
          <li>
            <strong>Your places:</strong> the spots you save, like{' '}
            <strong>Home</strong> or <strong>Work</strong>, and when you arrive
            at or leave them.
          </li>
          <li>
            <strong>Your day:</strong> the path your day took, kept for 30 days
            so you and the people you allow can look back.
          </li>
          <li>
            <strong>Your circles:</strong> who is in them, what each circle can
            see, and any break you take.
          </li>
          <li>
            <strong>About the app:</strong> the app's version, your phone's
            type, and a check that each request comes from the real Waybi app.
          </li>
        </DocList>
      </DocSection>

      <DocSection title='Location access'>
        <p>
          Waybi asks for your location when you set it up, and asks again before
          it reads it in the background. It only shares your location with your
          circles, and only as much as you chose for each one. You can turn
          location off in your phone's settings at any time; your circles then
          see when you were last seen.
        </p>
      </DocSection>

      <DocSection title='Who can see what'>
        <p>
          People in your circles see only what you picked for that circle: your
          dot on the map, a note when you arrive at or leave a place, or
          nothing. A share with one person ends at the time you set, at most 7
          days later. A break, a change to what a circle sees, or leaving a
          circle takes effect right away.
        </p>
      </DocSection>

      <DocSection title='How Waybi uses it'>
        <p>
          To show your circles where you are, to send them the notes you
          allowed, to keep your account working and safe, and to fix problems.
          Waybi has no ads, and your location is never sold or used to build an
          advertising profile.
        </p>
      </DocSection>

      <DocSection title='Services Waybi uses'>
        <DocList>
          <li>
            <strong>Google Firebase</strong> stores your account, circles,
            places and location, signs you in, sends the texts with your sign-in
            codes and delivers notifications.{' '}
            <a href='https://policies.google.com/privacy'>
              Google's privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Google Sign-In and Sign in with Apple</strong> share your
            name and email with Waybi when you choose them, and Apple delivers
            notifications on iPhone.{' '}
            <a href='https://www.apple.com/legal/privacy/'>
              Apple's privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Google Play Integrity and Apple App Attest</strong> check
            that requests come from the real app.
          </li>
          <li>
            <strong>Expo</strong> delivers app updates and receives your IP
            address and basic app details, never your account.{' '}
            <a href='https://expo.dev/privacy'>Expo's privacy policy</a>.
          </li>
          <li>
            <strong>OpenFreeMap</strong> draws the map during the beta. It
            receives your IP address and the part of the map on your screen,
            never your location.
          </li>
        </DocList>
      </DocSection>

      <DocSection title='Keeping and deleting'>
        <p>
          Your live spot is replaced each time it updates, and your day's path
          is deleted after 30 days. Everything else is kept while your account
          is open. You can delete your account in the app; within 14 days your
          Waybi data and phone number are removed for good, and until then you
          can cancel. See{' '}
          <Link to='/waybi/delete-account'>Delete your account</Link>.
        </p>
      </DocSection>

      <DocSection title='Children'>
        <p>
          Waybi is not for children under 13, and we don't knowingly collect
          information from them. If you think a child has an account, write to{' '}
          {mail} and we'll delete it.
        </p>
      </DocSection>

      <DocSection title='Changes to this policy'>
        <p>
          When this policy changes, the date at the top changes too, and Waybi
          tells you in the app if the change is significant.
        </p>
      </DocSection>

      <DocSection title='Contact'>
        <p>Questions about your privacy? Write to {mail}.</p>
      </DocSection>
    </WaybiDoc>
  );
}
