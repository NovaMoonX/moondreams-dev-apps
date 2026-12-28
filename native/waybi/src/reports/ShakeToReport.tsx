import { Button, Sheet } from '@moondreams/native-ui';
import { createShakeDetector, SHAKE_READ_MS } from '@shared/reports/shake';
import { Accelerometer } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';

import { Copy } from '@/circles/parts';

import type { ScreenPicture } from '../../modules/waybi-picture';

import { throwAwayPicture } from './draft';
import { useShakeSetting } from './shakeSetting';
import { isReporting, pictureNow, useCanReport, useOpenReport } from './useOpenReport';

/** Calls `onShake` when the phone is shaken. The sensor is read only while `isOn` and Waybi is in front. */
function useShake(isOn: boolean, onShake: () => void) {
  const [isInFront, setIsInFront] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const state = AppState.addEventListener('change', (next) => setIsInFront(next === 'active'));
    return () => state.remove();
  }, []);
  useEffect(() => {
    if (!isOn || !isInFront) return undefined;
    const isShake = createShakeDetector();
    Accelerometer.setUpdateInterval(SHAKE_READ_MS);
    const readings = Accelerometer.addListener(({ x, y, z }) => {
      if (isShake({ x, y, z, atMs: Date.now() })) onShake();
    });
    return () => readings.remove();
  }, [isOn, isInFront, onShake]);
}

/**
 * Shaking the phone asks whether something went wrong. The screen is pictured before the question covers it, and that
 * picture is deleted unless the person goes on to a report. Off while a report is being written or read.
 */
export function ShakeToReport() {
  const isWanted = useShakeSetting();
  const canReport = useCanReport();
  const canReportNow = useRef(canReport);
  useEffect(() => {
    canReportNow.current = canReport;
  }, [canReport]);
  const openReport = useOpenReport();
  const [isOpen, setIsOpen] = useState(false);
  const picture = useRef<ScreenPicture | null>(null);

  const ask = useCallback(() => {
    void pictureNow().then((taken) => {
      // The form opened meanwhile and has this same picture.
      if (isReporting()) return;
      if (!canReportNow.current) return throwAwayPicture(taken);
      picture.current = taken;
      setIsOpen(true);
    });
  }, []);
  useShake(isWanted && canReport && !isOpen, ask);

  const report = () => {
    const taken = picture.current;
    picture.current = null;
    setIsOpen(false);
    void openReport(taken);
  };
  const close = () => {
    throwAwayPicture(picture.current);
    picture.current = null;
    setIsOpen(false);
  };

  return (
    <>
      <Sheet isOpen={isOpen} onClose={close} title='Did something go wrong?' description='Tell us so it can be fixed.'>
        <View className='w-full max-w-[560px] gap-2 self-center pb-2'>
          <Button testID='shake-report' size='full' onPress={report}>
            Report a problem
          </Button>
          <Button testID='shake-not-now' size='full' variant='tertiary' onPress={() => setIsOpen(false)}>
            Not now
          </Button>
          <Text className='text-muted-foreground font-sans text-[13px]'>
            <Copy text='You can turn off shaking in **Sharing**.' />
          </Text>
        </View>
      </Sheet>
      {/* The phone checks can't shake an emulator, so a development build has a spot at the left edge that does it. */}
      {__DEV__ && canReport ? <Pressable testID='dev-shake' accessibilityLabel='Pretend to shake' onPress={ask} style={DEV_SPOT} /> : null}
    </>
  );
}

const DEV_SPOT = { position: 'absolute', left: 0, top: 140, width: 10, height: 24 } as const;
