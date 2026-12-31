// Each screen's name for a problem report, by its file under src/app, and what a picture of it can give away. A report
// names the screen this way, never by its address, which can hold a circle's or a person's id. `npm run reports:check`
// fails when a screen has no line here.

/** What a picture of a screen, with any sheet over it, can show; the report form says each beside the picture. */
export type PictureShows = 'where' | 'places' | 'people' | 'code' | 'account';
export type ReportScreen = { name: string; shows: readonly PictureShows[] };

const screen = (name: string, ...shows: PictureShows[]): ReportScreen => ({
  name,
  shows,
});

export const REPORT_SCREENS: Record<string, ReportScreen> = {
  '(tabs)/history': screen('History', 'where'),
  '(tabs)/map': screen('Map', 'where', 'places'),
  '(tabs)/places': screen('Places', 'places'),
  '(tabs)/sharing': screen('Sharing', 'people'),
  account: screen('Your account', 'account'),
  'add-phone': screen('Add your phone number', 'account'),
  'alerts/[uid]': screen('Alerts about someone', 'people', 'places', 'where'),
  'alerts/index': screen('Alerts about you', 'people', 'places'),
  blocked: screen('People you blocked', 'people'),
  'check-in/[uid]': screen('Answer a check-in', 'people', 'where'),
  'circles/[cid]': screen('A circle', 'people', 'places', 'code'),
  'circles/[cid]/sees': screen('What a circle sees', 'people', 'places'),
  'day-ask/[uid]': screen('Asked to see your day', 'people'),
  'day/[uid]': screen("Someone's day", 'people', 'places', 'where'),
  'delete-account': screen('Delete account', 'places'),
  'history-map': screen('A day on the map', 'people', 'places', 'where'),
  index: screen('Opening'),
  'location-ask': screen('Location question'),
  'location-needed': screen('Location needed'),
  'notify-ask': screen('Notifications question'),
  'share-day': screen('Share your day', 'people'),
  'onboarding/join': screen('Join with an invite', 'people', 'code'),
  'onboarding/photo': screen('Add your photo', 'account'),
  'onboarding/ready': screen('Circle ready', 'people', 'code'),
  'onboarding/start': screen('Name your circle', 'people'),
  'onboarding/start-or-join': screen('Start or join a circle'),
  'places/[key]': screen('A place', 'places', 'people'),
  'places/add': screen('Add a place', 'where', 'places'),
  'places/circles': screen('Who sees a place', 'places', 'people'),
  'places/edit': screen('Change a place', 'where', 'places'),
  'places/from-spot': screen(
    'Add a place where someone is',
    'where',
    'places',
    'people',
  ),
  'places/yours': screen('Your places', 'places'),
  'report/index': screen('Report a problem'),
  'report/person': screen('Report someone', 'people'),
  'report/person-sent': screen('What’s sent about someone', 'people'),
  'report/sent': screen('What’s sent', 'account'),
  'report/thanks': screen('After reporting someone', 'people'),
  'reports/[number]': screen('Your report'),
  'reports/index': screen('Your reports'),
  rules: screen('The rules'),
  'sign-in': screen('Sign in'),
  'sign-in-phone': screen('Sign in by phone', 'account'),
  tracking: screen('Tracking test', 'where'),
  welcome: screen('Welcome'),
  'whats-new': screen("What's new"),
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
