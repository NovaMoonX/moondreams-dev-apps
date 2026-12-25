// Where "Update Waybi" sends someone: the store link the release published for their platform, or, if none was
// published, the platform's own way in, so the update screen always has a button (owner, Dec 25: "Keep these screens
// actionable"). Android opens Waybi's Play page by its app id, which shows the update to internal testers too; an iPhone
// opens the TestFlight app, where testers update until Waybi is in the App Store.

export const PLAY_PAGE = 'https://play.google.com/store/apps/details?id=';
export const TESTFLIGHT_APP = 'itms-beta://';

/** The link for "Update Waybi": the published one when it's a real link, else the platform's fallback. */
export function storeLinkFor(platform: string, published: unknown, appId: string): string {
  if (typeof published === 'string' && /^(https:\/\/|itms-beta:\/\/|itms-apps:\/\/|market:\/\/)/.test(published)) {
    return published;
  }
  return platform === 'ios' ? TESTFLIGHT_APP : `${PLAY_PAGE}${appId}`;
}

/** If the link can't be opened (no TestFlight app yet), a web page that leads there: TestFlight's own App Store page. */
export function webFallbackFor(platform: string, appId: string): string {
  return platform === 'ios' ? 'https://apps.apple.com/app/testflight/id899247664' : `${PLAY_PAGE}${appId}`;
}
