import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { buttonsRoom } from './barRoom';
import { cn } from './cn';
import { READABLE_WIDTH } from './readable';
import { ScrollFade, useScrollFade } from './ScrollFade';
import { FOOTER_GAP, StickyFooter } from './StickyFooter';

export { READABLE_WIDTH };

/** Room between the end of the content and a footer's top, on top of the footer's own top padding. */
const CONTENT_GAP = 24;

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
  /** Let the content use the whole width, for a map. Otherwise it stops at a readable width and centres on a wide
   *  screen (an unfolded foldable, a tablet), as `foldables.md` asks. */
  wide?: boolean;
  /**
   * `useBringToTop().link`, when the hook is called in the component that renders this `Screen` (rather than inside
   * it): a hook above the Screen can't read the Screen's context, so the Screen hands itself over this way.
   */
  link?: { current: ScreenLink | null };
};

/**
 * Every full screen starts here. It owns the safe-area padding and the keyboard: a field near the bottom stays
 * visible while typing, the footer sits on the keys, and nothing is left behind when the keyboard closes. A screen
 * never adds its own (`.claude/rules/native.md`).
 */
export function Screen({ children, scroll = true, footer, className, inTabs = false, link, wide = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  // While a field is being brought to the top, the gap the keyboard library keeps under the focused field grows
  // until the field sits at the top. The library does the scrolling itself (a change of `bottomOffset` makes it
  // check again), so it never fights a scroll of ours, and the gap goes back right after, so later typing or the
  // person's own scrolling isn't pulled back.
  const [raisedOffset, setRaisedOffset] = useState<number | null>(null);
  const lowerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(lowerTimer.current ?? undefined), []);
  const baseOffset = (footer ? footerHeight : 0) + FOOTER_GAP;
  // The keyboard's height as the library animates it (negative while it is up). Its events are what the library's own
  // scrolling runs on; the plain show and hide events stayed silent on CI's folded phone.
  const { height: keyboardMove } = useReanimatedKeyboardAnimation();
  const keyboardHeight = useCallback(() => Math.abs(keyboardMove.value), [keyboardMove]);
  const raise = useCallback(
    (fieldHeight: number) => {
      const keyboard = Math.abs(keyboardMove.value);
      const offset = windowHeight - keyboard - (insets.top + TOP_ROOM + fieldHeight);
      if (offset <= baseOffset) return;
      setRaisedOffset(offset);
      clearTimeout(lowerTimer.current ?? undefined);
      lowerTimer.current = setTimeout(() => setRaisedOffset(null), LOWER_AFTER_MS);
    },
    [windowHeight, insets.top, baseOffset, keyboardMove],
  );
  // Back to the top of the screen, as when a search is cancelled: the title and Back come back into view.
  const scrollRef = useRef<{ scrollTo: (to: { y: number; animated?: boolean }) => void } | null>(null);
  const toTop = useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), []);
  const scrollValue = useMemo(
    () => ({ raise: scroll ? raise : null, keyboardHeight, toTop }),
    [scroll, raise, keyboardHeight, toTop],
  );
  useEffect(() => {
    if (!link) return;
    link.current = scrollValue;
    return () => {
      link.current = null;
    };
  }, [link, scrollValue]);
  // With a footer, the content ends a clear gap above it, so the last row never runs into the buttons (owner, Dec 23);
  // without one, above the home indicator or the tab bar.
  // The last button rests a gap above the home bar or Android's buttons, not touching them (#1801, folded Fold 8).
  const barRoom = footer || inTabs ? 0 : buttonsRoom(Platform.OS, insets.bottom);
  const endPadding = footer ? footerHeight + CONTENT_GAP : inTabs ? 0 : insets.bottom - barRoom + CONTENT_GAP;
  // The content fades softly at the bottom while there's more below, whatever the screen (owner, Dec 31).
  const { fade, scrollProps } = useScrollFade({ spare: footer ? CONTENT_GAP : endPadding });
  const sides = { paddingTop: insets.top, paddingBottom: barRoom, paddingLeft: insets.left, paddingRight: insets.right };
  // The end padding sits on the content: keyboard-controller's KeyboardAvoidingView sets its own paddingBottom.
  const content = (
    <View
      className={cn('flex-1 px-5', className)}
      style={[{ paddingBottom: endPadding }, !wide && styles.readable]}
    >
      {children}
    </View>
  );

  return (
    <ScreenScroll.Provider value={scrollValue}>
      <View className='flex-1 bg-background' style={sides}>
        {scroll ? (
          <KeyboardAwareScrollView
            ref={scrollRef as never}
            bottomOffset={raisedOffset ?? baseOffset}
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={styles.grow}
            {...scrollProps}
          >
            {content}
          </KeyboardAwareScrollView>
        ) : (
          <KeyboardAvoidingView behavior='padding' style={styles.grow}>
            {content}
          </KeyboardAvoidingView>
        )}
        {footer ? (
          <StickyFooter
            onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
            fade={scroll ? <ScrollFade fade={fade} above /> : null}
          >
            {footer}
          </StickyFooter>
        ) : scroll ? (
          <ScrollFade fade={fade} bottom={barRoom} />
        ) : null}
      </View>
    </ScreenScroll.Provider>
  );
}

/** What a `Screen` offers a field that wants to be brought to its top. */
export type ScreenLink = {
  raise: ((fieldHeight: number) => void) | null;
  keyboardHeight: () => number;
  toTop: () => void;
};

/** The context's value outside any Screen: nothing to raise, which `useBringToTop` warns about in dev builds. */
const NO_SCREEN: ScreenLink = { raise: null, keyboardHeight: () => 0, toTop: () => {} };
const ScreenScroll = createContext<ScreenLink>(NO_SCREEN);

/** Room left above a field brought to the top, so the row above it still peeks out. */
const TOP_ROOM = 12;

/** How long the raised gap stays: long enough for the library's scroll to start, then back to normal. */
const LOWER_AFTER_MS = 800;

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
  // Inside a Screen the context has it; in the component that renders the Screen, pass `link` to it instead (#1843:
  // Add a place and Places called this above their Screen, so the context was empty and nothing ever moved).
  const fromContext = useContext(ScreenScroll);
  const link = useRef<ScreenLink | null>(null);
  const height = useRef<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    height.current = event.nativeEvent.layout.height;
  }, []);
  const bringToTop = useCallback(() => {
    const screen = link.current ?? fromContext;
    const { raise, keyboardHeight } = screen;
    if (!raise) {
      // An empty default means the hook isn't connected to a Screen (see `link`); `bars:check` catches it too.
      if (__DEV__ && !link.current && fromContext === NO_SCREEN)
        console.warn('useBringToTop: not connected to a Screen; pass its link to <Screen link={…}>.');
      return;
    }
    // Until the keyboard is up there's no height to measure against, so look again every tenth of a second for up
    // to two seconds.
    let tries = 0;
    const attempt = () => {
      if (height.current !== null && keyboardHeight() > 0) return raise(height.current);
      if (++tries < 20) setTimeout(attempt, 100);
    };
    attempt();
  }, [fromContext]);
  /** Scrolls the screen back to its top, for when the person cancels the search. */
  const backToTop = useCallback(() => (link.current ?? fromContext).toTop(), [fromContext]);
  return { onLayout, bringToTop, backToTop, link };
}


const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  readable: { width: '100%', maxWidth: READABLE_WIDTH, alignSelf: 'center' },
});
