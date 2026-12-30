import { type ReactNode, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';

import { useNoIndex } from '@/hooks/useNoIndex';
import { pictureAddress } from '@/lib/app/pictureAddress';
import {
  androidIntentLink,
  appJoinLink,
  cleanInviteCode,
  formatInviteCode,
  inviteUrl,
  isInviteCode,
} from '@shared/waybi/invite';
import { WAYBI_TAGLINE } from '@shared/waybi/copy';

import WaybiLayout from './WaybiLayout';

// The page an invite link opens when Waybi isn't on the phone, or on a computer (owner, Dec 22: a real link people can
// tap, with a web page that sends them to the app). On a phone with Waybi, Android App Links and iOS universal links
// open the app before this page loads. It shows only the code from the link: never the circle's name or members,
// since anyone a message is forwarded to can open it.

type Platform = 'android' | 'ios' | 'other';

const getPlatform = (): Platform => {
  const agent = navigator.userAgent;
  if (/android/i.test(agent)) return 'android';
  if (/iphone|ipad|ipod/i.test(agent)) return 'ios';
  return 'other';
};

/** Where the Open in Waybi button goes: an intent on Android (back here if Waybi is missing), the app link on iPhone. */
const getOpenLink = (code: string, platform: Platform) => {
  if (platform !== 'android') return appJoinLink(code);
  const back = `${inviteUrl(code)}?app=missing`;
  return androidIntentLink(code, back);
};

/**
 * How someone without Waybi gets the test, by phone (owner, Dec 27: family joins through Google Play's internal test
 * and TestFlight). Waybi isn't in either store's search yet, so every way in goes through the person who invited them.
 */
const GET_STEPS: Record<'android' | 'ios', { title: string; steps: ReactNode[] }> = {
  android: {
    title: 'On Android',
    steps: [
      <>
        Send the person who invited you the Google email on this phone. To
        see it, open the Play Store and tap your picture.
      </>,
      <>They add you to the Waybi test and send you its join link.</>,
      <>Open that link, join the test, and install Waybi from Google Play.</>,
    ],
  },
  ios: {
    title: 'On iPhone',
    steps: [
      <>
        Get <strong>TestFlight</strong> from the App Store. It&apos;s
        Apple&apos;s free app for trying new apps.
      </>,
      <>Ask the person who invited you for Waybi&apos;s TestFlight link.</>,
      <>
        Open that link on your iPhone, then tap <strong>Accept</strong> and{' '}
        <strong>Install</strong>.
      </>,
    ],
  },
};

function GetSteps({ platform }: { platform: 'android' | 'ios' }) {
  const { title, steps } = GET_STEPS[platform];
  return (
    <div className='flex flex-col gap-2'>
      <h3 className='text-lg font-extrabold'>{title}</h3>
      <ol className='flex list-decimal flex-col gap-2 pl-6 leading-relaxed'>
        {steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

export default function WaybiJoin() {
  useNoIndex();
  const { code: raw = '' } = useParams();
  const [searchParams] = useSearchParams();
  const code = cleanInviteCode(raw);
  const isValid = isInviteCode(code);
  const isAppMissing = searchParams.get('app') === 'missing';
  const platform = getPlatform();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(formatInviteCode(code));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    setTimeout(() => setCopyState('idle'), 4000);
  };

  return (
    <WaybiLayout>
      <div className='mx-auto flex w-full max-w-xl flex-col gap-10 px-6 pt-4 pb-8 sm:pt-8'>
        <img
          src={pictureAddress('/banners/by-app/banner-waybi.png')}
          alt={`Waybi. ${WAYBI_TAGLINE}`}
          width={1024}
          height={500}
          className='w-full rounded-3xl'
        />

        {isValid ? (
          <>
            <div className='flex flex-col gap-3'>
              <h1 className='text-[34px]'>
                You&apos;re invited to a circle on Waybi
              </h1>
              <p className='waybi-muted text-lg leading-relaxed'>
                Open the invite in Waybi to see who&apos;s in it and join.
              </p>
            </div>

            <section
              aria-labelledby='waybi-invite-code'
              className='waybi-band flex flex-col items-center gap-4 rounded-3xl px-6 pt-8 pb-6'
            >
              <div
                id='waybi-invite-code'
                className='waybi-muted text-sm font-semibold'
              >
                Your invite code
              </div>
              <div className='waybi-code font-[Fredoka] text-4xl font-semibold tracking-[0.15em] select-all'>
                {formatInviteCode(code)}
              </div>
              <button
                type='button'
                onClick={copyCode}
                className='waybi-outline min-h-11 rounded-full px-5 text-[15px] font-extrabold'
              >
                {copyState === 'copied' ? 'Copied' : 'Copy the code'}
              </button>
              <p aria-live='polite' className='waybi-muted text-sm empty:-mt-4'>
                {copyState === 'failed'
                  ? "Couldn't copy it. Press and hold the code to select it."
                  : ''}
              </p>
            </section>

            {platform === 'other' ? (
              <p className='text-lg leading-relaxed'>
                Open this link on your phone to join in Waybi, or type the code
                in Waybi under <strong>Join with an invite</strong>.
              </p>
            ) : (
              <div className='flex flex-col gap-3'>
                <a
                  href={getOpenLink(code, platform)}
                  className='waybi-solid flex min-h-14 items-center justify-center rounded-full px-6 text-lg font-extrabold !no-underline'
                >
                  Open in Waybi
                </a>
                {platform === 'ios' ? (
                  <p className='waybi-muted text-center text-sm'>
                    This opens Waybi if it&apos;s on this iPhone. If it
                    isn&apos;t, Safari can&apos;t open it.
                  </p>
                ) : null}
              </div>
            )}

            <section className='waybi-divider flex flex-col gap-4 border-t pt-10'>
              <h2 className='text-2xl'>
                {isAppMissing
                  ? "Waybi isn't on this phone yet"
                  : "Don't have Waybi yet?"}
              </h2>
              <p className='leading-relaxed'>
                Waybi is a test app for friends and family for now, so you
                won&apos;t find it by searching the store. Here&apos;s how to
                get it:
              </p>
              {platform === 'other' ? (
                <>
                  <GetSteps platform='android' />
                  <GetSteps platform='ios' />
                </>
              ) : (
                <GetSteps platform={platform} />
              )}
              <p className='leading-relaxed'>
                Once Waybi is on your phone, come back to this link, or type
                the code under <strong>Join with an invite</strong>.
              </p>
            </section>
          </>
        ) : (
          <div className='flex flex-col gap-3'>
            <h1 className='text-[34px]'>
              This invite link isn&apos;t complete
            </h1>
            <p className='waybi-muted text-lg leading-relaxed'>
              Ask the person who invited you to send the link again, or to read
              you the six-character code.
            </p>
          </div>
        )}
      </div>
    </WaybiLayout>
  );
}
