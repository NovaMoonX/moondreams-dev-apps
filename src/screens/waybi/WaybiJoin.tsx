import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useNoIndex } from '@/hooks/useNoIndex';
import {
  androidIntentLink,
  appJoinLink,
  cleanInviteCode,
  formatInviteCode,
  inviteUrl,
  isInviteCode,
} from '@shared/waybi/invite';
import { WAYBI_TAGLINE } from '@shared/waybi/copy';

// The page an invite link opens when Waybi isn't on the phone, or on a computer (owner, Dec 22: a real link people can
// tap, with a web page that sends them to the app). On a phone with Waybi, Android App Links and iOS universal links
// open the app before this page loads. It shows only the code from the link: never the circle's name or members,
// since anyone a message is forwarded to can open it.

// Waybi's plum, and its light dusk for dark mode, where the plum would be too dark to read.
const PLUM_TEXT = 'text-[#463A5E] dark:text-[#C8BCE0]';
const PLUM_BUTTON =
  'bg-[#463A5E] text-white dark:bg-[#C8BCE0] dark:text-[#1D1828]';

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

function StoreSoon({ store }: { store: string }) {
  return (
    <div className='border-border flex min-h-14 items-center rounded-2xl border px-5 py-2.5'>
      <div className='leading-tight'>
        <div className='text-muted-foreground text-xs'>Coming soon to</div>
        <div className='font-semibold'>{store}</div>
      </div>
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
    <main className='mx-auto flex w-full max-w-xl flex-col gap-10 px-6 pt-8 pb-16 sm:pt-12'>
      <img
        src='/banners/by-app/banner-waybi.png'
        alt={`Waybi. ${WAYBI_TAGLINE}`}
        width={1024}
        height={500}
        className='w-full rounded-3xl'
      />

      {isValid ? (
        <>
          <div className='flex flex-col gap-3'>
            <h1 className='text-3xl leading-tight font-bold'>
              You&apos;re invited to a circle on Waybi
            </h1>
            <p className='text-muted-foreground text-lg leading-relaxed'>
              Open the invite in Waybi to see who&apos;s in it and join.
            </p>
          </div>

          <section
            aria-labelledby='waybi-invite-code'
            className='bg-muted/40 flex flex-col items-center gap-4 rounded-3xl px-6 pt-8 pb-6'
          >
            <div
              id='waybi-invite-code'
              className='text-muted-foreground text-sm font-semibold'
            >
              Your invite code
            </div>
            <div
              className={`font-mono text-4xl font-bold tracking-[0.15em] select-all ${PLUM_TEXT}`}
            >
              {formatInviteCode(code)}
            </div>
            <Button variant='outline' size='sm' onClick={copyCode}>
              {copyState === 'copied' ? 'Copied' : 'Copy the code'}
            </Button>
            <p
              aria-live='polite'
              className='text-muted-foreground text-sm empty:-mt-4'
            >
              {copyState === 'failed'
                ? "Couldn't copy it. Press and hold the code to select it."
                : ''}
            </p>
          </section>

          {platform === 'other' ? (
            <p className='text-lg leading-relaxed'>
              Open this link on your phone to join in Waybi, or type the code in
              Waybi under <strong>Join with an invite</strong>.
            </p>
          ) : (
            <div className='flex flex-col gap-3'>
              <a
                href={getOpenLink(code, platform)}
                className={`flex min-h-14 items-center justify-center rounded-full px-6 text-lg font-bold !no-underline ${PLUM_BUTTON}`}
              >
                Open in Waybi
              </a>
              {platform === 'ios' ? (
                <p className='text-muted-foreground text-center text-sm'>
                  This opens Waybi if it&apos;s on this iPhone. If it
                  isn&apos;t, Safari can&apos;t open it.
                </p>
              ) : null}
            </div>
          )}

          <section className='border-border flex flex-col gap-4 border-t pt-10'>
            <h2 className='text-xl font-bold'>
              {isAppMissing
                ? "Waybi isn't on this phone yet"
                : "Don't have Waybi yet?"}
            </h2>
            <p className='leading-relaxed'>
              Waybi is in a private beta with friends and family for now. Ask
              the person who invited you to add you as a tester. Once Waybi is
              on your phone, come back to this link or type the code under{' '}
              <strong>Join with an invite</strong>.
            </p>
            <div className='flex flex-wrap gap-3 pt-2'>
              <StoreSoon store='Google Play' />
              <StoreSoon store='the App Store' />
            </div>
          </section>
        </>
      ) : (
        <div className='flex flex-col gap-3'>
          <h1 className='text-3xl leading-tight font-bold'>
            This invite link isn&apos;t complete
          </h1>
          <p className='text-muted-foreground text-lg leading-relaxed'>
            Ask the person who invited you to send the link again, or to read
            you the six-character code.
          </p>
        </div>
      )}

      <footer className='text-muted-foreground border-border border-t pt-6 text-sm'>
        Waybi · A Moondreams Dev app
      </footer>
    </main>
  );
}
