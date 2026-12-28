import { cn } from '@moondreams/native-ui';
import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

// The pieces of the Sharing tab (layout "Circle by circle", owner, Dec 28): a heading over a soft card, and rows that
// all start with a round mark (a circle's picture, a person, an icon) with a name and a line beside it.

const useColor = (name: string) => String(useCSSVariable(`--color-${name}`) ?? '');

/** A heading and the card of rows under it. Rows are set apart by their spacing, never by lines. */
export function RowGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className='gap-2'>
      <Text accessibilityRole='header' className='font-sans-extrabold text-muted-foreground px-1 text-sm'>
        {title}
      </Text>
      <View className='bg-muted rounded-[20px] py-1.5'>{children}</View>
    </View>
  );
}

/** An icon on the round tint that lines up with the pictures above and below it. */
export function IconMark({ icon: Icon }: { icon: typeof ChevronRight }) {
  const ink = useColor('secondary-foreground');
  return (
    <View className='size-11 items-center justify-center'>
      <View className='bg-secondary size-10 items-center justify-center rounded-full'>
        <Icon size={20} color={ink} strokeWidth={2} />
      </View>
    </View>
  );
}

type RowProps = {
  testID: string;
  mark: ReactNode;
  title: string;
  /** Two lines at most for a name someone typed; a row's own words may wrap. */
  isName?: boolean;
  /** Under the title: a line of words, or what a circle sees. */
  children?: ReactNode;
  /** What the row is set to, before its arrow: "On". */
  value?: string;
  /** Said for the whole row by a screen reader, when its parts don't read well alone. */
  spoken?: string;
  /** A row that opens something. Without it the row only shows, and `action` holds its own button. */
  onPress?: () => void;
  disabled?: boolean;
  action?: ReactNode;
  /** A row that starts something new has a plus as its mark, and no arrow. */
  hasArrow?: boolean;
};

export function Row(props: RowProps) {
  const { testID, mark, title, isName = false, children, value, spoken, onPress, disabled = false, action } = props;
  const muted = useColor('muted-foreground');
  const body = (
    <>
      {mark}
      <View className='min-w-0 flex-1'>
        <Text numberOfLines={isName ? 2 : undefined} className='font-sans-extrabold text-foreground text-base'>
          {title}
        </Text>
        {children}
      </View>
      {value ? <Text className='font-sans-bold text-muted-foreground text-[15px]'>{value}</Text> : null}
      {action}
      {onPress && props.hasArrow !== false ? <ChevronRight size={16} color={muted} strokeWidth={2.5} /> : null}
    </>
  );
  const look = 'min-h-[60px] flex-row items-center gap-3 px-3.5 py-2';
  if (!onPress)
    return (
      <View testID={testID} className={look}>
        {body}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityLabel={spoken}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(look, 'active:opacity-80', disabled && 'opacity-60')}
    >
      {body}
    </Pressable>
  );
}

/** The quiet line under a row's title. */
export const RowLine = ({ children, lines }: { children: string; lines?: number }) => (
  <Text numberOfLines={lines} className='text-muted-foreground font-sans text-sm'>
    {children}
  </Text>
);
