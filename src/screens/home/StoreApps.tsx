import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppLogo from '@/components/AppLogo';
import SectionHeader from '@/components/SectionHeader';
import { getAppPlatforms, STORE_APP_REGISTRY } from '@lib/app';
import type { AppPlatform } from '@lib/types/appCatalog';
import { LIST_CARD_CLASS } from '@ui/siteSurface';

// The apps that aren't web apps: each is installed from an app store (a phone today, maybe a watch or a car later)
// and opens its product page here rather than running in the browser. Named for where they come from, not for a
// device, so the section holds whatever kind comes next (owner, Dec 21); its filter chips arrive with a second kind.

const DEVICE_LABEL: Record<Exclude<AppPlatform, 'web'>, string> = {
  mobile: 'Android and iPhone',
};

function StoreApps() {
  if (STORE_APP_REGISTRY.length === 0) return null;
  return (
    <section className='space-y-3' aria-labelledby='store-apps-title'>
      <div id='store-apps-title'>
        <SectionHeader
          title='From the app stores'
          subtitle='Apps you install on a device. Each opens its own page.'
        />
      </div>
      <nav
        aria-label='From the app stores'
        className={join(LIST_CARD_CLASS, 'flex flex-col')}
      >
        {STORE_APP_REGISTRY.map((app) => {
          const devices = getAppPlatforms(app)
            .filter((platform): platform is 'mobile' => platform !== 'web')
            .map((platform) => DEVICE_LABEL[platform])
            .join(', ');
          return (
            <Link
              key={app.id}
              to={app.path}
              className='hover:bg-muted/60 flex min-h-16 items-center gap-3 px-4 py-3 transition-none'
            >
              <AppLogo appId={app.id} className='size-11 rounded-xl' />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='text-foreground font-semibold'>
                  {app.name}
                </span>
                <span className='text-muted-foreground truncate text-sm'>
                  {devices}
                </span>
              </span>
              <ChevronRight
                className='text-muted-foreground size-5 shrink-0'
                aria-hidden='true'
              />
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

export default StoreApps;
