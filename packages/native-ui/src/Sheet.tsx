import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetFooter,
  type BottomSheetFooterProps,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';

import { cn } from './cn';
import { FOOTER_GAP } from './StickyFooter';

export type SheetProps = {
  /** Open or closed, as Dreamer UI's Modal. Closing by a swipe or a tap outside calls onClose. */
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  /** Pinned under the content and carried above the keyboard: the sheet's main button. */
  footer?: ReactNode;
  /** Scrolls when the content is taller than the screen allows. Default false: the sheet fits its content. */
  scroll?: boolean;
  /** Classes for the content area (padding is px-5 unless you set your own). */
  className?: string;
};

const InSheet = createContext(false);

/**
 * True inside a Sheet. A text field reads it to use the sheet's own input, which is what lets the sheet lift above
 * the keyboard (Input does this in #1532).
 */
export function useIsInSheet(): boolean {
  return useContext(InSheet);
}

/**
 * A bottom sheet that sizes to its content, lifts above the keyboard while one of its fields is focused, and
 * settles back with no gap when the keyboard closes. Drag it down, tap outside or press Android's back to close.
 * The sheet lifts itself on both platforms (the library's default); on Android the window never resizes for the
 * keyboard, since the app draws edge to edge and keyboard-controller tracks the keyboard instead.
 */
export function Sheet({ isOpen, onClose, title, description, children, footer, scroll = false, className }: SheetProps) {
  const ref = useRef<BottomSheetModal>(null);
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const surface = String(useCSSVariable('--color-popover') ?? '');
  const handle = String(useCSSVariable('--color-handle') ?? '');
  const scrim = String(useCSSVariable('--color-backdrop') ?? '');

  // dismiss() on a sheet that isn't showing leaves @gorhom/bottom-sheet stuck: on first mount (its INITIAL state)
  // and after it already closed itself (Back, a tap outside, a drag), it marks the sheet DISMISSING, and every later
  // present() then draws nothing, with no error. So dismiss only a sheet this component presented and the library
  // hasn't closed yet (found on the Android emulator, Dec 21: every confirm in the app silently did nothing).
  const showing = useRef(false);
  useEffect(() => {
    if (isOpen) {
      showing.current = true;
      ref.current?.present();
    } else if (showing.current) {
      ref.current?.dismiss();
    }
  }, [isOpen]);
  const onDismissed = useCallback(() => {
    showing.current = false;
    onClose();
  }, [onClose]);

  // Android's back button closes the sheet, not the screen under it (the sheet library leaves it to the app).
  useEffect(() => {
    if (!isOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showing.current) ref.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={1} style={[props.style, { backgroundColor: scrim }]} />
    ),
    [scrim],
  );

  const padBottom = Math.max(insets.bottom, FOOTER_GAP);
  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props}>
        <View
          className='bg-popover px-5 pt-3'
          style={{ paddingBottom: padBottom }}
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
        >
          {footer}
        </View>
      </BottomSheetFooter>
    ),
    [footer, padBottom],
  );

  const body = (
    <View className={cn('px-5', className)}>
      {title ? <Text className='font-title text-popover-foreground pt-2 text-2xl'>{title}</Text> : null}
      {description ? <Text className='font-sans text-muted-foreground mt-1 text-base'>{description}</Text> : null}
      <View className={title || description ? 'mt-4' : undefined}>{children}</View>
    </View>
  );
  const endPadding = { paddingBottom: footer ? footerHeight : padBottom };

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={onDismissed}
      enableDynamicSizing
      enablePanDownToClose
      keyboardBehavior='interactive'
      keyboardBlurBehavior='restore'
      topInset={insets.top}
      backdropComponent={renderBackdrop}
      footerComponent={footer ? renderFooter : undefined}
      backgroundStyle={[styles.background, { backgroundColor: surface }]}
      handleIndicatorStyle={[styles.handle, { backgroundColor: handle }]}
    >
      <InSheet.Provider value>
        {scroll ? (
          <BottomSheetScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={endPadding}>
            {body}
          </BottomSheetScrollView>
        ) : (
          <BottomSheetView style={endPadding}>{body}</BottomSheetView>
        )}
      </InSheet.Provider>
    </BottomSheetModal>
  );
}

// Rounded 28pt at the top and no shadow: the edge is the sheet's only lift (Waybi's look and feel canvas).
const styles = StyleSheet.create({
  background: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
