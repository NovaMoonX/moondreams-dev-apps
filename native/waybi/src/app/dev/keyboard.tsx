import { Button, FormSheet, Input, Screen, Sheet } from '@moondreams/native-ui';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Text, View } from 'react-native';

// A development screen (waybi://dev/keyboard) for the shared components' keyboard handling: a field at the bottom
// of a Screen, one in a Sheet and two in a FormSheet. The Maestro flow .maestro/keyboard.yaml types into each, and
// the PR's screenshots come from here. Release builds send it home.

export default function KeyboardCheck() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  // PROBE (throwaway): when this screen mounts and unmounts.
  useEffect(() => {
    console.log(`SheetProbe ${Date.now() % 100000} keyboard screen mounted`);
    const shown = Keyboard.addListener('keyboardDidShow', () => console.log(`SheetProbe ${Date.now() % 100000} KEYBOARD SHOWN`));
    const hidden = Keyboard.addListener('keyboardDidHide', () => console.log(`SheetProbe ${Date.now() % 100000} KEYBOARD HIDDEN`));
    return () => {
      shown.remove();
      hidden.remove();
      console.log(`SheetProbe ${Date.now() % 100000} keyboard screen unmounted`);
    };
  }, []);
  const focusLog = (id: string) => ({
    onFocus: () => console.log(`SheetProbe ${Date.now() % 100000} FOCUS ${id}`),
    onBlur: () => console.log(`SheetProbe ${Date.now() % 100000} BLUR ${id}`),
  });
  if (!__DEV__) return <Redirect href='/' />;

  return (
    <Screen footer={<Button testID='screen-save' size='full' onPress={() => { console.log(`SheetProbe ${Date.now() % 100000} save pressed`); setSheetOpen(true); }}>Save</Button>} className='gap-4 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Keyboard check</Text>
      <Button testID='open-form' variant='secondary' onLayout={(e) => console.log(`SheetProbe ${Date.now() % 100000} open-form layout y=${Math.round(e.nativeEvent.layout.y)}`)} onPressIn={(e) => console.log(`SheetProbe ${Date.now() % 100000} open-form pressIn y=${Math.round(e.nativeEvent.pageY)}`)} onPressOut={() => console.log(`SheetProbe ${Date.now() % 100000} open-form pressOut`)} onPress={() => { console.log(`SheetProbe ${Date.now() % 100000} open-form pressed, formOpen=${formOpen}`); setFormOpen(true); }}>Open the form sheet</Button>
      {Array.from({ length: 20 }, (_, row) => (
        <Text key={row} className='font-sans text-muted-foreground text-base'>
          Filler so the last field starts below the fold and the screen has to scroll it into view.
        </Text>
      ))}
      <Input testID='screen-field' {...focusLog('screen-field')} label='A field at the bottom' placeholder='A field at the bottom' />

      <Sheet isOpen={sheetOpen} onClose={() => setSheetOpen(false)} title='A sheet' description='Its field stays above the keyboard.'>
        <Input testID='sheet-field' {...focusLog('sheet-field')} label='Name for this place' placeholder='Name for this place' />
      </Sheet>
      <FormSheet
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title='A form sheet'
        submit={<Button testID='form-submit' size='full' onPress={() => setFormOpen(false)}>Send</Button>}
      >
        <View className='gap-4'>
          <Input testID='form-first' {...focusLog('form-first')} label='First field' placeholder='First field' />
          <Input testID='form-last' {...focusLog('form-last')} label='Last field' placeholder='Last field' />
        </View>
      </FormSheet>
    </Screen>
  );
}
