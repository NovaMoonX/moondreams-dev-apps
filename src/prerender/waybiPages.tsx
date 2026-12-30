import type { ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';

import { WAYBI_PATHS } from '@shared/waybi/copy';
import {
  WaybiDeleteAccount,
  WaybiHome,
  WaybiPrivacy,
  WaybiRules,
} from '@screens/waybi';

import { PRERENDERED_PAGES, type PrerenderedPage } from './pages';

// The screen drawn for each prerendered page (src/prerender/pages.ts); scripts/prerenderPages.mjs renders them.
const SCREENS: Record<string, ComponentType> = {
  [WAYBI_PATHS.home]: WaybiHome,
  [WAYBI_PATHS.privacy]: WaybiPrivacy,
  [WAYBI_PATHS.rules]: WaybiRules,
  [WAYBI_PATHS.deleteAccount]: WaybiDeleteAccount,
};

export const PAGES = PRERENDERED_PAGES;

// eslint-disable-next-line react-refresh/only-export-components -- built only for scripts/prerenderPages.mjs, never hot-reloaded
export function render(page: PrerenderedPage) {
  const Page = SCREENS[page.path];
  if (!Page) throw new Error(`No screen for ${page.path}`);
  return renderToString(
    <StaticRouter location={page.path}>
      <Page />
    </StaticRouter>,
  );
}
