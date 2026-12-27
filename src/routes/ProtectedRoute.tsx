import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import DebugDetails from '@components/DebugDetails';
import { useAppCatalog } from '@hooks/useAppCatalog';
import { useAuth } from '@hooks/useAuth';
import { savePostLoginRedirect } from '@lib/postLoginRedirect';
import Loading from '@ui/Loading';
import { CANVAS_CLASS, CARD_CLASS } from '@ui/siteSurface';

type ProtectedRouteProps = {
  appId?: string;
  requireAdmin?: boolean;
  /** Lets a signed-out visitor reach the page, which then decides what it shows them. */
  allowSignedOut?: boolean;
  children: ReactNode;
};

function ProtectedRoute({
  appId,
  requireAdmin = false,
  allowSignedOut = false,
  children,
}: ProtectedRouteProps) {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const {
    apps,
    loading: catalogLoading,
    unreadReason,
    isAwaitingServer,
  } = useAppCatalog();
  const location = useLocation();

  if (authLoading || (catalogLoading && !(allowSignedOut && !user))) {
    return <Loading />;
  }

  if (allowSignedOut && !user) {
    return <>{children}</>;
  }

  if (requireAdmin) {
    if (!user || !isAdmin) {
      return <Navigate to='/' replace />;
    }

    return <>{children}</>;
  }

  if (appId) {
    const hasAccess = apps.some((app) => app.id === appId) || isAdmin;

    if (!hasAccess) {
      if (user && unreadReason !== null) {
        if (isAwaitingServer) return <Loading />;

        return (
          <div
            className={join(
              'page flex items-center justify-center px-4',
              CANVAS_CLASS,
            )}
          >
            <div
              className={join(
                CARD_CLASS,
                'text-foreground/70 w-full max-w-md space-y-4 text-center text-sm',
              )}
            >
              <p className='text-balance'>
                Couldn’t load this app. It opens here on its own once the
                connection is back.
              </p>
              <Button onClick={() => window.location.reload()}>
                Try again
              </Button>
              <DebugDetails message={unreadReason} />
            </div>
          </div>
        );
      }

      if (user) {
        return <Navigate to='/unauthorized' replace />;
      }
      savePostLoginRedirect(
        location.pathname + location.search + location.hash,
      );
      return <Navigate to='/' replace />;
    }
  }

  return <>{children}</>;
}

export default ProtectedRoute;
