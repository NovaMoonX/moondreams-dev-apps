import { Button, Screen } from '@moondreams/native-ui';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { getTrackingStatus, isTrackingAvailable } from '../../modules/waybi-tracking';
import { useCanSeeDebugDetails } from '@/debug/debugAccess';
import { getLastTold, usePermissions } from '@/lib/permissions';
import { Pip } from '@/onboarding/Pip';

// The permission screens' shared layout, as the canvas's ScreenPermission and OnbNotify boards draw it: Pip on the
// lavender disc, the title and why, a card of short lines, and the main button with a quiet "Not now" under it.

export type IconName = 'people' | 'pause' | 'battery' | 'bell' | 'alerts' | 'toggle' | 'pin';

function Icon({ name }: { name: IconName }) {
  const stroke = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const line = { fill: 'none', stroke, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const person = (
    <>
      <Circle cx={9} cy={8} r={3.5} {...line} />
      <Path d='M2.5 19c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5' {...line} />
    </>
  );
  const shapes: Record<IconName, ReactNode> = {
    people: (
      <>
        {person}
        <Path d='M16 11l2 2 4-4' {...line} />
      </>
    ),
    pause: (
      <>
        <Circle cx={12} cy={12} r={9} {...line} />
        <Path d='M10 9v6M14 9v6' {...line} />
      </>
    ),
    battery: (
      <>
        <Rect x={3} y={7} width={16} height={10} rx={2} {...line} />
        <Path d='M21 10v4' {...line} />
        <Path d='M6 10h5v4H6z' {...line} />
      </>
    ),
    bell: (
      <>
        <Path d='M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z' {...line} />
        <Path d='M10 20.5a2 2 0 0 0 4 0' {...line} />
      </>
    ),
    alerts: (
      <>
        {person}
        <Path d='M17 8h5M17 12h5' {...line} />
      </>
    ),
    toggle: (
      <>
        <Rect x={2.5} y={7} width={19} height={10} rx={5} {...line} />
        <Circle cx={16.5} cy={12} r={2.5} {...line} />
      </>
    ),
    pin: (
      <>
        <Path d='M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z' {...line} />
        <Circle cx={12} cy={10} r={2.5} {...line} />
      </>
    ),
  };
  return (
    <Svg width={22} height={22} viewBox='0 0 24 24' accessibilityElementsHidden importantForAccessibility='no'>
      {shapes[name]}
    </Svg>
  );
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
};

export function AskScreen({ title, body, lines, primary, onNotNow, extra, top = 'location' }: Props) {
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
        </View>
      }
    >
      <View className='bg-secondary size-[180px] items-center justify-center self-center rounded-full'>
        <Pip size={140} />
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
      <PermissionDebug />
    </Screen>
  );
}

/** For debug viewers: each permission as the phone reports it, the tracker's refusals, and what viewers were told. */
function PermissionDebug() {
  const canSee = useCanSeeDebugDetails();
  return canSee ? <PermissionDebugRows /> : null;
}

function PermissionDebugRows() {
  // The tracker's counters live on the native side, read again with each new read of the permissions.
  const state = usePermissions();
  const status = isTrackingAvailable ? getTrackingStatus() : null;
  const told = getLastTold();
  const rows: [string, string][] = [
    ['Location', state?.location ?? 'reading'],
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
  return (
    <View className='border-border gap-1 rounded-[18px] border p-4'>
      <Text className='font-sans-extrabold text-muted-foreground text-xs'>Debug: what the phone reports</Text>
      {rows.map(([label, value]) => (
        <View key={label} className='flex-row justify-between gap-4'>
          <Text className='text-muted-foreground font-sans text-xs'>{label}</Text>
          <Text selectable className='font-sans-semibold text-foreground flex-shrink text-right text-xs'>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}
