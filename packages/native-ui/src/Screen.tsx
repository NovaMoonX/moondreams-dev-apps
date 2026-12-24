import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
  KeyboardController,
  KeyboardEvents,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from './cn';
import { FOOTER_GAP, StickyFooter } from './StickyFooter';

export type ScreenProps = {
  children: ReactNode;
  /** Scrolls, and scrolls the focused field above the keyboard (and above the footer). Default true. */
  scroll?: boolean;
  /** Pinned to the bottom and carried above the keyboard: the screen's main button. */
  footer?: ReactNode;
  /** Classes for the content area (padding is px-5 unless you set your own). */
  className?: string;
  /** A tab's screen: the tab bar below already keeps clear of the home indicator, so the content ends at the bar. */
  inTabs?: boolean;
};

/**
 * Every full screen starts here. It owns the safe-area padding and the keyboard: a field near the bottom stays
 * visible while typing, the footer sits on the keys, and nothing is left behind when the keyboard closes. A screen
 * never adds its own (`.claude/rules/native.md`).
 */
export function Screen({ children, scroll = true, footer, className, inTabs = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const scrollTo = useCallback((y: number) => scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: true }), []);
  const scrollValue = useMemo(() => ({ scrollTo: scroll ? scrollTo : null }), [scroll, scrollTo]);
  // With a footer, the content ends where the footer starts; without one, above the home indicator or the tab bar.
  const endPadding = footer ? footerHeight : inTabs ? 0 : insets.bottom;
  const sides = { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right };
  // The end padding sits on the content: keyboard-controller's KeyboardAvoidingView sets its own paddingBottom.
  const content = (
    <View className={cn('flex-1 px-5', className)} style={{ paddingBottom: endPadding }}>
      {children}
    </View>
  );

  return (
    <ScreenScroll.Provider value={scrollValue}>
      <View className='flex-1 bg-background' style={sides}>
        {scroll ? (
          <KeyboardAwareScrollView
            ref={scrollRef}
            bottomOffset={(footer ? footerHeight : 0) + FOOTER_GAP}
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={styles.grow}
          >
            {content}
          </KeyboardAwareScrollView>
        ) : (
          <KeyboardAvoidingView behavior='padding' style={styles.grow}>
            {content}
          </KeyboardAvoidingView>
        )}
        {footer ? <StickyFooter onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}>{footer}</StickyFooter> : null}
      </View>
    </ScreenScroll.Provider>
  );
}

const ScreenScroll = createContext<{ scrollTo: ((y: number) => void) | null }>({ scrollTo: null });

/** Room left above a field brought to the top, so the row above it still peeks out. */
const TOP_ROOM = 12;

/**
 * For a field whose answers appear below it as the person types, such as a search with results under it. The screen
 * keeps the focused field above the keyboard, but not what appears under it, so on a short screen (a folded Galaxy
 * Fold 8, or large text) the answers can land behind the keyboard (#1843). Put `onLayout` on a direct child of the
 * `Screen` that holds the field, and call `bringToTop()` once answers appear: the screen scrolls that child to the top,
 * so the answers sit just under it, above the keyboard. Call it on focus too when the field's own button sits under it
 * rather than in the footer. It waits for the keyboard if it isn't up yet. Does nothing on a `Screen` with
 * `scroll={false}`.
 */
export function useBringToTop() {
  const { scrollTo } = useContext(ScreenScroll);
  const top = useRef<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    top.current = event.nativeEvent.layout.y;
  }, []);
  const bringToTop = useCallback(() => {
    const go = () => {
      if (scrollTo && top.current !== null) scrollTo(top.current - TOP_ROOM);
    };
    // Before the keyboard is up the screen has no room below to scroll into, so wait for it. The keyboard
    // library's own events, not React Native's Keyboard: with the library handling the keyboard on Android, React
    // Native's events can stay silent, and the first try on CI's phone never scrolled.
    if (KeyboardController.isVisible()) return go();
    const shown = KeyboardEvents.addListener('keyboardDidShow', () => {
      shown.remove();
      go();
    });
    setTimeout(() => shown.remove(), 2000);
  }, [scrollTo]);
  return { onLayout, bringToTop };
}

const styles = StyleSheet.create({ grow: { flexGrow: 1 } });
