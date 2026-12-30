import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { WAYBI_PATHS } from '@shared/waybi/copy';

import { WaybiPip } from './WaybiArt';
import { WAYBI_ART_CSS } from './waybiArtCss';
import { WAYBI_SUPPORT_EMAIL } from './waybiContent';
import './waybi.css';

/** Waybi's own header and footer around each of its pages; the site's menu stays out, as on a product's own site. */
export default function WaybiLayout({ children }: { children: ReactNode }) {
  return (
    <div className='waybi-page'>
      <style>{WAYBI_ART_CSS}</style>
      <header className='mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4'>
        <Link
          to={WAYBI_PATHS.home}
          className='flex items-center gap-2.5 !no-underline'
          aria-label='Waybi home'
        >
          <span className='waybi-dusk flex size-11 items-center justify-center rounded-xl'>
            <WaybiPip className='!w-9' />
          </span>
          <span className='font-[Fredoka] text-[28px] font-semibold'>
            waybi
          </span>
        </Link>
        <nav aria-label='Waybi' className='flex flex-wrap items-center gap-1'>
          <Link
            to={`${WAYBI_PATHS.home}#how`}
            className='px-3 py-3 !no-underline'
          >
            How it works
          </Link>
          <Link to={WAYBI_PATHS.privacy} className='px-3 py-3 !no-underline'>
            Privacy
          </Link>
          <Link
            to={`${WAYBI_PATHS.home}#get`}
            className='waybi-solid rounded-full px-4 py-3 font-extrabold !no-underline'
          >
            Get Waybi
          </Link>
        </nav>
      </header>
      <main>{children}</main>
      <footer className='waybi-muted mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-7 gap-y-3 px-5 pt-8 pb-12 text-[15px]'>
        <span>Waybi · A Moondreams Dev app</span>
        <nav
          aria-label='About Waybi'
          className='flex flex-wrap gap-x-5 gap-y-2'
        >
          <Link to={WAYBI_PATHS.privacy}>Privacy policy</Link>
          <Link to={WAYBI_PATHS.rules}>Rules</Link>
          <Link to={WAYBI_PATHS.deleteAccount}>Delete your account</Link>
          <a href={`mailto:${WAYBI_SUPPORT_EMAIL}`}>{WAYBI_SUPPORT_EMAIL}</a>
          <Link to='/'>More Moondreams Dev apps</Link>
        </nav>
      </footer>
    </div>
  );
}
