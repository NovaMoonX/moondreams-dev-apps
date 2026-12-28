// Generated from packages/shared/src/reports/details.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
// What a problem report says about the phone, besides the person's own words and picture. Everything here is copied
// field by field from a fixed list, never spread from an object, so a location, a name or an id that sits beside a
// field the app reads can't travel along. The person can read the same list before they send.

export type ReportDetails = {
  appVersion: string;
  build: string | null;
  platform: 'android' | 'ios' | 'web';
  systemVersion: string | null;
  /** The model, never the name its owner gave it. */
  phone: string | null;
  /** The screen's name as people know it, never its address: an address can hold an id. */
  screen: string;
  textScale: number | null;
  windowWidth: number | null;
  windowHeight: number | null;
  theme: 'light' | 'dark' | null;
  isOnline: boolean | null;
  locationAccess: 'always' | 'while-using' | 'off' | null;
  isBatterySaverOn: boolean | null;
  /** The code of the last failure shown, such as `functions/unavailable`; never its message, which can name things. */
  errorCode: string | null;
};

const MAX_TEXT = 60;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, MAX_TEXT) : null;
const size = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
const flag = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
  allowed.find((item) => item === value) ?? null;

/** The shapes failures' codes come in: Firebase's own (`functions/not-found`), Expo's (`ERR_…`) and Google sign-in's. */
const ERROR_CODE =
  /^((app|appCheck|app-check|auth|database|firestore|functions|installations|messaging|storage)\/[a-z-]{2,60}|ERR_[A-Z_]{2,60}|DEVELOPER_ERROR)$/;

/** A failure's code when it is one of the known shapes, or null: anything else could be a sentence, a name or an id. */
export const cleanErrorCode = (value: unknown): string | null =>
  typeof value === 'string' && ERROR_CODE.test(value) ? value : null;

/** A phone's model. A phone's own name ("Kai's iPhone") says whose it is, so that shape is refused. */
const phoneModel = (value: unknown): string | null => {
  const model = text(value);
  return model === null || /['’]/.test(model) ? null : model;
};
/** A screen's name; an address (`/circles/…`) can hold an id. */
const screenName = (value: unknown): string => {
  const name = text(value);
  return name === null || name.includes('/') ? 'Unknown' : name;
};

/** The details as they are sent, from whatever the app read. */
export function reportDetails(read: Record<keyof ReportDetails, unknown>): ReportDetails {
  return {
    appVersion: text(read.appVersion) ?? 'unknown',
    build: text(read.build),
    platform: oneOf(read.platform, ['android', 'ios', 'web'] as const) ?? 'web',
    systemVersion: text(read.systemVersion),
    phone: phoneModel(read.phone),
    screen: screenName(read.screen),
    textScale: size(read.textScale),
    windowWidth: size(read.windowWidth),
    windowHeight: size(read.windowHeight),
    theme: oneOf(read.theme, ['light', 'dark'] as const),
    isOnline: flag(read.isOnline),
    locationAccess: oneOf(read.locationAccess, ['always', 'while-using', 'off'] as const),
    isBatterySaverOn: flag(read.isBatterySaverOn),
    errorCode: cleanErrorCode(read.errorCode),
  };
}

/** How the app has been running: counts and battery only. */
export type HealthLog = {
  counters: Record<string, number>;
  countersSinceMs: number | null;
  battery: { atMs: number; levelPct: number; isCharging: boolean }[];
};

const MAX_COUNTERS = 120;
const MAX_BATTERY = 200;
/** Counter names are the app's own dotted words (`kept.moving`); a digit would mean an id or a place got in. */
const COUNTER_NAME = /^[A-Za-z_]{1,60}(\.[A-Za-z_]{1,60}){0,2}$/;

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The app's own log with everything but counts and battery readings left behind: no points, trips or people. */
export function healthLog(read: {
  counters: Record<string, unknown>;
  countersSinceMs: unknown;
  battery: readonly { atMs: unknown; levelPct: unknown; charging: unknown }[];
}): HealthLog {
  return {
    counters: Object.fromEntries(
      Object.entries(read.counters)
        .filter((entry): entry is [string, number] => COUNTER_NAME.test(entry[0]) && isCount(entry[1]))
        .slice(0, MAX_COUNTERS),
    ),
    countersSinceMs: isCount(read.countersSinceMs) ? read.countersSinceMs : null,
    battery: read.battery
      .flatMap(({ atMs, levelPct, charging }) =>
        isCount(atMs) && isCount(levelPct) ? [{ atMs, levelPct, isCharging: charging === true }] : [],
      )
      .sort((a, b) => a.atMs - b.atMs)
      .slice(-MAX_BATTERY),
  };
}
