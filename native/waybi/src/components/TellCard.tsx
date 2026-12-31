import { cn } from '@moondreams/native-ui';
import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

/**
 * A card that only tells (docs/conventions/design-ux.md; Nova, Dec 31): what's going on, in a line or two, with no
 * button, since a button here reads as the way to close it. With `onOpen` a tap opens the rest, and `more` says so in
 * the card's own words ("Tap to learn more."), never a chevron. The X stands clear in its own round place, 48pt to
 * touch; it's left out only where the card belongs to the screen.
 */
export function TellCard({
  testID,
  icon,
  title,
  body,
  more,
  surface,
  className,
  onOpen,
  onClose,
  onLayout,
}: {
  testID: string;
  /** What it's about, beside the title. Quiet: it's read with the words. */
  icon?: ReactNode;
  title: string;
  body: string;
  /** The words that say a tap opens it, shown only with `onOpen`. */
  more?: string;
  /** `list` sits among rows; `map` floats over the map. */
  surface: 'list' | 'map';
  className?: string;
  onOpen?: () => void;
  onClose?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const inList = surface === 'list';
  const words = onOpen && more ? `${body} ${more}` : body;
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={inList ? 'none' : 'polite'}
      onLayout={onLayout}
      className={cn(
        'w-full flex-row items-center py-1 pl-4 pr-1',
        inList ? 'bg-muted rounded-[18px]' : 'bg-popover border-border max-w-[560px] rounded-[20px] border',
        className,
      )}
    >
      <Pressable
        testID={`${testID}-open`}
        accessibilityRole={onOpen ? 'button' : 'text'}
        accessibilityLabel={`${title}. ${words}`}
        disabled={!onOpen}
        onPress={onOpen}
        className='min-h-12 min-w-0 flex-1 flex-row gap-3 py-2 pr-2 active:opacity-80'
      >
        {icon}
        <View className='min-w-0 flex-1 justify-center gap-0.5'>
          <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
          <Text className='text-muted-foreground font-sans text-sm leading-5'>{words}</Text>
        </View>
      </Pressable>
      {onClose ? (
        <Pressable
          testID='tell-card-close'
          accessibilityRole='button'
          accessibilityLabel={`Close ${title}`}
          onPress={onClose}
          className='size-12 shrink-0 items-center justify-center active:opacity-80'
        >
          <View className={cn('size-8 items-center justify-center rounded-full', inList ? 'bg-background' : 'bg-muted')}>
            <X size={17} color={ink} strokeWidth={2.4} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}
