import { BottomSheetFooter, type BottomSheetFooterProps, useBottomSheetInternal } from '@gorhom/bottom-sheet';
import { type ComponentRef, type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { READABLE_WIDTH } from './Screen';

// The buttons pinned to the bottom of a Sheet. Two faults of handing them straight to the library's footer are kept out:
// 1. The library takes a new footer function for a new footer, so every redraw of the screen behind threw the buttons
//    away and made new ones, and a press halfway through goes nowhere. Very likely why "Block Kai", tapped over a map
//    that was redrawing, did nothing (#1940, OnePlus 12). The function stays the same now, and what it draws comes
//    through a small store.
// 2. The library places the footer from the height it last measured, so when a sheet goes from one button to two, the
//    top one could be drawn for a moment where the bottom one ends up (read in its code, never seen). Buttons about to
//    move that far aren't shown, and take no taps, until they're in place, so nobody's tap lands on the one beside it.

/** Less than half a button (44pt), so nobody's finger can end up on the button beside it. */
const SMALL_MOVE = 20;
/** Shown anyway after this long, whatever the library says: a sheet never keeps its buttons to itself. */
const PLACE_WAIT_MS = 400;

type ButtonsStore = { get: () => ReactNode; set: (buttons: ReactNode) => void; subscribe: (heard: () => void) => () => void };

export function sheetButtonsStore(): ButtonsStore {
  let current: ReactNode = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (buttons) => {
      if (buttons === current) return;
      current = buttons;
      listeners.forEach((heard) => heard());
    },
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
  };
}

/** Goes with the sheet's content, so the buttons change in the same frame as the words above them. */
export function HandButtonsOver({ store, buttons }: { store: ButtonsStore; buttons: ReactNode }) {
  useLayoutEffect(() => store.set(buttons), [store, buttons]);
  return null;
}

type SheetButtonsProps = BottomSheetFooterProps & {
  store: ButtonsStore;
  padBottom: number;
  onHeight: (height: number) => void;
};

export function SheetButtons({ store, padBottom, onHeight, ...props }: SheetButtonsProps) {
  const buttons = useSyncExternalStore(store.subscribe, store.get);
  const { animatedLayoutState } = useBottomSheetInternal();
  const box = useRef<ComponentRef<typeof View>>(null);
  // How tall the buttons are now, and how tall they were when the library last placed them.
  const [height, setHeight] = useState(0);
  const [placedFor, setPlacedFor] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);

  // Measured before the new buttons are painted, so they're never seen in the old place.
  useLayoutEffect(() => {
    const now = box.current?.getBoundingClientRect().height ?? 0;
    if (now > 0) setHeight(now);
  }, [buttons, padBottom]);

  useAnimatedReaction(
    () => animatedLayoutState.get().footerHeight,
    (now, before) => {
      if (now !== before) scheduleOnRN(setPlacedFor, now);
    },
    [animatedLayoutState],
  );

  // A sheet that opens with its buttons has nothing to wait for: `placedFor` is 0 until the first time.
  const isMoving = placedFor > 0 && height > 0 && Math.abs(height - placedFor) > SMALL_MOVE;
  useEffect(() => {
    if (!isMoving) return undefined;
    const timer = setTimeout(() => setGaveUp(true), PLACE_WAIT_MS);
    return () => {
      clearTimeout(timer);
      setGaveUp(false);
    };
  }, [isMoving]);
  const isUnseen = isMoving && !gaveUp;

  return (
    <BottomSheetFooter {...props}>
      <View
        ref={box}
        className='bg-popover px-5 pt-3'
        style={{ paddingBottom: padBottom }}
        onLayout={(event) => {
          setHeight(event.nativeEvent.layout.height);
          onHeight(event.nativeEvent.layout.height);
        }}
      >
        <View
          // Kept as a view of its own, or hiding it would take the buttons out of one view and put them in another.
          collapsable={false}
          style={[styles.readable, isUnseen && styles.unseen]}
          pointerEvents={isUnseen ? 'none' : 'auto'}
        >
          {buttons}
        </View>
      </View>
    </BottomSheetFooter>
  );
}

const styles = StyleSheet.create({
  readable: { width: '100%', maxWidth: READABLE_WIDTH, alignSelf: 'center' },
  unseen: { opacity: 0 },
});
