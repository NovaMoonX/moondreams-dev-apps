import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { createBrowserRouter } from 'react-router-dom';

import ProtectedRoute from '@routes/ProtectedRoute';
import ErrorBoundary from '@screens/ErrorBoundary';
import Home from '@screens/Home';
import Layout from '@ui/Layout';
import Loading from '@ui/Loading';
import KeepPrerendered from '@/prerender/KeepPrerendered';

export const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <NuqsAdapter>
        <Layout />
      </NuqsAdapter>
    ),
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <Home />,
      },
      {
        path: 'worth-the-wait',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: WorthTheWait } =
            await import('@apps/worth-the-wait');
          return {
            Component: () => (
              <ProtectedRoute appId='worth-the-wait'>
                <WorthTheWait />
              </ProtectedRoute>
            ),
          };
        },
      },
      {
        path: 'nine-lives',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: NineLives } = await import('@apps/nine-lives');
          return {
            Component: () => (
              <ProtectedRoute appId='nine-lives'>
                <NineLives />
              </ProtectedRoute>
            ),
          };
        },
      },
      {
        path: 'waypoint',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: Waypoint } = await import('@apps/waypoint/Waypoint');
          return { Component: Waypoint };
        },
      },
      {
        path: 'a-list',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: AList } = await import('@apps/a-list/AList');
          return { Component: AList };
        },
      },
      {
        path: 'pinch',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: Pinch } = await import('@apps/pinch/Pinch');
          return { Component: Pinch };
        },
      },
      {
        path: 'runway',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: RunwayPage } =
            await import('@apps/runway/RunwayPage');
          return {
            Component: () => (
              <ProtectedRoute appId='runway' allowSignedOut>
                <RunwayPage />
              </ProtectedRoute>
            ),
          };
        },
      },
      {
        path: 'helm',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: Helm } = await import('@apps/helm/Helm');
          return {
            Component: () => (
              <ProtectedRoute appId='helm'>
                <Helm />
              </ProtectedRoute>
            ),
          };
        },
      },
      {
        path: 'going-once',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: GoingOnce } =
            await import('@apps/going-once/GoingOnce');
          return { Component: GoingOnce };
        },
      },
      {
        path: 'waybi/join/:code',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: WaybiJoin } =
            await import('@screens/waybi/WaybiJoin');
          return { Component: WaybiJoin };
        },
      },
      {
        path: 'a-list/shared/:shareId',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: SharedCalendar } =
            await import('@apps/a-list/SharedCalendar');
          return { Component: SharedCalendar };
        },
      },
      {
        path: 'going-once/s/:linkId/:thingId?',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: SalePage } =
            await import('@apps/going-once/SalePage');
          return { Component: SalePage };
        },
      },
      {
        path: 'pinch/shared/:shareId',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: SharedPinch } =
            await import('@apps/pinch/SharedPinch');
          return { Component: SharedPinch };
        },
      },
      // Waybi is a phone app: these are its product page, privacy policy, rules and account deletion page, with its own
      // header and no site menu (Layout's OWN_CHROME_PREFIXES). They arrive prerendered (src/prerender/pages.ts), and
      // KeepPrerendered keeps that HTML on screen while their code loads.
      {
        path: 'waybi',
        HydrateFallback: KeepPrerendered,
        lazy: async () => {
          const { WaybiHome } = await import('@screens/waybi');
          return { Component: WaybiHome };
        },
      },
      {
        path: 'waybi/privacy',
        HydrateFallback: KeepPrerendered,
        lazy: async () => {
          const { WaybiPrivacy } = await import('@screens/waybi');
          return { Component: WaybiPrivacy };
        },
      },
      {
        path: 'waybi/rules',
        HydrateFallback: KeepPrerendered,
        lazy: async () => {
          const { WaybiRules } = await import('@screens/waybi');
          return { Component: WaybiRules };
        },
      },
      {
        path: 'waybi/delete-account',
        HydrateFallback: KeepPrerendered,
        lazy: async () => {
          const { WaybiDeleteAccount } = await import('@screens/waybi');
          return { Component: WaybiDeleteAccount };
        },
      },
      {
        path: 'admin',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: AdminDashboard } =
            await import('@screens/AdminDashboard');
          return {
            Component: () => (
              <ProtectedRoute requireAdmin>
                <AdminDashboard />
              </ProtectedRoute>
            ),
          };
        },
      },
      {
        path: 'connect-assistant',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: ConnectAssistant } =
            await import('@screens/ConnectAssistant');
          return { Component: ConnectAssistant };
        },
      },
      {
        path: 'account',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: Account } = await import('@screens/Account');
          return { Component: Account };
        },
      },
      {
        path: 'share',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: SharedWithYou } =
            await import('@screens/SharedWithYou');
          return { Component: SharedWithYou };
        },
      },
      {
        path: 'unauthorized',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: Unauthorized } =
            await import('@screens/Unauthorized');
          return { Component: Unauthorized };
        },
      },
      {
        path: '*',
        HydrateFallback: Loading,
        lazy: async () => {
          const { default: NotFound } = await import('@screens/NotFound');
          return { Component: NotFound };
        },
      },
    ],
  },
]);
