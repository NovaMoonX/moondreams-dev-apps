import { Button, Screen } from '@moondreams/native-ui';
import { WAYBI_URLS } from '@shared/waybi/copy';
import { router } from 'expo-router';
import { Heart, type LucideIcon, MapPin, Shield, UserRound } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { FitArt } from '@/art/FitArt';
import { WaybiArt } from '@/art/WaybiArt';
import { useAuth } from '@/auth/AuthProvider';
import { signOut } from '@/auth/signIn';
import { BreakFromAll } from '@/circles/BreakFromAll';
import { useShowError } from '@/debug/DebugDetails';
import { news } from '@/news/news';
import { RULE_POINTS, type RulesIcon } from '@/rules/rulesModel';
import { agreeToRules } from '@/rules/rulesOk';

// A few rules first (words approved Dec 28, the drawing on top Dec 31): once after signing in and before anything else, and again only when the
// rules change in a way that matters. Both stores ask for it. The way on is **I agree**. Nobody is held here: someone
// already in Waybi can take a break from their circles, and anyone can sign out or delete their account (Apple 5.1.1(v)).

const ICONS: Record<RulesIcon, LucideIcon> = { spot: MapPin, shield: Shield, heart: Heart, person: UserRound };

const WIDTH = 'w-full max-w-[560px] self-center';

/** The drawing gives way before the rules do: smaller at larger text, and to what a short screen has left. */
const RULES_ART = { ratio: 342 / 250, minHeight: 96 };
const LARGE_TEXT = 1.15;

export default function Rules() {
  const { user } = useAuth();
  const showError = useShowError();
  const { fontScale } = useWindowDimensions();
  const deletion = usePendingDeletion(user?.uid ?? null);
  const [isLeaving, setIsLeaving] = useState(false);
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');

  // One thing at a time: What's new waits for the next time they open Waybi, as it does after a missing permission.
  useEffect(() => news.hold(), []);

  const agree = () => {
    if (user) agreeToRules(user.uid);
  };
  const readAll = () =>
    void Linking.openURL(WAYBI_URLS.rules).catch((error: unknown) =>
      showError('Couldn’t open the rules. Check your connection and try again.', error),
    );
  const leave = async () => {
    setIsLeaving(true);
    await signOut().catch((error: unknown) => showError('Couldn’t sign you out. Try again.', error));
    setIsLeaving(false);
  };

  return (
    <Screen
      className='pt-4'
      footer={
        <View className={`${WIDTH} gap-2`}>
          <Pressable
            testID='read-full-rules'
            accessibilityRole='link'
            onPress={readAll}
            className='min-h-11 items-center justify-center active:opacity-70'
          >
            <Text className='font-sans-extrabold text-primary text-base'>Read the full rules</Text>
          </Pressable>
          <Button testID='agree-to-rules' size='full' onPress={agree}>
            I agree
          </Button>
          <BreakFromAll after='After you agree' testID='rules-break' />
          <View className='flex-row flex-wrap justify-center gap-x-2'>
            <Button testID='rules-sign-out' variant='tertiary' loading={isLeaving} onPress={() => void leave()}>
              Sign out
            </Button>
            <Button testID='rules-delete-account' variant='tertiary' onPress={() => router.push('/delete-account')}>
              {deletion.pending ? 'Cancel deletion' : 'Delete account'}
            </Button>
          </View>
        </View>
      }
    >
      <View className={`${WIDTH} flex-1 gap-4`}>
        <FitArt {...RULES_ART} maxWidth={fontScale > LARGE_TEXT ? 190 : 260}>
          <WaybiArt id='rulesBoard' />
        </FitArt>
        <Text accessibilityRole='header' className='font-title text-foreground text-center text-[28px] leading-[34px]'>
          A few rules first
        </Text>
        <View className='gap-3'>
          {RULE_POINTS.map(({ icon, text }) => {
            const Icon = ICONS[icon];
            return (
              <View key={icon} className='flex-row items-start gap-3.5'>
                <Icon size={20} color={ink} strokeWidth={2} style={{ marginTop: 2 }} />
                <Text className='text-foreground min-w-0 flex-1 font-sans text-base leading-6'>{text}</Text>
              </View>
            );
          })}
        </View>
        <Text className='font-sans-extrabold text-foreground text-base'>Break a rule, and we can close your account.</Text>
      </View>
    </Screen>
  );
}
