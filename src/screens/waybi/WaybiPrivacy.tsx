import { Link } from 'react-router-dom';

import { WAYBI_PATHS } from '@shared/waybi/copy';

import { DocList, DocSection, WaybiDoc } from './WaybiDoc';
import { WAYBI_POLICY_DATE, WAYBI_SUPPORT_EMAIL } from './waybiContent';

// Waybi's privacy policy, the page Google Play and the App Store link to. Every line says what the app's code does
// on main, never what is planned: a PR that changes what Waybi collects, keeps, shows or sends changes this page and
// WAYBI_POLICY_DATE too (.claude/rules/waybi.md). Places' data and address search (Geoapify, through our server,
// with the typed text and an area rounded to about 11 km or a spot to about 110 m) are on main (#1685) and now have
// their screens (#1692), so their lines are below; the Live level's data (#1682) gets its lines with its screen PR.
// The map's list names where someone is from OpenFreeMap's map data around them, fetched by the phone (#1874). Leaving a circle and deleting your account
// each ask what happens to your places there (#1695, #1774), and those PRs change the Keeping and deleting lines here
// and on the deletion page. Lines waiting on their
// PR: arrive and leave notes (#1604),
// notifications through Firebase and Apple, and Delete account (#1660, which this page and the deletion page already
// describe). The 30-day path cleanup is on main (#1689, pruneWaybiPoints runs daily), so the path lines say 30 days.
// Backups: Firestore daily, kept 14 days (owner, Dec 21); Realtime Database backups aren't on yet, and get a line when they are.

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
            <strong>Where you are:</strong> your phone&apos;s location,
            including while Waybi is in the background, with how accurate it is
            and how fast you&apos;re going, so your circles stay up to date.
          </li>
          <li>
            <strong>Whether you&apos;re moving:</strong> your phone&apos;s
            motion sensors tell Waybi when you&apos;re still, so it can check
            your location less often and save battery.
          </li>
          <li>
            <strong>Your path:</strong> each spot your phone sends is kept with
            your account for 30 days, and only you can see it.
          </li>
          <li>
            <strong>Your days:</strong> where you stopped and the trips between,
            with each trip&apos;s route, worked out from your path and kept for
            30 days. Only you see them, unless you share your day.
          </li>
          <li>
            <strong>Your photo:</strong> if you add one, a small copy of the
            photo you pick from your phone, kept for your own pin and for each
            circle you&apos;re in. Waybi never uses your camera.
          </li>
          <li>
            <strong>Your places:</strong> the name, address, spot and size of
            each place you add, like Home or Work, and which circles you add it
            to.
          </li>
          <li>
            <strong>When you arrive or leave:</strong> when you get to or leave
            a place that one of your circles hears about, Waybi saves which
            place, the time, and which circles could hear. Only you and
            Waybi&apos;s server can read it, and it holds no spot on the map.
            Nothing is saved when none of your circles can hear, like when
            you&apos;re hidden or on a break.
          </li>
          <li>
            <strong>Your circles:</strong> who is in them, each circle&apos;s
            picture (a ready-made one, or a small copy of a photo the person
            who made it picks), what each circle can see, any break you
            take, and anyone you share with one to one until
            a time you set.
          </li>
          <li>
            <strong>Waybi&apos;s rules:</strong> which{' '}
            <Link to={WAYBI_PATHS.rules}>version of the rules</Link> you agreed
            to, and when. Only you can see it.
          </li>
          <li>
            <strong>People you block:</strong> who they are, by the name they
            had then, and when you blocked them. Only you can see this list.
          </li>
          <li>
            <strong>Problems you report:</strong> your name, what you write, a
            picture of your screen if you add one, and details about your phone
            and how Waybi was running, like its version, signal and battery. The
            app lists all of it before you send. Waybi doesn&apos;t add where
            you are, but a picture can show it.
          </li>
          <li>
            <strong>People you report:</strong> your name, who they are, with
            their name and photo as they are then, what you say is wrong and what
            you write. Waybi doesn&apos;t add where you or they are, or who else
            is in your circles.
          </li>
        </DocList>
      </DocSection>

      <DocSection title='Location and motion access'>
        <p>
          Waybi asks before it reads your location, and asks again before it
          reads it in the background. It asks before it uses your phone&apos;s
          motion sensors too. You can turn either off in your phone&apos;s
          settings at any time; your circles then see when you were last seen.
        </p>
      </DocSection>

      <DocSection title='Who can see what'>
        <p>
          People in your circles see only what you picked for that circle: where
          you are now, with how accurate it is, how fast you&apos;re going and
          whether you&apos;re still, or nothing. People in a circle see the
          places you add to it, with their addresses and your name. Someone who
          can see where you are now can add a place there to that circle, and
          Waybi notifies you when they do. Your photo,
          if you added one, shows on your pin for everyone in your circles,
          whatever they see of you. Everyone in a circle sees its picture, and
          only the person who made the circle can change it. Someone who only
          has an invite doesn&apos;t see it until they join. Nobody but you sees the path you took. If you share your day,
          each person you share it with gets their own copy, cut to what they
          could see of you at the time: routes only from times they saw you at
          Live or On the map, only your places at Arrive &amp; leave, &quot;Took
          a break&quot; or &quot;Hidden&quot; for those times, and nothing from
          before you said yes. A
          share with one person ends at the time you set, at most 7 days later.
          A break, a change to what a circle sees, or leaving a circle takes
          effect right away. A problem you report is read by Waybi&apos;s maker,
          with help from AI, and never by your circles. A report about a person
          is read only by Waybi&apos;s maker, never by AI, and Waybi doesn&apos;t
          tell them.
        </p>
        <p>
          To suggest places, your phone keeps where you stopped for an hour or
          more, and when you were Hidden or on a break, for 7 days. It stays on
          your phone and is never sent anywhere. Turn off Suggest places on your
          account page and your phone keeps none of it and deletes what it
          kept.
        </p>
        <p>
          If you block someone, you stop seeing each other&apos;s location in
          every circle right away, and what you share just with them ends. They
          still see your name and photo in circles you&apos;re both in. Waybi
          doesn&apos;t tell them, though they may notice they can&apos;t see
          you. The person who made a circle can take someone out of it, which
          ends what they and that circle see of each other there.
        </p>
      </DocSection>

      <DocSection title='How Waybi uses it'>
        <p>
          To show your circles where you are, to keep your account working and
          safe, and to fix problems. Waybi has no ads, and your location is
          never sold or used to build an advertising profile.
        </p>
      </DocSection>

      <DocSection title='Services Waybi uses'>
        <DocList>
          <li>
            <strong>Google Firebase</strong> stores your account, circles,
            location and the problems you report, signs you in and sends the
            texts with your sign-in codes.{' '}
            <a href='https://policies.google.com/privacy'>
              Google&apos;s privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Google Sign-In and Sign in with Apple</strong> share your
            name and email with Waybi when you choose them.{' '}
            <a href='https://www.apple.com/legal/privacy/'>
              Apple&apos;s privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Google Drive and Sheets</strong> hold a copy of what people
            report, in private folders only Waybi&apos;s maker can open.
          </li>
          <li>
            <strong>Claude, by Anthropic,</strong> is the AI that helps read
            problem reports and find what went wrong. It never gets a report
            about a person.{' '}
            <a href='https://www.anthropic.com/legal/privacy'>
              Anthropic&apos;s privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Google Play Integrity and Apple App Attest</strong> check
            that each request comes from the real Waybi app.
          </li>
          <li>
            <strong>Expo</strong> delivers app updates and receives your IP
            address and basic app details, never your account.{' '}
            <a href='https://expo.dev/privacy'>Expo&apos;s privacy policy</a>.
          </li>
          <li>
            <strong>OpenFreeMap</strong> sends the map you see, with the names
            on it. It gets your IP address and the part of the map on your
            screen, which is often the area around you, but never who you are.
            To name where each person you can see is, your phone also asks it
            for the map around them, about 1.5 miles across, even when your map
            shows somewhere else.
          </li>
          <li>
            <strong>Geoapify</strong> finds the address you type when you add a
            place, and names the street near a pin you drop. Waybi&apos;s server
            sends it the words you typed and a rough area, or the pin rounded to
            about 360 feet, never who you are.{' '}
            <a href='https://www.geoapify.com/privacy-policy/'>
              Geoapify&apos;s privacy policy
            </a>
            .
          </li>
        </DocList>
      </DocSection>

      <DocSection title='Keeping and deleting'>
        <p>
          Your current spot is replaced each time it updates. Removing your
          photo deletes it and every copy, and leaving a circle deletes your
          copy there. A photo you gave a circle is deleted when you change
          the picture, when you leave, or when the circle is gone. When you leave a circle, you pick whether the places you
          added stay there or go with you. Places that stay show as added by
          someone who left, without your name. Each spot on your path is removed
          about 30 days after your phone sent it, and each time you arrived or
          left a place is removed about 30 days after Waybi saved it. A copy
          of your day for someone is removed after 30 days, when you stop
          sharing your day with them, when you&apos;re no longer in a circle
          together, or when you block them. To cut those copies, Waybi&apos;s
          server keeps when you changed what each circle sees, took a break or
          blocked someone, including a stretch you picked with no signal, for
          31 days. Nobody else can read it. A picture
          in a report is deleted after 30 days and the rest of the report after
          a year. All of it goes sooner if you delete your account, and a report
          about someone also goes when they delete theirs. The copy in Google
          Drive goes the same day, or as soon as Waybi can reach it. The words
          of an answer to you, and the date and reason of a report without any
          name, can stay in the history of a private list. Everything else is
          kept while your account is open. When you delete your account in the
          app, your circles stop seeing you right away, and within 14 days your
          Waybi data and phone number are removed for good. Your places go too,
          unless you chose to keep them in your circles. If someone blocked you,
          that block goes too, unless your sign-in stays for other Moondreams
          Dev apps: then it stays, without your name. Until then you can cancel.
          Daily backups of some account details are kept for 14 days, so those
          copies go within 14 days after that. See{' '}
          <Link to={WAYBI_PATHS.deleteAccount}>Delete your account</Link>.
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
        <p>When this policy changes, the date at the top changes too.</p>
      </DocSection>

      <DocSection title='Contact'>
        <p>Questions about your privacy? Write to {mail}.</p>
      </DocSection>
    </WaybiDoc>
  );
}
