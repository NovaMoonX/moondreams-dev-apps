import { cn, Screen } from '@moondreams/native-ui';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PageHeader } from '@/circles/parts';

import { type MyReport, statusLook } from './reportModel';
import type { SentRow } from './sentCopy';

// The pieces the report screens share, as drawn for the owner on Dec 27: Back and the title on one row, 24 between
// groups and 8 inside one, no lines between things.

export const useColor = (name: string) => String(useCSSVariable(`--color-${name}`) ?? '');

export function ReportPage({ title, footer, children }: { title: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <Screen className='gap-6 pt-3' footer={footer ? <View className='gap-3'>{footer}</View> : undefined}>
      <PageHeader title={title} isSmall />
      {children}
    </Screen>
  );
}

/** A row to another screen: an icon, its name, what waits there and a chevron. */
export function LinkRow({
  icon: Icon,
  label,
  right,
  hint,
  testID,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  right?: ReactNode;
  /** Read out after the label, for what `right` shows. */
  hint?: string;
  testID: string;
  onPress: () => void;
}) {
  const [primary, muted] = [useColor('primary'), useColor('muted-foreground')];
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      onPress={onPress}
      className='bg-muted min-h-12 flex-row items-center gap-3 rounded-2xl px-3.5 py-2 active:opacity-80'
    >
      <Icon size={20} color={primary} strokeWidth={2} />
      <Text className='font-sans-extrabold text-foreground min-w-0 flex-1 text-[15px]'>{label}</Text>
      {right}
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}

const TONES = {
  plain: { box: 'bg-secondary', text: 'text-secondary-foreground' },
  ask: { box: 'bg-primary', text: 'text-primary-foreground' },
  done: { box: 'bg-live-ring', text: 'text-live' },
} as const;

export function Chip({ label, tone = 'plain' }: { label: string; tone?: keyof typeof TONES }) {
  return (
    <View className={cn('self-start rounded-full px-3 py-1', TONES[tone].box)}>
      <Text className={cn('font-sans-extrabold text-[13px]', TONES[tone].text)}>{label}</Text>
    </View>
  );
}

export const StatusChip = ({ report }: { report: MyReport }) => <Chip {...statusLook(report)} />;

/** A tinted line with an icon: thanks once a report arrived, or that it is still on the phone. */
export function Banner({ icon: Icon, tone, children }: { icon: LucideIcon; tone: 'plain' | 'done'; children: string }) {
  const [live, tint] = [useColor('live'), useColor('secondary-foreground')];
  const isDone = tone === 'done';
  return (
    <View
      accessibilityLiveRegion='polite'
      className={cn('flex-row items-center gap-3 rounded-[18px] p-3.5', isDone ? 'bg-live-ring' : 'bg-secondary')}
    >
      <Icon size={20} color={isDone ? live : tint} strokeWidth={2.5} />
      <Text className={cn('font-sans-bold min-w-0 flex-1 text-[15px]', isDone ? 'text-foreground' : 'text-secondary-foreground')}>
        {children}
      </Text>
    </View>
  );
}

/** Everything in a report, a label and its value on each row. */
export function SentRows({ rows }: { rows: SentRow[] }) {
  return (
    <View className='gap-2.5'>
      {rows.map(({ label, value }) => (
        <View key={label} accessible className='flex-row items-baseline justify-between gap-4'>
          <Text className='text-muted-foreground font-sans max-w-[60%] text-[15px]'>{label}</Text>
          <Text className='font-sans-bold text-foreground min-w-0 shrink text-right text-[15px]'>{value}</Text>
        </View>
      ))}
    </View>
  );
}

/** What Waybi leaves out of a report. */
export function StaysOut({ title, body }: { title: string; body: string }) {
  return (
    <View className='bg-secondary gap-1 rounded-[18px] p-3.5'>
      <Text className='font-sans-extrabold text-secondary-foreground text-[15px]'>{title}</Text>
      <Text className='text-secondary-foreground font-sans text-sm'>{body}</Text>
    </View>
  );
}
