import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useEffect } from 'react';

import { useAppUpdate } from '@hooks/useAppUpdate';
import { useRestartApp } from '@hooks/useRestartApp';
import { SITE_VERSION } from '@lib/app';
import { checkForUpdate } from '@lib/app/appUpdate';

export function VersionLabel() {
  const { canUpdate, isUpdating, liveVersion } = useAppUpdate();
  const update = useRestartApp();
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
          <Button
            size='sm'
            variant='secondary'
            className='relative after:absolute after:-inset-1.5'
            loading={isUpdating}
            onClick={update}
          >
            Update to the latest
          </Button>
        </span>
      )}
    </>
  );
}
