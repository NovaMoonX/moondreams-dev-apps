import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

/** An upright battery with a plus cut out of it, solid so it reads at pin size: the sign Android uses for battery saver. */
const BATTERY_PLUS =
  'M9.5 1.5h5v2.2h2.2a1.8 1.8 0 0 1 1.8 1.8v15a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-15a1.8 1.8 0 0 1 1.8-1.8h2.2ZM10.6 8.6v3.4H7.4v2.8h3.2v3.4h2.8v-3.4h3.2v-2.8h-3.2v-3.4Z';

export const SavingIcon = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox='0 0 24 24'>
    <Path d={BATTERY_PLUS} fill={color} fillRule='evenodd' clipRule='evenodd' />
  </Svg>
);

/**
 * On someone's picture while their power saving is on, in place of the clock (Nova, Dec 29, mark 1 of three). A little
 * bigger than the clock so it reads on a pin, and still inside the pin's own square, so Android's picture of the pin
 * includes it. How faded the picture is still says how old the spot is.
 */
export function SavingBadge() {
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  return (
    <View
      testID='pin-saving-badge'
      className='bg-popover border-border absolute right-0 bottom-0 h-6 w-6 items-center justify-center rounded-full border-2'
    >
      <SavingIcon size={16} color={ink} />
    </View>
  );
}
