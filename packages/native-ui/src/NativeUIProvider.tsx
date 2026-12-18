import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActionModalProvider } from './ActionModal';
import { ToastProvider } from './Toast';

/**
 * Wraps an app once, in its root layout: gestures, safe areas, the keyboard tracking every Screen, Sheet and
 * StickyFooter reads, the host sheets open in, the confirm sheet (useActionModal) and the toasts (useToast), which
 * sit outside the sheets' host so a toast shows above an open sheet.
 */
export function NativeUIProvider({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <ToastProvider>
            <BottomSheetModalProvider>
              <ActionModalProvider>{children}</ActionModalProvider>
            </BottomSheetModalProvider>
          </ToastProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
