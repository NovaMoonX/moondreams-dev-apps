import { Button, Screen } from '@moondreams/native-ui';
import { BatteryMedium, Bell, CirclePause, Eye, MapPin, ToggleRight, UserCheck, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { PixelRatio, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { getTrackingStatus, isTrackingAvailable } from '../../modules/waybi-tracking';
import { DebugBlock, DebugRow } from '@/debug/DebugBlock';
import { getLastTold, usePermissions } from '@/lib/permissions';
import { Pip } from '@/art/WaybiArt';

// The permission screens' shared layout, as the canvas's ScreenPermission and OnbNotify boards draw it: Pip on the
// lavender disc, the title and why, a card of short lines, and the main button with a quiet "Not now" under it.

const ICONS = {
  people: UserCheck,
  pause: CirclePause,
  battery: BatteryMedium,
  bell: Bell,
  alerts: Eye,
  toggle: ToggleRight,
  pin: MapPin,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

// The boards' 22pt line icons, 2pt strokes, in the ink on the lavender tint.
function Icon({ name }: { name: IconName }) {
  const color = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const Shape = ICONS[name];
  return <Shape size={22} color={color} strokeWidth={2} accessibilityElementsHidden importantForAccessibility='no' />;
}

/** Copy with **names** of other parts of the app, or of the phone's settings, in bold. */
export function Copy({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/).map((part, index) =>
    index % 2 === 1 ? (
      <Text key={index} className='font-sans-extrabold'>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

type Props = {
  title: string;
  body: string;
  lines: { icon: IconName; text: string }[];
  primary: { label: string; onPress: () => void; loading?: boolean };
  /** "Not now", where the screen lets people go on without it. */
  onNotNow?: () => void;
  /** Drawn between Pip and the title (the notifications ask's sample alert). */
  extra?: ReactNode;
  /** The canvas sets the location ask lower on the screen than the notifications ask. */
  top?: 'location' | 'notify';
  /** A quiet way elsewhere, under the card of lines (the blocking screen's **Your account**). */
  below?: ReactNode;
  /**
   * A quiet second way on, under the buttons, where it shows at every phone and text size without scrolling
   * ("I only want to see my people": at larger text, under the card of lines it fell below the screen's edge).
   */
  footerLink?: ReactNode;
};

export function AskScreen({ title, body, lines, primary, onNotNow, extra, top = 'location', below, footerLink }: Props) {
  const bigText = PixelRatio.getFontScale() > 1.15;
  return (
    <Screen
      className={top === 'location' ? 'gap-[22px] px-6 pt-12' : 'gap-5 px-6 pt-7'}
      footer={
        <View className='gap-2'>
          <Button size='full' loading={primary.loading} onPress={primary.onPress}>
            {primary.label}
          </Button>
          {onNotNow ? (
            <Button variant='tertiary' className='w-full' onPress={onNotNow}>
              Not now
            </Button>
          ) : null}
          {footerLink}
        </View>
      }
    >
      {/* Smaller at larger text, so the points under the title still fit above the buttons (OnePlus 12, Dec 27). */}
      <View
        className='bg-secondary items-center justify-center self-center rounded-full'
        style={{ width: bigText ? 120 : 180, height: bigText ? 120 : 180 }}
      >
        <Pip size={bigText ? 92 : 140} />
      </View>
      {extra}
      <View className='gap-2.5'>
        <Text accessibilityRole='header' className='font-title text-foreground text-center text-[30px] leading-[35px]'>
          {title}
        </Text>
        <Text className='text-muted-foreground text-center font-sans text-base leading-6'>
          <Copy text={body} />
        </Text>
      </View>
      <View className='bg-muted gap-[14px] rounded-[22px] p-[18px]'>
        {lines.map((line) => (
          <View key={line.text} className='flex-row items-start gap-3'>
            <Icon name={line.icon} />
            <Text className='text-foreground flex-1 font-sans text-[15px] leading-[21px]'>
              <Copy text={line.text} />
            </Text>
          </View>
        ))}
      </View>
      {below}
      <PermissionDebug />
    </Screen>
  );
}

/** For debug viewers, behind Details: each permission as the phone reports it, the tracker's refusals, what viewers were told. */
function PermissionDebug() {
  return (
    <DebugBlock title='What the phone reports'>
      <PermissionDebugRows />
    </DebugBlock>
  );
}

function PermissionDebugRows() {
  // The tracker's counters live on the native side, read again with each new read of the permissions.
  const state = usePermissions();
  const status = isTrackingAvailable ? getTrackingStatus() : null;
  const told = getLastTold();
  const rows: [string, string][] = [
    ['Location', state?.location ?? 'reading'],
    ['Phone location', state ? (state.phoneLocationOn ? 'on' : 'off') : 'reading'],
    ['Precise', state ? (state.precise ? 'yes' : 'no') : 'reading'],
    ['Notifications', state?.notifications ?? 'reading'],
    ['Motion', state?.motion ?? 'reading'],
    ['Tracking', status?.mode ?? 'not built in'],
    ['errors.permission', String(status?.counters['errors.permission'] ?? 0)],
    [
      'Viewers told',
      told
        ? `${told.reason ?? 'cleared'} at ${new Date(told.at).toLocaleTimeString()}${told.error ? `, failed: ${told.error}` : ''}`
        : 'nothing yet',
    ],
  ];
  return rows.map(([label, value]) => <DebugRow key={label} label={label} value={value} />);
}
