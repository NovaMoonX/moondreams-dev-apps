import { cn } from '@moondreams/native-ui';
import { ChevronRight, X } from 'lucide-react-native';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

/**
 * A card that only tells (docs/conventions/design-ux.md; Nova, Dec 31): what's going on, in a line or two, with no
 * button, since a button here reads as the way to close it. With `onOpen` the words open the rest, marked by a chevron
 * beside the title. The X stands clear in its own round place, 48pt to touch.
 */
export function TellCard({
  testID,
  title,
  body,
  surface,
  className,
  onOpen,
  onClose,
  onLayout,
}: {
  testID: string;
  title: string;
  body: string;
  /** `list` sits among rows; `map` floats over the map. */
  surface: 'list' | 'map';
  className?: string;
  onOpen?: () => void;
  onClose: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const inList = surface === 'list';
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
        accessibilityLabel={`${title}. ${body}`}
        accessibilityHint={onOpen ? 'Opens more about it' : undefined}
        disabled={!onOpen}
        onPress={onOpen}
        className='min-h-12 min-w-0 flex-1 justify-center gap-0.5 py-2 pr-2 active:opacity-80'
      >
        <View className='flex-row items-center gap-1'>
          <Text className='font-sans-extrabold text-foreground shrink text-base'>{title}</Text>
          {onOpen ? <ChevronRight size={17} color={muted} strokeWidth={2.4} /> : null}
        </View>
        <Text className='text-muted-foreground font-sans text-sm leading-5'>{body}</Text>
      </Pressable>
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
    </View>
  );
}
