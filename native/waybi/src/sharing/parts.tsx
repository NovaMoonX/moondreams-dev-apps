import { cn } from '@moondreams/native-ui';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { breakIsOpenEnded, memberShows } from '@/data/breakTimes';
import type { Sees } from '@/data/shareTimes';
import type { CircleMember } from '@/data/sharing';

// The pieces of the Sharing tab, drawn as the canvas board ScreenWhoSees draws them: a tinted pill for a time or for
// Arrive & leave, a dot and coloured words for what shows a dot, and muted words for a break or Nothing.

/** "9:00 PM" today, "Tue 9:00 PM" on another day this week (a share runs at most 7 days). */
export function clockAt(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date(nowMs).toDateString()) return time;
  return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

/** The board's short form for a break's end: "9 PM", "9:30 PM". */
const shortClock = (ms: number, nowMs: number) => clockAt(ms, nowMs).replace(/:00(?=\s|$)/, '');

/** A tinted pill: "Until 9:00 PM", "Arrive & leave". */
export function Pill({ children }: { children: string }) {
  return (
    <View className='bg-secondary rounded-full px-2.5 py-1'>
      <Text className='font-sans-extrabold text-secondary-foreground text-[13px]'>{children}</Text>
    </View>
  );
}

/**
 * A dot and its words. Green is kept for Live, as the map keeps it (owner, Dec 21: the green dot is only for someone
 * at Live); On the map takes the plum.
 */
function Dot({ live, children }: { live: boolean; children: string }) {
  return (
    <View className='flex-row items-center gap-1.5'>
      <View className={cn('size-2 rounded-full', live ? 'bg-live' : 'bg-primary')} />
      <Text className={cn('font-sans-extrabold text-[13px]', live ? 'text-live' : 'text-primary')}>{children}</Text>
    </View>
  );
}

const Quiet = ({ children }: { children: string }) => (
  <Text className='font-sans-bold text-muted-foreground text-[13px]'>{children}</Text>
);

/** What one viewer sees of the person now. */
export function SeesLabel({ sees }: { sees: Sees }) {
  if (sees === 'live') return <Dot live>Live</Dot>;
  if (sees === 'spot') return <Dot live={false}>On the map</Dot>;
  return <Pill>Arrive &amp; leave</Pill>;
}

/** What a circle sees of the person now, from their own member record there, as the rules decide it. */
export function CircleSeesLabel({ me, nowMs }: { me: CircleMember; nowMs: number }) {
  const shows = memberShows(me, nowMs);
  const goLiveEnds = me.goLive && me.goLive.until > nowMs ? me.goLive.until : null;
  if (shows === 'onBreak')
    return (
      <Quiet>
        {breakIsOpenEnded(me.breakUntil)
          ? "Break until you're back"
          : `Break until ${shortClock(me.breakUntil!, nowMs)}`}
      </Quiet>
    );
  if (shows === 'nothing') return <Quiet>Nothing</Quiet>;
  if (shows === 'live' || shows === 'goLive')
    return <Dot live>{goLiveEnds && me.level !== 'stream' ? `Live until ${clockAt(goLiveEnds, nowMs)}` : 'Live'}</Dot>;
  if (shows === 'spot') return <Dot live={false}>On the map</Dot>;
  return <Pill>Arrive &amp; leave</Pill>;
}

/** "YOUR CIRCLES": the board's small capitals over a card. */
export function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole='header' className='font-sans-extrabold text-muted-foreground mt-1 text-[13px]'>
      {children.toUpperCase()}
    </Text>
  );
}

/** The board's rounded card, its rows split by a hairline. */
export function Card({ children }: { children: ReactNode[] }) {
  return (
    <View className='bg-muted rounded-[20px] px-4'>
      {children.map((child, index) => (
        <View key={index}>
          {index > 0 ? <View className='bg-border h-px' /> : null}
          {child}
        </View>
      ))}
    </View>
  );
}

/** "Kai and Sam", "Kai, Mom and Sam". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
