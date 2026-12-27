import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, House, Menu } from 'lucide-react';

import AppLogo from '@components/AppLogo';
import AppMark from '@components/AppMark';
import DebugDetails from '@components/DebugDetails';
import SideSheet from '@components/SideSheet';
import { useAppCatalog } from '@hooks/useAppCatalog';
import { useAppSort } from '@hooks/useAppSort';
import { useAuth } from '@hooks/useAuth';
import { afterBackLayersClose } from '@hooks/useBackHistory';
import {
  APPS_UNREAD_NOTE,
  fitAppListShape,
  getAppResumePath,
  readAppListShape,
  readAppOpenTimes,
  sortApps,
} from '@lib/app';
import type { AppMetadata } from '@lib/types/appCatalog';
import { AppListReveal, AppRowsLoading } from '@ui/AppListLoading';
import IconTile from '@ui/IconTile';
import ThemePicker from '@ui/ThemePicker';

interface AppNavPanelProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

const rowClassName = (isCurrent: boolean) =>
  join(
    'text-foreground! h-14 w-full justify-start gap-3 rounded-xl px-2 text-left text-base font-normal',
    isCurrent && 'bg-primary/10 font-medium',
  );

interface AppRowsProps {
  apps: AppMetadata[];
  currentAppId: string | null;
  here: string;
  goTo: (path: string, close: () => void, isResume?: boolean) => void;
  close: () => void;
}

/** Reads when each app was opened as the sheet opens, so a row never jumps while it is on screen. */
function AppRows({ apps, currentAppId, here, goTo, close }: AppRowsProps) {
  const { user } = useAuth();
  const { starredAppIds } = useAppCatalog();
  const [sort] = useAppSort();
  const [openedAt] = useState(() => readAppOpenTimes(user?.uid ?? null));
  const orderedApps = sortApps(apps, starredAppIds, sort, openedAt);

  return (
    <ul className='divide-border/60 divide-y'>
      {orderedApps.map((app) => {
        const isCurrent = currentAppId === app.id;
        const resumePath = getAppResumePath(
          user?.uid ?? null,
          app.id,
          app.path,
        );
        const canRestart = isCurrent && here !== app.path;

        return (
          <li key={app.id}>
            <Button
              type='button'
              variant='tertiary'
              size='stripped'
              aria-current={isCurrent ? 'page' : undefined}
              className={rowClassName(isCurrent)}
              onClick={() =>
                goTo(
                  isCurrent ? app.path : resumePath,
                  close,
                  !isCurrent && resumePath !== app.path,
                )
              }
            >
              <AppLogo appId={app.id} className='size-10 rounded-xl' />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate'>{app.name}</span>
                {canRestart && (
                  <span className='text-muted-foreground truncate text-xs'>
                    Back to start
                  </span>
                )}
              </span>
              {isCurrent && <Check className='text-primary h-5 w-5 shrink-0' />}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** The header's menu: a hamburger that slides in the list of apps (each opens where you last left it), Home, and the theme choice, with the open app's mark beside it. */
function AppNavPanel({ isOpen, onOpenChange }: AppNavPanelProps) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { apps, loading, unreadReason } = useAppCatalog();
  const { user, loading: isAuthLoading } = useAuth();
  const [lastShape] = useState(readAppListShape);
  const shape = fitAppListShape(
    lastShape,
    isAuthLoading ? null : user !== null,
  );

  const isHome = pathname === '/';
  const expectedCount = shape.starred + shape.others;
  const isListShown = loading ? expectedCount > 0 : apps.length > 0;
  const currentApp =
    apps.find(
      (app) => pathname === app.path || pathname.startsWith(`${app.path}/`),
    ) ?? null;

  const here = `${pathname}${search}`;
  const goTo = (path: string, close: () => void, isResume = false) => {
    if (path === here) {
      close();
      return;
    }
    afterBackLayersClose(() =>
      navigate(path, { state: isResume ? { resumed: true } : null }),
    );
  };

  return (
    <>
      <Button
        type='button'
        variant='base'
        size='sm'
        aria-label='Open menu'
        aria-haspopup='dialog'
        aria-expanded={isOpen}
        className='-ml-2.5 h-10 w-10 p-0'
        onClick={() => onOpenChange(true)}
      >
        <Menu className='h-5 w-5' />
      </Button>
      {currentApp && <AppMark appId={currentApp.id} className='size-7' />}
      <SideSheet
        isOpen={isOpen}
        onClose={() => onOpenChange(false)}
        onOpen={() => onOpenChange(true)}
        title='Apps'
        footer={<ThemePicker />}
      >
        {(close) => (
          <nav aria-label='Apps' className='space-y-4'>
            <ul>
              <li>
                <Button
                  type='button'
                  variant='tertiary'
                  size='stripped'
                  aria-current={isHome ? 'page' : undefined}
                  className={rowClassName(isHome)}
                  onClick={() => goTo('/', close)}
                >
                  <IconTile>
                    <House className='size-5' />
                  </IconTile>
                  <span className='min-w-0 flex-1 truncate'>Home</span>
                  {isHome && (
                    <Check className='text-primary h-5 w-5 shrink-0' />
                  )}
                </Button>
              </li>
            </ul>
            {!loading && apps.length === 0 && unreadReason !== null && (
              <div className='space-y-3 px-2'>
                <p className='text-muted-foreground text-sm'>
                  {APPS_UNREAD_NOTE}
                </p>
                <DebugDetails message={unreadReason} />
              </div>
            )}
            {isListShown && (
              <div className='space-y-1'>
                <h3 className='text-foreground px-2 text-base font-semibold'>
                  Your apps
                </h3>
                <AppListReveal
                  isLoading={loading}
                  loading={<AppRowsLoading count={expectedCount} />}
                >
                  <AppRows
                    apps={apps}
                    currentAppId={currentApp?.id ?? null}
                    here={here}
                    goTo={goTo}
                    close={close}
                  />
                </AppListReveal>
              </div>
            )}
          </nav>
        )}
      </SideSheet>
    </>
  );
}

export default AppNavPanel;
