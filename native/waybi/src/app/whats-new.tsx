import { Button, Screen } from '@moondreams/native-ui';
import { type Href, router } from 'expo-router';
import {
  CircleArrowUp,
  Eye,
  HeartHandshake,
  House,
  type LucideIcon,
  MapIcon,
  MapPin,
  Moon,
  Shield,
  Sparkles,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react-native';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { GroupHeading, PageHeader } from '@/circles/parts';
import { type NewsIcon, WHATS_NEW, type WhatsNewEntry } from '@/constants/whatsNew';
import { news } from '@/news/news';
import { BreakIcon } from '@/ui/BreakIcon';

// What's new: every version and what it brought, newest first. Opened from the card on the map and from its row on
// Your account, and opening it puts the card away. From 0.1.4 on, each version starts with what changed in what others
// see of you.

const ICONS: Record<NewsIcon, LucideIcon> = {
  break: BreakIcon,
  checkIn: HeartHandshake,
  dark: Moon,
  eye: Eye,
  live: Zap,
  map: MapIcon,
  offline: WifiOff,
  people: Users,
  pin: MapPin,
  place: House,
  shield: Shield,
  sparkles: Sparkles,
  update: CircleArrowUp,
};

/** Back to the tabs already open under this page: pushed, they would open a second time, map and all. */
const TABS = ['/map', '/places', '/sharing'];

/** "Dec 25", read as the day itself, so no time zone moves it. */
function dayOf(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function Entry({ entry }: { entry: WhatsNewEntry }) {
  const onTint = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const Icon = ICONS[entry.icon];
  const { open } = entry;
  return (
    <View className='flex-row gap-3.5'>
      <View
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
        className='bg-secondary size-10 items-center justify-center rounded-xl'
      >
        <Icon size={20} color={onTint} strokeWidth={2} />
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>{entry.title}</Text>
        <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>{entry.description}</Text>
        {open ? (
          <Button
            variant='outline'
            size='sm'
            className='mt-2.5 self-start'
            onPress={() =>
              TABS.includes(open.href) ? router.dismissTo(open.href as Href) : router.push(open.href as Href)
            }
          >
            {open.label}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

export default function WhatsNew() {
  const onTint = String(useCSSVariable('--color-secondary-foreground') ?? '');
  useEffect(() => news.close(), []);
  return (
    <Screen className='pt-3'>
      <View testID='whats-new' className='gap-4'>
        <PageHeader title="What's new" />
        {WHATS_NEW.map((release, at) => (
          <View
            key={release.version}
            testID={at === 0 ? 'whats-new-newest' : at === 1 ? 'whats-new-older' : undefined}
            className='gap-4 pb-4'
          >
            <GroupHeading>{`Version ${release.version} · ${dayOf(release.date)}`}</GroupHeading>
            {release.whoSeesYou ? (
              <View
                testID={at === 0 ? 'who-sees-you-newest' : undefined}
                className='bg-secondary flex-row items-center gap-3 rounded-2xl px-4 py-3'
              >
                <Eye size={18} color={onTint} strokeWidth={2} />
                <Text className='font-sans-bold text-secondary-foreground min-w-0 flex-1 text-[15px]'>
                  {release.whoSeesYou}
                </Text>
              </View>
            ) : null}
            {release.entries.map((entry) => (
              <Entry key={entry.title} entry={entry} />
            ))}
          </View>
        ))}
      </View>
    </Screen>
  );
}
