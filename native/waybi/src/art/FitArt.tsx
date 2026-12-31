import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';

/**
 * The drawing takes the height the words and buttons leave, up to its full size, so on a short (16:9) phone it
 * shrinks before a line of copy slips under the footer; below minHeight the screen scrolls instead.
 */
export function FitArt({
  ratio,
  maxWidth,
  minHeight,
  children,
}: {
  ratio: number;
  maxWidth: number;
  minHeight: number;
  children: ReactNode;
}) {
  const [space, setSpace] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSpace((last) => (last?.width === width && last.height === height ? last : { width, height }));
  };
  const fullWidth = space ? Math.min(space.width, maxWidth) : 0;
  const width = space ? Math.min(fullWidth, space.height * ratio) : 0;
  return (
    <View
      onLayout={onLayout}
      className='items-center justify-center'
      style={{ flex: 1, minHeight, maxHeight: space ? Math.max(minHeight, fullWidth / ratio) : undefined }}
    >
      {width > 0 ? <View style={{ width }}>{children}</View> : null}
    </View>
  );
}
