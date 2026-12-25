import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from './cn';
import { FOOTER_GAP, StickyFooter } from './StickyFooter';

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
};

/**
 * Every full screen starts here. It owns the safe-area padding and the keyboard: a field near the bottom stays
 * visible while typing, the footer sits on the keys, and nothing is left behind when the keyboard closes. A screen
 * never adds its own (`.claude/rules/native.md`).
 */
export function Screen({ children, scroll = true, footer, className, inTabs = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  // With a footer, the content ends a clear gap above it, so the last row never runs into the buttons (owner, Dec 23);
  // without one, above the home indicator or the tab bar.
  // The last button rests a gap above the home bar or Android's buttons, not touching them (#1801, folded Fold 8).
  const endPadding = footer ? footerHeight + CONTENT_GAP : inTabs ? 0 : insets.bottom + CONTENT_GAP;
  const sides = { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right };
  // The end padding sits on the content: keyboard-controller's KeyboardAvoidingView sets its own paddingBottom.
  const content = (
    <View className={cn('flex-1 px-5', className)} style={{ paddingBottom: endPadding }}>
      {children}
    </View>
  );

  return (
    <View className='flex-1 bg-background' style={sides}>
      {scroll ? (
        <KeyboardAwareScrollView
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
  );
}

const styles = StyleSheet.create({ grow: { flexGrow: 1 } });
