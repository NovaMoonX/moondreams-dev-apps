import type { ReactNode } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from './cn';
import { FOOTER_WIDTH } from './readable';

/** The space kept between the footer's last row and whatever is under it: the keyboard, or the screen's edge. */
export const FOOTER_GAP = 12;

export type StickyFooterProps = {
  children: ReactNode;
  className?: string;
  /** Screen measures the footer with this, so its scrolling content ends above it. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Drawn just above the footer, moving with it: the fade of the content that goes on behind it. */
  fade?: ReactNode;
};

/**
 * Pins its children (usually the screen's main button) to the bottom of the screen, and rides on top of the
 * keyboard while it is open: the button stays FOOTER_GAP above the keys, then drops back above the home indicator.
 * Placed by Screen's `footer` prop; use it directly only inside a full-height container of your own.
 */
export function StickyFooter({ children, className, onLayout, fade }: StickyFooterProps) {
  const { bottom } = useSafeAreaInsets();
  const padBottom = Math.max(bottom, FOOTER_GAP);
  return (
    // Opened, the keyboard already covers the home indicator, so the footer gives back the part of its padding
    // that only cleared it.
    <KeyboardStickyView offset={{ closed: 0, opened: padBottom - FOOTER_GAP }} style={styles.pinned} onLayout={onLayout}>
      {fade}
      <View className={cn('bg-background px-5 pt-3', className)} style={{ paddingBottom: padBottom }}>
        {/* The button keeps its phone width, centred, on a wide screen (`foldables.md`). */}
        <View style={styles.readable}>{children}</View>
      </View>
    </KeyboardStickyView>
  );
}

const styles = StyleSheet.create({
  pinned: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  readable: { width: '100%', maxWidth: FOOTER_WIDTH, alignSelf: 'center' },
});
