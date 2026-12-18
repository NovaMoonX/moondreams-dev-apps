import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { FormSheet, Screen, Sheet, useIsInSheet } from '@moondreams/native-ui';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { withUniwind } from 'uniwind';

// A development screen (waybi://dev/keyboard) for the shared components' keyboard handling: a field at the bottom
// of a Screen, one in a Sheet and two in a FormSheet. The Maestro flow .maestro/keyboard.yaml types into each, and
// the PR's screenshots come from here. Release builds send it home.

// The sheet's own input takes classes too (Uniwind styles React Native's components on its own).
const SheetTextInput = withUniwind(BottomSheetTextInput);

// Stand-ins until #1532's Button and Input arrive.
function ProbeField({ label, testID }: { label: string; testID: string }) {
  const Input = useIsInSheet() ? SheetTextInput : TextInput;
  return (
    <View className='gap-1'>
      <Text className='font-sans-semibold text-foreground text-base'>{label}</Text>
      <Input
        testID={testID}
        accessibilityLabel={label}
        placeholder={label}
        className='border-border text-foreground font-sans min-h-12 rounded-2xl border px-4 text-base'
      />
    </View>
  );
}

function ProbeButton({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      onPress={onPress}
      className='bg-primary min-h-12 items-center justify-center rounded-full px-6'
    >
      <Text className='font-sans-bold text-primary-foreground text-base'>{label}</Text>
    </Pressable>
  );
}

export default function KeyboardCheck() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  if (!__DEV__) return <Redirect href='/' />;

  return (
    <Screen footer={<ProbeButton testID='screen-save' label='Save' onPress={() => setSheetOpen(true)} />} className='gap-4 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Keyboard check</Text>
      <ProbeButton testID='open-form' label='Open the form sheet' onPress={() => setFormOpen(true)} />
      {Array.from({ length: 20 }, (_, row) => (
        <Text key={row} className='font-sans text-muted-foreground text-base'>
          Filler so the last field starts below the fold and the screen has to scroll it into view.
        </Text>
      ))}
      <ProbeField testID='screen-field' label='A field at the bottom' />

      <Sheet isOpen={sheetOpen} onClose={() => setSheetOpen(false)} title='A sheet' description='Its field stays above the keyboard.'>
        <ProbeField testID='sheet-field' label='Name for this place' />
      </Sheet>
      <FormSheet
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title='A form sheet'
        submit={<ProbeButton testID='form-submit' label='Send' onPress={() => setFormOpen(false)} />}
      >
        <View className='gap-4'>
          <ProbeField testID='form-first' label='First field' />
          <ProbeField testID='form-last' label='Last field' />
        </View>
      </FormSheet>
    </Screen>
  );
}
