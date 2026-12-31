import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from 'react-native';
import { useCSSVariable } from 'uniwind';

import { fadeImage, moreBelowStore } from './fadeModel';

/** Tall enough to read as "it goes on", and short enough to cover about one line. */
const FADE_HEIGHT = 48;

type ScrollFadeOptions = {
  /** The empty room at the end of the content: the fade is gone once only that is left. */
  spare?: number;
  /** Change it when a different scroll area takes the first one's place, so it starts again from the top. */
  of?: string;
};

/**
 * Every up-and-down scroll area fades softly at the bottom while there's more below (owner, Dec 31, for every app).
 * `Screen` and a scrolling `Sheet` do it by themselves. For a scroll area of your own, spread `scrollProps` on it and
 * draw `<ScrollFade fade={fade} />` right after it, in the same view. Scrolling redraws only the fade, and only when it
 * comes or goes, never the screen.
 */
export function useScrollFade({ spare = 0, of = '' }: ScrollFadeOptions = {}) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new scroll area (`of`) starts with nothing measured.
  const fade = useMemo(() => moreBelowStore(), [of]);
  useEffect(() => fade.setSpare(spare), [fade, spare]);
  const scrollProps = useMemo(
    () => ({
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
        fade.read({ offset: event.nativeEvent.contentOffset.y }),
      onLayout: (event: LayoutChangeEvent) => fade.read({ viewport: event.nativeEvent.layout.height }),
      onContentSizeChange: (_width: number, height: number) => fade.read({ content: height }),
    }),
    [fade],
  );
  return { fade, scrollProps };
}

export type ScrollFadeProps = {
  fade: ReturnType<typeof moreBelowStore>;
  /** What the scroll area sits on: the screen (the default), or a sheet. */
  on?: 'screen' | 'sheet';
  /** Points up from the bottom of the view it's in. */
  bottom?: number;
  /** Sits on top of the view it's in, such as pinned buttons, instead of inside its bottom edge. */
  above?: boolean;
};

export function ScrollFade({ fade, on = 'screen', bottom = 0, above = false }: ScrollFadeProps) {
  const isMore = useSyncExternalStore(fade.subscribe, fade.get);
  const surface = String(useCSSVariable(on === 'sheet' ? '--color-popover' : '--color-background') ?? '');
  const backgroundImage = fadeImage(surface);
  if (!isMore || !backgroundImage) return null;
  return (
    <View
      testID='scroll-fade'
      // Only a hint for the eye: a tap goes to the row under it.
      pointerEvents='none'
      collapsable={false}
      style={[styles.fade, above ? styles.above : { bottom }, { backgroundImage }]}
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, height: FADE_HEIGHT },
  above: { top: -FADE_HEIGHT },
});
