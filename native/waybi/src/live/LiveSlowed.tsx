import { Button, Sheet } from '@moondreams/native-ui';
import { useFocusEffect } from 'expo-router';
import { BatteryLow, Settings2 } from 'lucide-react-native';
import { type ReactNode, useCallback, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { TellCard } from '@/components/TellCard';
import { useShowError } from '@/debug/DebugDetails';
import { SpeedIcon } from '@/ui/SpeedIcon';

import { type MyLive, type MyLiveChoice, myLiveWords } from './myLive';
import { chooseNormalSpeed } from './myLiveStore';

/**
 * Says this person's own Live is slowed, and why, when they open Waybi (#2088; Nova's pick, Dec 31: in plain words, with
 * no button). A tap opens what they can do (MyLiveSheet). `onClose` is left out in the circle list, where someone looking
 * at their own "Live slowed" finds it again.
 */
export function MyLiveCard({
  live,
  testID = 'my-live-card',
  className,
  onOpen,
  onClose,
}: {
  live: MyLive;
  testID?: string;
  className?: string;
  onOpen: () => void;
  onClose?: () => void;
}) {
  const ink = String(useCSSVariable('--color-primary') ?? '');
  const { title, body, more } = myLiveWords(live);
  return (
    <TellCard
      testID={testID}
      surface='list'
      className={className}
      icon={<SpeedIcon isNormal={live.isKept} size={22} color={ink} strokeWidth={2.1} />}
      title={title}
      body={body}
      more={more}
      onOpen={onOpen}
      onClose={onClose}
    />
  );
}

/** What one of the two buttons does, with the picture that's on it. */
function Choice({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <View accessible className='flex-row items-center gap-4'>
      <View className='bg-secondary size-10 items-center justify-center rounded-full'>{icon}</View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
        <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>{body}</Text>
      </View>
    </View>
  );
}

/** Android's power saving page, else the phone's battery page, else Waybi's own settings: some phones lack the first. */
const openBatterySettings = () =>
  Linking.sendIntent('android.settings.BATTERY_SAVER_SETTINGS')
    .catch(() => Linking.sendIntent('android.intent.action.POWER_USAGE_SUMMARY'))
    .catch(() => Linking.openSettings());

/** Whether the sheet is open. Leaving the tab closes it, as the map's other sheets, so it isn't waiting on the way back. */
export function useMyLiveSheet() {
  const [isOpen, setIsOpen] = useState(false);
  useFocusEffect(useCallback(() => () => setIsOpen(false), []));
  return { isOpen, open: () => setIsOpen(true), close: () => setIsOpen(false) };
}

/** The reason, what each choice does, and the 5% line. **Okay** changes nothing. */
export function MyLiveSheet({ live, isOpen, onClose }: { live: MyLive | null; isOpen: boolean; onClose: () => void }) {
  const showError = useShowError();
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const strong = String(useCSSVariable('--color-primary') ?? '');
  const buttonInk = String(useCSSVariable('--color-foreground') ?? '');
  // Kept while it slides away, since plugging in ends the slowdown and its words with it.
  const [last, setLast] = useState(live);
  if (live !== null && live !== last) setLast(live);
  const shown = live ?? last;
  if (shown === null) return null;
  const words = myLiveWords(shown);
  const { other } = words;
  const icon = (act: MyLiveChoice['act'], color: string) =>
    act === 'settings' ? (
      <Settings2 size={20} color={color} strokeWidth={2} />
    ) : (
      <SpeedIcon isNormal={act === 'keep'} size={20} color={color} strokeWidth={2} />
    );

  const choose = async (act: MyLiveChoice['act']) => {
    onClose();
    try {
      if (act === 'settings') await openBatterySettings();
      else await chooseNormalSpeed(act === 'keep');
    } catch (error) {
      showError(
        act === 'settings' ? "Couldn't open your phone's battery settings." : "Couldn't change your Live. Try again.",
        error,
      );
    }
  };

  return (
    <Sheet
      isOpen={isOpen && live !== null}
      onClose={onClose}
      title={words.title}
      scroll
      footer={
        <View className='gap-2'>
          <Button testID='my-live-okay' size='full' onPress={onClose}>
            Okay
          </Button>
          {other ? (
            <Button
              testID={`my-live-${other.act}`}
              size='full'
              variant='outline'
              icon={icon(other.act, buttonInk)}
              onPress={() => void choose(other.act)}
            >
              {other.title}
            </Button>
          ) : null}
        </View>
      }
    >
      <View testID='my-live-sheet' className='gap-4 pb-2'>
        <Text className='text-muted-foreground font-sans text-base'>{words.why}</Text>
        {other ? (
          <>
            <Choice icon={<SpeedIcon isNormal={shown.isKept} size={20} color={ink} strokeWidth={2} />} title='Okay' body={words.stay} />
            <Choice icon={icon(other.act, ink)} title={other.title} body={other.body} />
          </>
        ) : (
          <Text className='text-muted-foreground font-sans text-base'>{words.stay}</Text>
        )}
        {words.floor ? (
          <View testID='my-live-floor' accessible className='bg-muted flex-row items-center gap-4 rounded-2xl px-4 py-3'>
            <BatteryLow size={22} color={strong} strokeWidth={2.1} />
            <Text className='font-sans-extrabold text-foreground min-w-0 flex-1 text-[15px] leading-[21px]'>{words.floor}</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
