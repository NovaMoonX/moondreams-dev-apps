import { Platform } from 'react-native';
// What the app's safe area says sits at the bottom, beside Android's own readings, for debug users only.
// eslint-disable-next-line no-restricted-imports
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bottomInset } from '@/ui/tabBar';

import { readBottomBars } from '../../modules/waybi-tracking';
import { DebugRow } from './DebugBlock';

const NAV_MODES: Record<number, string> = { 0: 'Three buttons', 1: 'Two buttons', 2: 'Gestures' };
const dp = (value: number) => `${Math.round(value * 10) / 10} dp`;

/**
 * Rows for a DebugBlock: the bottom inset the app reads, what Android reports at the bottom of the screen, and the
 * room the tab bar leaves (owner, Dec 24: on her OnePlus 12 the tab labels were under the buttons, which CI's emulator
 * at her size didn't show; these numbers tell a short reported bar from a layout problem).
 */
export function BottomBarsRows() {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== 'android') return <DebugRow label='Bottom bar' value={`Safe area ${dp(insets.bottom)}`} />;
  const bars = readBottomBars();
  if (!bars) return <DebugRow label='Bottom bar' value={`Safe area ${dp(insets.bottom)}; Android's readings unavailable`} />;
  const rows: [string, string][] = [
    ['Navigation', NAV_MODES[bars.navigationMode] ?? 'Not reported'],
    ['Safe area (app)', dp(insets.bottom)],
    ['Navigation bar', dp(bars.navigationBars)],
    ['Navigation bar, even hidden', dp(bars.navigationBarsIgnoringVisibility)],
    ['Tappable buttons', dp(bars.tappableElement)],
    ['Gesture area', dp(bars.mandatorySystemGestures)],
    ['System bars', dp(bars.systemBars)],
    ['Tab bar leaves', dp(bottomInset(insets.bottom, bars))],
    ['Window height', dp(bars.windowHeight)],
    ['Screen height', dp(bars.displayHeight)],
    ['Density', `${bars.density}x`],
    ['Text size', `${bars.fontScale}x`],
  ];
  return rows.map(([label, value]) => <DebugRow key={label} label={label} value={value} />);
}
