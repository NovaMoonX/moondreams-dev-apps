import { Smartphone, Play } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import Rich from './Rich';
import { WaybiArt, WaybiPip } from './WaybiArt';
import WaybiLayout from './WaybiLayout';
import { HOW_IT_WORKS, LEVELS, WAYBI_TAGLINE } from './waybiContent';

// Waybi's product page at /waybi: what it does, the way to get it, and the privacy promise, with the same
// drawings as the app's intro. Waybi is in a private beta, so both stores read Coming soon until it's public;
// the store links will come from appConfig/waybi (the release workflows write them), never typed here.

function StoreSoon({ store, Icon }: { store: string; Icon: typeof Play }) {
  return (
    <div className='waybi-outline flex min-h-[52px] items-center gap-3 rounded-full px-5 py-2.5'>
      <Icon className='size-5 shrink-0' aria-hidden='true' />
      <span className='flex flex-col leading-tight'>
        <span className='text-xs font-bold'>Coming soon to</span>
        <span className='text-[17px] font-extrabold'>{store}</span>
      </span>
    </div>
  );
}

export default function WaybiHome() {
  const { hash } = useLocation();
  // The header's How it works and Get Waybi go to #how and #get; React Router changes the hash without scrolling.
  useEffect(() => {
    if (hash)
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <WaybiLayout>
      <section className='mx-auto flex max-w-5xl flex-wrap items-center gap-12 px-5 pt-10 pb-16'>
        <div className='flex min-w-0 flex-[999_1_420px] flex-col gap-5'>
          <span className='waybi-chip self-start rounded-full px-3.5 py-2 text-sm font-extrabold'>
            Private beta
          </span>
          <h1 className='text-[44px] sm:text-[60px]'>{WAYBI_TAGLINE}</h1>
          <p className='waybi-muted max-w-[34rem] text-lg leading-relaxed sm:text-xl'>
            Waybi shows your people where you are, only the ones you pick and
            only as much as you want. Your family can get a note when you get
            home while your partner sees your dot on the map.
          </p>
          <div id='get' className='flex scroll-mt-6 flex-wrap gap-3 pt-1'>
            <StoreSoon store='Google Play' Icon={Play} />
            <StoreSoon store='the App Store' Icon={Smartphone} />
          </div>
          <p className='waybi-muted text-[15px]'>
            Waybi is in a private beta with friends and family for now.
          </p>
        </div>
        <div className='flex flex-[1_1_280px] justify-center'>
          <WaybiArt id='welcome' className='max-w-[340px]' />
        </div>
      </section>

      <section id='how' className='waybi-band scroll-mt-4 px-5 py-16'>
        <div className='mx-auto flex max-w-5xl flex-col gap-14'>
          <h2 className='text-center text-[34px] sm:text-[40px]'>
            How Waybi works
          </h2>
          {HOW_IT_WORKS.map((row, index) => (
            <div
              key={row.art}
              className={join(
                'flex flex-wrap items-center justify-center gap-x-14 gap-y-8',
                index % 2 === 1 && 'flex-row-reverse',
              )}
            >
              <WaybiArt
                id={row.art}
                className='max-w-[460px] min-w-0 flex-[1_1_300px]'
              />
              <div className='flex max-w-[32rem] min-w-0 flex-[999_1_340px] flex-col gap-3.5'>
                <h3 className='text-[28px] sm:text-[30px]'>{row.title}</h3>
                <p className='waybi-muted text-lg leading-relaxed'>
                  <Rich text={row.body} />
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className='mx-auto flex max-w-5xl flex-col gap-8 px-5 py-16'>
        <div className='flex flex-col gap-3 text-center'>
          <h2 className='text-[34px] sm:text-[40px]'>What a circle can see</h2>
          <p className='waybi-muted mx-auto max-w-[36rem] text-lg'>
            You pick one of these for each circle, and you can change it any
            time.
          </p>
        </div>
        <div className='grid grid-cols-1 gap-5 md:grid-cols-3'>
          {LEVELS.map((level) => (
            <div
              key={level.art}
              className='waybi-card flex flex-col gap-4 rounded-[20px] p-4'
            >
              <WaybiArt id={level.art} />
              <div className='flex flex-col gap-1.5 px-1 pb-1'>
                <h3 className='text-[21px]'>{level.title}</h3>
                <p className='waybi-muted text-base leading-relaxed'>
                  {level.body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className='waybi-band px-5 py-16'>
        <div className='mx-auto flex max-w-5xl flex-wrap items-center gap-12'>
          <div className='flex flex-[1_1_240px] justify-center'>
            <div className='waybi-dusk flex size-52 items-center justify-center rounded-full'>
              <WaybiPip className='!w-40' />
            </div>
          </div>
          <div className='flex min-w-0 flex-[999_1_420px] flex-col gap-4'>
            <h2 className='text-[34px] sm:text-[40px]'>
              Your location stays yours
            </h2>
            <ul className='flex list-disc flex-col gap-2.5 pl-6 text-lg leading-relaxed'>
              <li>
                Only people in your circles can see you, and only as much as you
                chose for each circle.
              </li>
              <li>
                The path your day took is kept for 30 days, then it's gone.
              </li>
              <li>No ads, and your location is never sold.</li>
              <li>Leave a circle or delete your account any time.</li>
            </ul>
            <div className='flex flex-wrap gap-3 pt-1'>
              <Link
                to='/waybi/privacy'
                className='waybi-solid flex min-h-12 items-center rounded-full px-5 font-extrabold !no-underline'
              >
                Read the privacy policy
              </Link>
              <Link
                to='/waybi/delete-account'
                className='waybi-outline flex min-h-12 items-center rounded-full px-5 font-extrabold !no-underline'
              >
                Delete your account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </WaybiLayout>
  );
}
