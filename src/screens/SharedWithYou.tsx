import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppLogo from '@/components/AppLogo';
import DebugDetails from '@/components/DebugDetails';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import { SubviewHeader } from '@/components/Subview';
import { useAppCatalog } from '@/hooks/useAppCatalog';
import { APPS_UNREAD_NOTE } from '@/lib/app';
import { APP_REGISTRY } from '@/lib/app/app.registry';
import {
  pruneSharedFiles,
  readSharedFiles,
  removeSharedFiles,
  SHARED_PARAM,
  type SharedFiles,
} from '@/lib/sharedFiles';
import Loading from '@/ui/Loading';
import { CANVAS_CLASS, CARD_CLASS } from '@/ui/siteSurface';

const WORDS = {
  title: 'Shared with you',
  sendTo: 'Send it to',
  pictures: (count: number) => `${count} pictures`,
  gone: 'This share isn’t here anymore. Share it again from the other app.',
  failed:
    'The share didn’t come through. Share it again from the other app.',
  noApp: 'None of your apps take this kind of file yet.',
  neverMind: 'Never mind',
  readFailed: 'This share couldn’t be opened on this device.',
};

type Load =
  | { status: 'loading' }
  | { status: 'ready'; share: SharedFiles; preview: string | null }
  | { status: 'gone' }
  | { status: 'failed'; raw: string };

const acceptsAll = (accepts: readonly string[], files: readonly File[]) =>
  files.length > 0 &&
  files.every((file) => accepts.some((kind) => file.type.startsWith(kind)));

const readPreview = (file: File) =>
  file.type.startsWith('image/')
    ? new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      })
    : Promise.resolve(null);

/** What the phone's share sheet handed the site: the picture and the apps that can take it. It always asks, however many apps can. */
function SharedWithYou() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const {
    apps,
    loading: isCatalogLoading,
    unreadReason,
    isAwaitingServer,
  } = useAppCatalog();
  const id = params.get('id');
  const didFail = params.get('failed') !== null;
  const [load, setLoad] = useState<Load>(
    id === null ? { status: 'gone' } : { status: 'loading' },
  );

  useEffect(() => {
    if (id === null) return;
    let isCurrent = true;
    pruneSharedFiles()
      .catch((error: unknown) =>
        console.error('Old shares were not cleared', error),
      )
      .then(() => readSharedFiles(id))
      .then(async (share) =>
        share === null || share.files.length === 0
          ? null
          : { share, preview: await readPreview(share.files[0]) },
      )
      .then(
        (read) => {
          if (!isCurrent) return;
          setLoad(
            read === null ? { status: 'gone' } : { status: 'ready', ...read },
          );
        },
        (error: unknown) => {
          if (isCurrent) setLoad({ status: 'failed', raw: String(error) });
        },
      );
    return () => {
      isCurrent = false;
    };
  }, [id]);

  const leave = () => {
    if (id !== null) {
      void removeSharedFiles(id).catch((error: unknown) =>
        console.error('A share was not cleared', error),
      );
    }
    navigate('/', { replace: true });
  };

  const getBody = () => {
    if (didFail || load.status === 'gone') {
      return (
        <p className='text-muted-foreground text-sm text-pretty'>
          {didFail ? WORDS.failed : WORDS.gone}
        </p>
      );
    }
    if (load.status === 'failed') {
      return (
        <div className='space-y-2'>
          <p className='text-destructive text-sm' role='alert'>
            {WORDS.readFailed}
          </p>
          <DebugDetails message={load.raw} />
        </div>
      );
    }
    if (load.status === 'loading' || isCatalogLoading) return <Loading />;
    const { files } = load.share;
    const visibleIds = new Set(apps.map((app) => app.id));
    const targets = APP_REGISTRY.filter(
      (entry) =>
        entry.shareTarget !== undefined &&
        visibleIds.has(entry.id) &&
        acceptsAll(entry.shareTarget.accepts, files),
    );
    const isUnread = targets.length === 0 && unreadReason !== null;
    if (isUnread && isAwaitingServer) return <Loading />;
    return (
      <>
        <div className={join(CARD_CLASS, 'flex flex-col items-center gap-2')}>
          {load.preview !== null && (
            <img
              src={load.preview}
              alt=''
              className='max-h-36 w-auto rounded-xl object-contain'
            />
          )}
          {files.length > 1 && (
            <p className='text-muted-foreground text-sm'>
              {WORDS.pictures(files.length)}
            </p>
          )}
        </div>
        {isUnread ? (
          <div className='space-y-3 text-center'>
            <p className='text-muted-foreground text-sm text-pretty'>
              {APPS_UNREAD_NOTE}
            </p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
            <DebugDetails message={unreadReason} />
          </div>
        ) : targets.length === 0 ? (
          <p className='text-muted-foreground text-sm text-pretty'>
            {WORDS.noApp}
          </p>
        ) : (
          <SettingsGroup isCard title={WORDS.sendTo}>
            {targets.map((entry) => (
              <SettingsRow
                key={entry.id}
                icon={<AppLogo appId={entry.id} className='size-10' />}
                title={entry.name}
                description={entry.shareTarget?.does}
                hasChevron
                onClick={() =>
                  navigate(
                    `${entry.path}?${SHARED_PARAM}=${encodeURIComponent(load.share.id)}`,
                    { replace: true },
                  )
                }
              />
            ))}
          </SettingsGroup>
        )}
      </>
    );
  };

  return (
    <div className={join('page', CANVAS_CLASS, 'pt-20')}>
      <div className='mx-auto w-full max-w-xl space-y-6'>
        <SubviewHeader title={WORDS.title} onBack={leave} />
        {getBody()}
        <div className='flex justify-center'>
          <Button variant='tertiary' onClick={leave}>
            {WORDS.neverMind}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default SharedWithYou;
