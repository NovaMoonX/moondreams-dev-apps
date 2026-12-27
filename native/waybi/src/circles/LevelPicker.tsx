import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { LEVEL_CHOICES } from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';

import { LevelOptions } from './parts';

// What a circle sees of you, on the circle's page. You already picked it, so it starts folded to one row with your
// choice; a tap opens all four to change it, and a pick folds it again (owner, Dec 23: a settled choice is a summary
// you tap to change, so it doesn't take the screen).
export function LevelPicker({
  value,
  onChange,
  circleName,
}: {
  value: SharingLevel;
  onChange: (level: SharingLevel) => void;
  circleName: string;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const [open, setOpen] = useState(false);
  const chosen = LEVEL_CHOICES.find((choice) => choice.level === value) ?? LEVEL_CHOICES[0];
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View className='gap-2'>
      <Pressable
        testID='level-summary'
        accessibilityRole='button'
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${circleName} sees: ${chosen.chip}. ${open ? 'Close the choices' : 'Change it'}`}
        onPress={() => setOpen((was) => !was)}
        className='bg-muted min-h-[62px] flex-row items-center gap-2.5 rounded-[18px] px-4 py-3'
      >
        <View className='min-w-0 flex-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>{chosen.chip}</Text>
          <Text className='text-muted-foreground font-sans text-sm' numberOfLines={open ? undefined : 1}>
            {chosen.title}
          </Text>
        </View>
        <Text className='text-muted-foreground font-sans-bold text-sm'>{open ? 'Close' : 'Change'}</Text>
        <Chevron size={16} color={muted} strokeWidth={2.5} />
      </Pressable>
      {open ? (
        <LevelOptions
          value={value}
          circleName={circleName}
          onChange={(level) => {
            onChange(level);
            setOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
