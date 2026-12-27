// Each screen's name for a problem report, by its file under src/app, and what a picture of it can give away. A report
// names the screen this way, never by its address, which can hold a circle's or a person's id. `npm run reports:check`
// fails when a screen has no line here.

/** What a picture of a screen can show, the most private first; the report form says it beside the picture. */
export type PictureShows = 'where' | 'places' | 'people' | 'code' | 'account' | 'nothing';
export type ReportScreen = { name: string; shows: PictureShows };

const screen = (name: string, shows: PictureShows): ReportScreen => ({ name, shows });

export const REPORT_SCREENS: Record<string, ReportScreen> = {
  '(tabs)/history': screen('History', 'where'),
  '(tabs)/map': screen('Map', 'where'),
  '(tabs)/places': screen('Places', 'places'),
  '(tabs)/sharing': screen('Sharing', 'people'),
  account: screen('Your account', 'account'),
  'add-phone': screen('Add your phone number', 'account'),
  'circles/[cid]': screen('A circle', 'people'),
  'circles/[cid]/sees': screen('What a circle sees', 'people'),
  'circles/index': screen('Your circles', 'people'),
  'delete-account': screen('Delete account', 'places'),
  index: screen('Opening', 'nothing'),
  'location-ask': screen('Location question', 'nothing'),
  'location-needed': screen('Location needed', 'nothing'),
  'notify-ask': screen('Notifications question', 'nothing'),
  'onboarding/join': screen('Join with an invite', 'code'),
  'onboarding/photo': screen('Add your photo', 'account'),
  'onboarding/ready': screen('Circle ready', 'code'),
  'onboarding/start': screen('Name your circle', 'people'),
  'onboarding/start-or-join': screen('Start or join a circle', 'nothing'),
  'places/[key]': screen('A place', 'places'),
  'places/add': screen('Add a place', 'places'),
  'places/circles': screen('Who sees a place', 'places'),
  'places/edit': screen('Change a place', 'places'),
  'places/yours': screen('Your places', 'places'),
  'sign-in': screen('Sign in', 'nothing'),
  'sign-in-phone': screen('Sign in by phone', 'account'),
  tracking: screen('Tracking test', 'where'),
  welcome: screen('Welcome', 'nothing'),
};

/** The screen for Expo Router's segments. One it doesn't know is treated as showing where people are. */
export function reportScreen(segments: readonly string[]): ReportScreen {
  const path = segments.join('/');
  return (
    REPORT_SCREENS[path] ??
    REPORT_SCREENS[path === '' ? 'index' : `${path}/index`] ??
    screen('Another screen', 'where')
  );
}
