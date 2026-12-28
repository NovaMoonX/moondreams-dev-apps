import { Button, FormSheet, Input, Screen, Sheet } from '@moondreams/native-ui';
import { Redirect } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Text, View } from 'react-native';

// A development screen (waybi://dev/keyboard) for the shared components' keyboard handling: a field at the bottom
// of a Screen, one in a Sheet and two in a FormSheet. The Maestro flow .maestro/keyboard.yaml types into each, and
// the PR's screenshots come from here. Release builds send it home.
// The Save line under the title says where the last touch on the screen landed and what reached Save (press in, press
// out, press), so a picture of a first tap on Save that did nothing shows whether the touch missed Save, reached it and
// was cancelled, or never reached the app (#1872; seen on #1708, #1951 and nine other branches, Dec 28).

export default function KeyboardCheck() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [touch, setTouch] = useState({
    lastY: 0,
    saveTop: 0,
    saveBottom: 0,
    pressIn: 0,
    pressOut: 0,
    press: 0,
  });
  // The sheets' side: how often the sheet told the screen it closed, and what reached Open the form sheet (#1872: after a
  // sheet is swiped closed, taps on it sometimes do nothing).
  const [sheets, setSheets] = useState({
    sheetClosed: 0,
    formIn: 0,
    formPress: 0,
  });
  const saveRef = useRef<ComponentRef<typeof View>>(null);
  if (!__DEV__) return <Redirect href='/' />;

  const measureSave = () =>
    saveRef.current?.measureInWindow(
      (_x: number, y: number, _w: number, h: number) =>
        setTouch((t) => ({
          ...t,
          saveTop: Math.round(y),
          saveBottom: Math.round(y + h),
        })),
    );
  const save = (
    <View
      ref={saveRef}
      collapsable={false}
      onTouchStart={(event) => {
        const lastY = Math.round(event.nativeEvent.pageY);
        setTouch((t) => ({ ...t, lastY }));
      }}
    >
      <Button
        testID='screen-save'
        size='full'
        onPressIn={() => {
          measureSave();
          setTouch((t) => ({ ...t, pressIn: t.pressIn + 1 }));
        }}
        onPressOut={() => setTouch((t) => ({ ...t, pressOut: t.pressOut + 1 }))}
        onPress={() => {
          setTouch((t) => ({ ...t, press: t.press + 1 }));
          setSheetOpen(true);
        }}
      >
        Save
      </Button>
    </View>
  );

  return (
    <View
      className='flex-1'
      onStartShouldSetResponderCapture={(event) => {
        const lastY = Math.round(event.nativeEvent.pageY);
        setTouch((t) => ({ ...t, lastY }));
        measureSave();
        return false;
      }}
    >
      <Screen footer={save} className='gap-4 pt-6'>
        <Text className='font-title text-foreground text-3xl'>
          Keyboard check
        </Text>
        <Text
          testID='save-touches'
          className='font-sans text-muted-foreground text-sm'
        >
          {`Last touch y ${touch.lastY}; Save ${touch.saveTop} to ${touch.saveBottom}; in ${touch.pressIn}, out ${touch.pressOut}, press ${touch.press}`}
        </Text>
        <Text
          testID='sheet-state'
          className='font-sans text-muted-foreground text-sm'
        >
          {`Sheet ${sheetOpen ? 'open' : 'closed'}, closed ${sheets.sheetClosed}; form ${formOpen ? 'open' : 'closed'}; form tap in ${sheets.formIn}, press ${sheets.formPress}`}
        </Text>
        <Button
          testID='open-form'
          variant='secondary'
          onPressIn={() => setSheets((t) => ({ ...t, formIn: t.formIn + 1 }))}
          onPress={() => {
            setSheets((t) => ({ ...t, formPress: t.formPress + 1 }));
            setFormOpen(true);
          }}
        >
          Open the form sheet
        </Button>
        {Array.from({ length: 20 }, (_, row) => (
          <Text key={row} className='font-sans text-muted-foreground text-base'>
            Filler so the last field starts below the fold and the screen has to
            scroll it into view.
          </Text>
        ))}
        <Input
          testID='screen-field'
          label='A field at the bottom'
          placeholder='A field at the bottom'
        />

        <Sheet
          isOpen={sheetOpen}
          onClose={() => {
            setSheets((t) => ({ ...t, sheetClosed: t.sheetClosed + 1 }));
            setSheetOpen(false);
          }}
          title='A sheet'
          description='Its field stays above the keyboard.'
        >
          <Input
            testID='sheet-field'
            label='Name for this place'
            placeholder='Name for this place'
          />
        </Sheet>
        <FormSheet
          isOpen={formOpen}
          onClose={() => setFormOpen(false)}
          title='A form sheet'
          submit={
            <Button
              testID='form-submit'
              size='full'
              onPress={() => setFormOpen(false)}
            >
              Send
            </Button>
          }
        >
          <View className='gap-4'>
            <Input
              testID='form-first'
              label='First field'
              placeholder='First field'
            />
            <Input
              testID='form-last'
              label='Last field'
              placeholder='Last field'
            />
          </View>
        </FormSheet>
      </Screen>
    </View>
  );
}
