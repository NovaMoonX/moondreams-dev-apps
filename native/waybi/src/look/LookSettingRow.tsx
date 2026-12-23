import { Button, cn, Sheet } from '@moondreams/native-ui';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useShowError } from '@/debug/DebugDetails';

import { LOOK_SETTINGS, type LookSetting, settingCopy } from './lookModel';
import { answerLook, setLookSetting } from './looks';

/**
 * Whether `name` may look at the signed-in person: a summary row with the choice and what it means, which opens the
 * three choices (Ask me, Always allow, Never). Picking Never also stops a Look of theirs that is running.
 */
export function LookSettingRow({
  me,
  viewer,
  name,
  setting,
  looking,
}: {
  me: string;
  viewer: string;
  name: string;
  setting: LookSetting | null;
  looking: boolean;
}) {
  const showError = useShowError();
  const [open, setOpen] = useState(false);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const shown = settingCopy(setting ?? 'ask', name);

  const pick = async (next: LookSetting) => {
    setOpen(false);
    try {
      await setLookSetting(me, viewer, next);
      if (next === 'never' && looking) await answerLook(viewer, 'stop');
    } catch (error) {
      showError(`Couldn't change whether ${name} can look. Try again.`, error);
    }
  };

  return (
    <>
      <Pressable
        testID='look-setting-row'
        accessibilityRole='button'
        accessibilityLabel={`Can ${name} look at you: ${shown.label}. ${shown.line} Tap to change.`}
        disabled={setting === null}
        onPress={() => setOpen(true)}
        className='bg-muted min-h-[64px] flex-row items-center gap-3 rounded-[18px] px-4 py-3'
      >
        <View className='min-w-0 flex-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>{setting ? shown.label : ' '}</Text>
          <Text className='text-muted-foreground font-sans text-sm'>{setting ? shown.line : ' '}</Text>
        </View>
        <ChevronRight size={16} color={muted} strokeWidth={2.5} />
      </Pressable>
      <Sheet
        isOpen={open}
        onClose={() => setOpen(false)}
        title={`Can ${name} look at you?`}
        description='A look shows them where you are right now, Live, for a few minutes.'
        footer={
          <Button variant='tertiary' className='w-full' onPress={() => setOpen(false)}>
            Done
          </Button>
        }
      >
        <View accessibilityRole='radiogroup' className='gap-2 pb-2'>
          {LOOK_SETTINGS.map((choice) => {
            const picked = choice === (setting ?? 'ask');
            const copy = settingCopy(choice, name);
            return (
              <Pressable
                key={choice}
                testID={`look-setting-${choice}`}
                accessibilityRole='radio'
                accessibilityState={{ checked: picked }}
                accessibilityLabel={`${copy.label}. ${copy.line}`}
                onPress={() => void pick(choice)}
                className={
                  picked
                    ? 'bg-secondary border-primary flex-row gap-[14px] rounded-[18px] border-2 px-[14px] py-2.5'
                    : 'bg-muted flex-row gap-[14px] rounded-[18px] px-4 py-3'
                }
              >
                <View
                  className={
                    picked
                      ? 'border-primary mt-px size-[22px] rounded-full border-[7px]'
                      : 'border-muted-foreground mt-px size-[22px] rounded-full border-2'
                  }
                />
                <View className='flex-1'>
                  <Text className='font-sans-extrabold text-foreground text-base'>{copy.label}</Text>
                  <Text
                    className={cn('font-sans text-sm', picked ? 'text-secondary-foreground' : 'text-muted-foreground')}
                  >
                    {copy.line}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
