import Svg, { Path } from 'react-native-svg';

/** A road sign with a turn: Directions. Not a car, which on Waybi's map would mean someone is driving (Dec 29). */
export function DirectionsIcon({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap='round'
      strokeLinejoin='round'
    >
      <Path d='M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z' />
      <Path d='M8.8 15v-2.6a1.7 1.7 0 0 1 1.7-1.7h4.9M13.2 8.4l2.3 2.3-2.3 2.3' />
    </Svg>
  );
}
