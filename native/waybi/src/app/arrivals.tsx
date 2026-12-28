import { Button, Screen, useToast } from '@moondreams/native-ui';
import { Bell, Clock, Eye, type LucideIcon, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { askLine, circlesToAskAbout, IF_NO, noSaved, onLine, YES_SAVED } from '@/arrivals/arrivalsModel';
import { askCircles } from '@/arrivals/ask';
import { useAuth } from '@/auth/AuthProvider';
import { Copy, goBack, PageHeader, useAndroidBack } from '@/circles/parts';
import { useMinuteClock, useMyCircles } from '@/data/alerts';
import { saveArrivalsAnswer, useArrivalsAnswer } from '@/data/arrivals';
import { useShowError } from '@/debug/DebugDetails';

// "Let your circles know when you arrive?" (owner, Dec 28): asked once from a card on the map, then kept as a row on
// Sharing. Nobody is notified until a yes. It says who, what they get, how long, and what a no shows, before either
// button. Leaving without picking changes nothing.
export default function ArrivalsScreen() {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { answer, error } = useArrivalsAnswer(uid || null);
  const { circles } = useMyCircles(uid);
  const nowMs = useMinuteClock();
  const showError = useShowError();
  const { addToast } = useToast();
  const [saving, setSaving] = useState<boolean | null>(null);
  useAndroidBack(goBack);
  useEffect(() => {
    if (error) showError("Couldn't read your choice. Try again.", error);
  }, [error, showError]);

  const about = circles === null ? null : circlesToAskAbout(askCircles(uid, circles), nowMs);
  const isOn = answer === true;
  const pick = (next: boolean) => {
    setSaving(next);
    saveArrivalsAnswer(uid, next)
      .then(() => {
        addToast({ title: next ? YES_SAVED : noSaved(about ?? []), type: 'success' });
        goBack();
      })
      .catch((failure: unknown) => {
        setSaving(null);
        showError("That isn't saved yet. Check your signal and try again.", failure);
      });
  };
  const isBusy = saving !== null || answer === undefined;

  return (
    <Screen
      className='pt-3'
      footer={
        isOn ? (
          <Button
            testID='arrivals-off'
            size='full'
            variant='outline'
            loading={saving === false}
            disabled={isBusy}
            onPress={() => pick(false)}
          >
            Turn off
          </Button>
        ) : (
          <View className='gap-1'>
            <Button
              testID='arrivals-yes'
              size='full'
              loading={saving === true}
              disabled={isBusy}
              onPress={() => pick(true)}
            >
              Yes, let them know
            </Button>
            <Button
              testID='arrivals-no'
              size='full'
              variant='tertiary'
              loading={saving === false}
              disabled={isBusy}
              onPress={() => pick(false)}
            >
              Not now
            </Button>
          </View>
        )
      }
    >
      <View testID='arrivals-screen' className='gap-4'>
        <PageHeader title={isOn ? 'When you arrive or leave' : 'Let your circles know when you arrive?'} />
        <Text className='text-foreground font-sans text-[15px] leading-[21px]'>
          {about === null || answer === undefined ? ' ' : <Copy text={isOn ? onLine(about) : askLine(about)} />}
        </Text>
        <Fact
          icon={Users}
          title='Who'
          line="Only people in the circle that has the place. You can see who could turn it on, but not who did."
        />
        <Fact
          icon={Bell}
          title='What they get'
          line='Your name, the place and the time, like "Kai arrived at Home".'
        />
        <Fact
          icon={Clock}
          title='How long'
          line="Until you turn it off. Never while you're Hidden or on a break."
        />
        <Fact icon={Eye} title={isOn ? 'If you turn it off' : 'If you say no'} line={IF_NO} />
        <Text className='text-muted-foreground font-sans text-sm leading-5'>
          <Copy text='You can turn off any one place under **Alerts about you** on **Sharing**.' />
        </Text>
      </View>
    </Screen>
  );
}

function Fact({ icon: Icon, title, line }: { icon: LucideIcon; title: string; line: string }) {
  const onTint = String(useCSSVariable('--color-secondary-foreground') ?? '');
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
        <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
        <Text className='text-muted-foreground font-sans text-sm leading-5'>{line}</Text>
      </View>
    </View>
  );
}
