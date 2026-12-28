import { healthLog, type HealthLog, reportDetails, type ReportDetails } from '@shared/reports/details';
import * as Application from 'expo-application';
import { Appearance, Dimensions, PixelRatio, Platform } from 'react-native';

import { APP_VERSION } from '@/constants/version';

import { getBatteryLog, getTrackingStatus, isTrackingAvailable } from '../../modules/waybi-tracking';

// Everything a report says about the phone, read here and cleaned by `reportDetails` and `healthLog`, which copy only
// the fields they know. **What's sent** shows the same details, so what a person reads there is what goes.

const BATTERY_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

/** Never throws: a phone whose tracking can't be read is one more thing to report. */
function readTracking() {
  try {
    return isTrackingAvailable ? getTrackingStatus() : null;
  } catch {
    return null;
  }
}

/** The model, never the phone's own name, which often holds its owner's. iOS gives no model without another module. */
function phoneModel(): string | null {
  if (Platform.OS !== 'android') return 'iPhone';
  const { Brand, Model } = Platform.constants;
  return Model.toLowerCase().startsWith(Brand.toLowerCase()) ? Model : `${Brand} ${Model}`;
}

export function readDetails(about: { screen: string; errorCode: string | null; isOnline: boolean | null }): ReportDetails {
  const window = Dimensions.get('window');
  const tracking = readTracking();
  return reportDetails({
    ...about,
    appVersion: APP_VERSION,
    build: Application.nativeBuildVersion,
    platform: Platform.OS,
    systemVersion: String(Platform.OS === 'android' ? Platform.constants.Release : Platform.Version),
    phone: phoneModel(),
    textScale: PixelRatio.getFontScale(),
    windowWidth: window.width,
    windowHeight: window.height,
    theme: Appearance.getColorScheme(),
    locationAccess: tracking?.locationAccess,
    isBatterySaverOn: tracking?.powerSave,
  });
}

/** Waybi's own counts and the battery over the last days. */
export function readLog(): HealthLog {
  const tracking = readTracking();
  try {
    return healthLog({
      counters: tracking?.counters ?? {},
      countersSinceMs: tracking?.countersSinceMs,
      battery: getBatteryLog(Date.now() - BATTERY_DAYS_MS),
    });
  } catch {
    return healthLog({ counters: {}, countersSinceMs: null, battery: [] });
  }
}
