import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppLogo from '@components/AppLogo';
import { APP_REGISTRY_ID_MAP } from '@lib/app';
import { pictureAddress } from '@lib/app/pictureAddress';

interface AppMarkProps {
  appId: string;
  /** Size; a branded mark has no tile, so only the logo fallback uses a corner radius. */
  className?: string;
}

/** An app's see-through brand mark, in its light or dark colours with the site's theme, or its tile logo while the app has no brand yet (docs/conventions/brand.md). */
function AppMark({ appId, className = 'size-7' }: AppMarkProps) {
  const app = APP_REGISTRY_ID_MAP[appId];

  if (!app?.brand) {
    return <AppLogo appId={appId} className={join('rounded-md', className)} />;
  }

  return (
    <span className={join('relative block shrink-0', className)}>
      <img
        src={pictureAddress(`/logos/by-app/${app.id}/mark.svg`)}
        alt=''
        className='size-full dark:hidden'
      />
      <img
        src={pictureAddress(`/logos/by-app/${app.id}/mark-dark.svg`)}
        alt=''
        className='hidden size-full dark:block'
      />
    </span>
  );
}

export default AppMark;
