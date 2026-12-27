import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppToggle from '@/components/AppToggle';
import DebugDetails from '@/components/DebugDetails';
import InlineNotice from '@/components/InlineNotice';
import SectionHeader from '@/components/SectionHeader';
import SortControl from '@/components/SortControl';
import { useAppSort } from '@/hooks/useAppSort';
import { useAuth } from '@/hooks/useAuth';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { clearSignOutNote, readSignOutNote } from '@/lib/auth/signOutNote';
import { useAppCatalog } from '@hooks/useAppCatalog';
import {
  APPS_UNREAD_NOTE,
  APP_DESCRIPTION,
  APP_SORT_OPTIONS,
  APP_TITLE,
  DEFAULT_APP_SORT,
  getAppResumePath,
  fitAppListShape,
  readAppListShape,
  readAppOpenTimes,
  sortApps,
} from '@lib/app';
import type { AppMetadata } from '@lib/types/appCatalog';
import {
  AppCardsLoading,
  AppListReveal,
  AppNoteLoading,
  AppTilesLoading,
} from '@ui/AppListLoading';
import { CANVAS_CLASS, CARD_CLASS } from '@ui/siteSurface';

import AppCard from './home/AppCard';
import AppInfoDrawer from './home/AppInfoDrawer';
import AppTile from './home/AppTile';
import RequestableApps from './home/RequestableApps';
import StoreApps from './home/StoreApps';
import SignedOutAccountList from '@/ui/SignedOutAccountList';

function Home() {
  const { user, loading: isAuthLoading } = useAuth();
  const {
    apps: catalogApps,
    requestableApps,
    loading,
    unreadReason,
    starredAppIds,
    setAppStarred,
  } = useAppCatalog();
  const [sort, setSort] = useAppSort();
  const uid = user?.uid ?? null;
  // Read once per visit: the list changes order only when it next appears.
  const openedAt = useMemo(() => readAppOpenTimes(uid), [uid]);
  const apps = sortApps(catalogApps, starredAppIds, sort, openedAt);
  const navigate = useNavigate();
  const isWide = useMediaQuery().isAtLeast('sm');
  const [isShowingDetails, setIsShowingDetails] = useLocalStoragePreference(
    'home:show-app-details',
    false,
  );
  const [infoAppId, setInfoAppId] = useState<string | null>(null);
  const [signOutNote, setSignOutNote] = useState(readSignOutNote);
  useEffect(() => {
    if (user) clearSignOutNote();
  }, [user]);
  const isGrid = !isWide && !isShowingDetails;
  const infoApp = apps.find((app) => app.id === infoAppId) ?? null;
  const starredApps = apps.filter((app) => starredAppIds.includes(app.id));
  const otherApps = apps.filter((app) => !starredAppIds.includes(app.id));
  const [lastShape] = useState(readAppListShape);
  const shape = fitAppListShape(
    lastShape,
    isAuthLoading ? null : user !== null,
  );
  const counts = loading
    ? shape
    : {
        starred: starredApps.length,
        others: otherApps.length,
        isSignedIn: user !== null,
      };
  const groups =
    counts.starred > 0
      ? [
          { label: 'Starred', apps: starredApps, count: counts.starred },
          { label: 'All apps', apps: otherApps, count: counts.others },
        ]
      : [{ label: null, apps, count: counts.others }];
  const hasApps = counts.starred + counts.others > 0;
  const { ref: listRef, minHeight } = useKeptHeight(
    `home:apps-height:${isGrid ? 'grid' : 'cards'}`,
    !loading,
  );

  const getEmptyNote = () => {
    if (unreadReason !== null) return APPS_UNREAD_NOTE;
    if (!user) {
      return 'No apps generally available. Please sign in to see apps available for your account.';
    }
    return requestableApps.length > 0
      ? 'No apps on your account yet. Ask for one below.'
      : 'No apps available for your account.';
  };
  const emptyNote = getEmptyNote();

  // Starring only matters once there is something to put first.
  const isHintShown =
    isGrid && counts.isSignedIn && counts.others > 1 && counts.starred === 0;

  const requestablePerson = user
    ? {
        uid: user.uid,
        email: user.email ?? null,
        displayName: user.displayName ?? null,
      }
    : null;

  const getHref = (app: AppMetadata) =>
    getAppResumePath(user?.uid ?? null, app.id, app.path);
  const toggleStar = (appId: string) =>
    setAppStarred(appId, !starredAppIds.includes(appId)).catch((error) =>
      console.error('Failed to star app:', error),
    );

  return (
    <div
      className={join('page flex items-center justify-center', CANVAS_CLASS)}
    >
      <div className='w-full max-w-4xl'>
        <header className='mb-10 flex items-center justify-center md:pt-6'>
          <div className='text-foreground/60 text-xs font-medium tracking-[0.24em] uppercase'>
            {APP_TITLE}
          </div>
        </header>

        <main className='space-y-6 text-center'>
          <h1 className='text-foreground text-4xl font-semibold tracking-tight md:text-6xl'>
            For <span className='px-1 font-serif italic'>some</span> moment.
          </h1>
          <p className='text-foreground/70 mx-auto max-w-xl text-base md:text-lg'>
            {APP_DESCRIPTION}
          </p>
          {signOutNote && !user ? (
            <InlineNotice
              tone='success'
              className='mx-auto max-w-xl text-left'
              onDismiss={() => {
                clearSignOutNote();
                setSignOutNote(null);
              }}
            >
              {signOutNote}
            </InlineNotice>
          ) : null}
          <SignedOutAccountList className='mx-auto max-w-2xl text-left' />
        </main>

        {!hasApps ? (
          loading ? (
            <AppListReveal
              isLoading
              loading={<AppNoteLoading note={emptyNote} />}
              className='mx-auto mt-12 max-w-2xl'
            >
              {null}
            </AppListReveal>
          ) : (
            <div className='mx-auto mt-12 max-w-2xl space-y-8 text-left'>
              <div
                className={join(
                  CARD_CLASS,
                  'text-foreground/70 text-center text-sm',
                )}
              >
                {emptyNote}
                {unreadReason !== null && (
                  <DebugDetails message={unreadReason} className='mt-3' />
                )}
              </div>
              <StoreApps />
              {requestablePerson !== null && requestableApps.length > 0 ? (
                <RequestableApps
                  apps={requestableApps}
                  person={requestablePerson}
                />
              ) : null}
            </div>
          )
        ) : (
          <section className='mt-10 text-left'>
            <div ref={listRef} className='space-y-6' style={{ minHeight }}>
              <SectionHeader
                title='Your apps'
                subtitle={
                  isHintShown
                    ? 'Press and hold an app to star it, or turn on Details.'
                    : undefined
                }
                action={
                  <div className='flex items-center gap-3'>
                    {isWide ? null : (
                      <div className='flex items-center gap-2'>
                        <span className='text-muted-foreground text-sm'>
                          Details
                        </span>
                        <AppToggle
                          size='sm'
                          aria-label='Show details'
                          className="after:absolute after:-inset-x-2.5 after:-inset-y-2.5 after:content-['']"
                          checked={isShowingDetails}
                          onCheckedChange={setIsShowingDetails}
                        />
                      </div>
                    )}
                    <SortControl
                      label='Sort apps'
                      options={APP_SORT_OPTIONS}
                      value={sort}
                      defaultValue={DEFAULT_APP_SORT}
                      onChange={setSort}
                      isCompact
                    />
                  </div>
                }
              />
              {groups.map((group) => (
                <div key={group.label ?? 'all'} className='space-y-3'>
                  {group.label ? (
                    <h2 className='text-foreground px-1 text-base font-semibold'>
                      {group.label}
                    </h2>
                  ) : null}
                  <AppListReveal
                    isLoading={loading}
                    loading={
                      isGrid ? (
                        <AppTilesLoading count={group.count} />
                      ) : (
                        <AppCardsLoading count={group.count} />
                      )
                    }
                  >
                    {isGrid ? (
                      <nav
                        aria-label={group.label ?? 'Apps'}
                        className={join(
                          CARD_CLASS,
                          'grid grid-cols-3 gap-x-2 gap-y-4 px-3 py-5 min-[360px]:grid-cols-4',
                        )}
                      >
                        {group.apps.map((app) => (
                          <AppTile
                            key={app.id}
                            app={app}
                            href={getHref(app)}
                            isStarred={starredAppIds.includes(app.id)}
                            onShowInfo={() => setInfoAppId(app.id)}
                          />
                        ))}
                      </nav>
                    ) : (
                      <nav
                        aria-label={group.label ?? 'Apps'}
                        className='grid gap-4 sm:grid-cols-2'
                      >
                        {group.apps.map((app) => (
                          <AppCard
                            key={app.id}
                            app={app}
                            href={getHref(app)}
                            isStarred={starredAppIds.includes(app.id)}
                            onToggleStar={
                              user ? () => toggleStar(app.id) : null
                            }
                          />
                        ))}
                      </nav>
                    )}
                  </AppListReveal>
                </div>
              ))}
              <StoreApps />
              {requestablePerson !== null && requestableApps.length > 0 ? (
                <RequestableApps
                  apps={requestableApps}
                  person={requestablePerson}
                />
              ) : null}
            </div>
          </section>
        )}
      </div>
      <AppInfoDrawer
        app={infoApp}
        isStarred={infoApp !== null && starredAppIds.includes(infoApp.id)}
        onOpen={() => {
          if (infoApp === null) return;
          setInfoAppId(null);
          navigate(getHref(infoApp), { state: { resumed: true } });
        }}
        onToggleStar={
          user && infoApp !== null ? () => toggleStar(infoApp.id) : null
        }
        onClose={() => setInfoAppId(null)}
      />
    </div>
  );
}

export default Home;
