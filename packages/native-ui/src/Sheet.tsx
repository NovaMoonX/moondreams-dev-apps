import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetView,
} from '@gorhom/bottom-sheet';
import { createContext, memo, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';

import { cn } from './cn';
import { READABLE_WIDTH } from './readable';
import { ScrollFade, useScrollFade } from './ScrollFade';
import { HandButtonsOver, SheetButtons, sheetButtonsStore } from './SheetButtons';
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

const KEYBOARD_HIDE_WAIT_MS = 500;

// Resolves once the keyboard has gone, or after a short wait if its hide event never comes.
function closeKeyboard(): Promise<void> {
  return Promise.race([KeyboardController.dismiss(), new Promise<void>((resolve) => setTimeout(resolve, KEYBOARD_HIDE_WAIT_MS))]);
}

/**
 * True inside a Sheet. A text field reads it to use the sheet's own input, which is what lets the sheet lift above
 * the keyboard (Input does this in #1532).
 */
export function useIsInSheet(): boolean {
  return useContext(InSheet);
}

type HeldProps = { isHeld: boolean; children: ReactNode };

/**
 * Leaves what it holds alone while `isHeld`. @gorhom/bottom-sheet hands a sheet's content to its host again on every
 * draw, and one that lands just as the sheet has closed puts the closed sheet back in the host, out of sight. The next
 * present() then finds it already there and never opens it, with no error (the map's circle list, Dec 27: a screen
 * that redraws often, as the map does with someone on Live, met it after a few opens). So a sheet that is sliding away
 * isn't drawn again until it has gone.
 */
const StillWhileLeaving = memo(
  function StillWhileLeaving({ children }: HeldProps) {
    return children;
  },
  (_shown, next) => next.isHeld,
);

/**
 * A bottom sheet that sizes to its content, lifts above the keyboard while one of its fields is focused, and
 * settles back with no gap when the keyboard closes. A keyboard the screen underneath left open is closed before it
 * opens, so it never opens hidden behind one. Drag it down, tap outside or press Android's back to close.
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

  // @gorhom/bottom-sheet goes stuck, drawing nothing on every later present() with no error, when dismiss() reaches
  // a sheet that isn't showing: one still in its first state (a present() waits a frame before it starts) or one that
  // already closed itself (a drag, a tap outside, Back). So this follows where the library actually is, and only
  // dismisses a sheet the library has started opening; a close asked earlier waits until it has. A parent that asks
  // for the sheet again while it slides away, or in the same render as its onClose (ActionModal's next question),
  // gets it presented once the first has gone (found on the Android emulator, Dec 21: every confirm in the app
  // silently did nothing, #1645; the two later cases, review of #1645).
  const phase = useRef<'closed' | 'opening' | 'open' | 'closing'>('closed');
  const wantOpen = useRef(isOpen);
  const closeWhenOpen = useRef(false);
  const reopenWhenClosed = useRef(false);
  const [dismissals, setDismissals] = useState(0);
  // Sliding away, however it was asked to close (StillWhileLeaving above).
  const [isLeaving, setIsLeaving] = useState(false);
  // The parent's newest onClose, since a sheet sliding away keeps the props it had when it started to.
  const newestOnClose = useRef(onClose);
  useEffect(() => {
    newestOnClose.current = onClose;
  }, [onClose]);

  const close = useCallback(() => {
    if (phase.current === 'open') {
      phase.current = 'closing';
      ref.current?.dismiss();
    } else if (phase.current === 'opening') {
      closeWhenOpen.current = true;
    }
  }, []);

  useEffect(() => {
    wantOpen.current = isOpen;
    if (!isOpen) {
      reopenWhenClosed.current = false;
      close();
    } else if (phase.current === 'closed') {
      phase.current = 'opening';
      closeWhenOpen.current = false;
      // A keyboard up now is a field's on the screen underneath, and the sheet lifts only for its own fields, so it
      // would open hidden behind it: close it first. A close asked while it goes drops the sheet before it presents.
      if (!KeyboardController.isVisible()) {
        ref.current?.present();
      } else {
        const presentIfWanted = () => {
          if (wantOpen.current) {
            ref.current?.present();
            return;
          }
          phase.current = 'closed';
          closeWhenOpen.current = false;
        };
        void closeKeyboard().then(presentIfWanted, presentIfWanted);
      }
    } else if (phase.current === 'closing') {
      reopenWhenClosed.current = true;
    }
  }, [isOpen, dismissals, close]);

  // The library has started moving the sheet up: from here dismiss() is safe.
  const onStarted = useCallback(
    (toIndex: number) => {
      if (toIndex < 0 || phase.current !== 'opening') return;
      phase.current = 'open';
      if (closeWhenOpen.current || !wantOpen.current) {
        closeWhenOpen.current = false;
        close();
      }
    },
    [close],
  );
  // Test builds log each close, and whether the library reported the sheet moving away first: a close without that
  // report is the one that left a sheet that never opened again (#1872), and the phone checks count them.
  const sawLeaving = useRef(false);
  const onAnimate = useCallback(
    (_from: number, toIndex: number) => {
      if (toIndex < 0) sawLeaving.current = true;
      setIsLeaving(toIndex < 0);
      onStarted(toIndex);
    },
    [onStarted],
  );
  const onChange = useCallback((index: number) => onStarted(index), [onStarted]);

  const onDismissed = useCallback(() => {
    if (__DEV__) console.log(sawLeaving.current ? '[Sheet] closed' : '[Sheet] closed without moving away');
    sawLeaving.current = false;
    phase.current = 'closed';
    setIsLeaving(false);
    if (reopenWhenClosed.current) {
      // Asked for again while it slid away: that ask still stands, so it isn't a close for the parent.
      reopenWhenClosed.current = false;
      setDismissals((count) => count + 1);
      return;
    }
    newestOnClose.current();
    // If the parent keeps it open (a next question in the same render), the effect presents it again.
    setDismissals((count) => count + 1);
  }, []);

  // Android's back button closes the sheet, not the screen under it (the sheet library leaves it to the app).
  useEffect(() => {
    if (!isOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen, close]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={1} style={[props.style, { backgroundColor: scrim }]} />
    ),
    [scrim],
  );

  const padBottom = Math.max(insets.bottom, FOOTER_GAP);
  // The same function for as long as the sheet is there; the buttons reach it through the store (SheetButtons.tsx).
  const [buttons] = useState(sheetButtonsStore);
  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <SheetButtons {...props} store={buttons} padBottom={padBottom} onHeight={setFooterHeight} />
    ),
    [buttons, padBottom],
  );

  const body = (
    // A readable width on a wide screen (`foldables.md`): the sheet spans the screen, its words and rows don't.
    <View className={cn('px-5', className)} style={styles.readable}>
      {title ? <Text className='font-title text-popover-foreground pt-2 text-2xl'>{title}</Text> : null}
      {description ? <Text className='font-sans text-muted-foreground mt-1 text-base'>{description}</Text> : null}
      <View className={title || description ? 'mt-4' : undefined}>{children}</View>
    </View>
  );
  const endPadding = { paddingBottom: footer ? footerHeight : padBottom };
  // A sheet that goes on fades softly above its buttons, or at its bottom edge (owner, Dec 31).
  const { fade, scrollProps } = useScrollFade({ spare: footer ? 0 : padBottom, of: String(dismissals) });

  return (
    <StillWhileLeaving isHeld={isLeaving}>
      {/* A new sheet for the library after every close (key), so a closed copy it put back out of sight can never
          swallow the next present(). The library now and then reports a close without first reporting the sheet moving
          away, so StillWhileLeaving never held it, and a map that keeps redrawing put the closed sheet back: the next
          open did nothing, about 1 open in 10 (#1979's circle list, Dec 28; #1872). */}
      <BottomSheetModal
        key={dismissals}
        ref={ref}
        onDismiss={onDismissed}
        onAnimate={onAnimate}
        onChange={onChange}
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
        <HandButtonsOver store={buttons} buttons={footer} />
        <InSheet.Provider value>
          {scroll ? (
            <>
              <BottomSheetScrollView
                keyboardShouldPersistTaps='handled'
                contentContainerStyle={endPadding}
                {...scrollProps}
              >
                {body}
              </BottomSheetScrollView>
              <ScrollFade fade={fade} on='sheet' bottom={footer ? footerHeight : 0} />
            </>
          ) : (
            <BottomSheetView style={endPadding}>{body}</BottomSheetView>
          )}
        </InSheet.Provider>
      </BottomSheetModal>
    </StillWhileLeaving>
  );
}

// Rounded 28pt at the top and no shadow: the edge is the sheet's only lift (Waybi's look and feel canvas).
const styles = StyleSheet.create({
  readable: { width: '100%', maxWidth: READABLE_WIDTH, alignSelf: 'center' },
  background: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
