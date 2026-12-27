import { Button } from '@moondreamsdev/dreamer-ui/components';
import { LoaderCircle } from 'lucide-react';
import { useEffect } from 'react';

import { useAppUpdate } from '@hooks/useAppUpdate';
import { useRestartApp } from '@hooks/useRestartApp';
import { SITE_VERSION } from '@lib/app';
import { checkForUpdate, updateToLatest } from '@lib/app/appUpdate';

const PROBLEM_COPY = {
  unreachable: 'Couldn’t update yet. Check your connection and try again.',
  typing: 'Paused because you were typing. Save it, then update.',
};

export function VersionLabel() {
  const { canUpdate, isUpdating, liveVersion, problem } = useAppUpdate();
  const update = useRestartApp(undefined, updateToLatest, 'Update');
  const isNamed = liveVersion !== null && liveVersion !== SITE_VERSION;

  useEffect(() => {
    void checkForUpdate();
  }, []);

  return (
    <>
      Version {SITE_VERSION}
      {!canUpdate && liveVersion === SITE_VERSION && ' (latest)'}
      {canUpdate && (
        <span className='mt-2 flex flex-col items-center gap-2'>
          <span>
            {isNamed ? `Version ${liveVersion} is out` : 'A new version is out'}
          </span>
          {problem && !isUpdating && (
            <span role='status'>{PROBLEM_COPY[problem]}</span>
          )}
          <Button
            size='sm'
            variant='secondary'
            className='relative min-w-28 gap-1.5 after:absolute after:-inset-1.5'
            aria-disabled={isUpdating}
            onClick={isUpdating ? undefined : update}
          >
            {isUpdating && (
              <LoaderCircle
                className='size-4 animate-spin motion-reduce:[animation-duration:2s]'
                aria-hidden='true'
              />
            )}
            {isUpdating ? 'Updating…' : problem === 'unreachable' ? 'Try again' : 'Update'}
          </Button>
        </span>
      )}
    </>
  );
}
