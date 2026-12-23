import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import type { SharingLevel } from '@/data/sharing';
import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';

// A small picture of what a circle sees for each level, in the onboarding scenes' colours: a moving dot with its trail
// (Live), a dot with a clock (On the map), a home pin with a bell and no dot (Arrive & leave), and your family's dots
// with your own spot left empty while Pip keeps watching them (Hidden: you still see them). Drawn on a 120 × 80 board;
// `width` sets the size and the height follows. Decorative: the words beside it say the same thing.
export function LevelArt({
  level,
  width,
}: {
  level: SharingLevel;
  width: number;
}) {
  const c = useSceneColors();
  return (
    <Svg
      width={width}
      height={(width * 80) / 120}
      viewBox='0 0 120 80'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Defs>
        <ClipPath id='board'>
          <Rect x={2} y={2} width={116} height={76} rx={14} />
        </ClipPath>
      </Defs>
      <Rect
        x={2}
        y={2}
        width={116}
        height={76}
        rx={14}
        fill={c.sheet}
      />
      {/* Roads and parks stop at the board's rounded edge. */}
      <G clipPath='url(#board)'>
        <Path
          d='M2 52 C30 46 52 58 80 50 S110 40 118 44'
          stroke={c.road}
          strokeWidth={6}
          fill='none'
        />
        <Path
          d='M44 2 C48 24 40 46 50 78'
          stroke={c.road}
          strokeWidth={5}
          fill='none'
        />
        <Rect
          x={78}
          y={8}
          width={30}
          height={18}
          rx={6}
          fill={c.park}
          opacity={0.6}
        />
        {level === 'stream' ? (
          <G>
            <Path
              d='M16 66 C28 58 34 46 50 42 S72 34 82 30'
              stroke={c.live}
              strokeWidth={3}
              strokeDasharray='2 5'
              strokeLinecap='round'
              fill='none'
            />
            <Circle cx={88} cy={28} r={13} fill={c.live} opacity={0.18} />
            <Circle
              cx={88}
              cy={28}
              r={7}
              fill={c.live}
              stroke={c.sheet}
              strokeWidth={2.5}
            />
            <Path
              d='M101 18 a14 14 0 0 1 0 20'
              stroke={c.live}
              strokeWidth={2.5}
              fill='none'
              strokeLinecap='round'
            />
            <Path
              d='M107 13 a21 21 0 0 1 0 30'
              stroke={c.live}
              strokeWidth={2}
              fill='none'
              strokeLinecap='round'
              opacity={0.6}
            />
          </G>
        ) : null}
        {level === 'live' ? (
          <G>
            <Circle
              cx={58}
              cy={40}
              r={8}
              fill={c.primary}
              stroke={c.sheet}
              strokeWidth={2.5}
            />
            <Circle
              cx={76}
              cy={24}
              r={10}
              fill={c.sheet}
              stroke={c.muted}
              strokeWidth={2}
            />
            <Path
              d='M76 18 V24 L80 27'
              stroke={c.muted}
              strokeWidth={2}
              fill='none'
              strokeLinecap='round'
              strokeLinejoin='round'
            />
          </G>
        ) : null}
        {level === 'places' ? (
          <G>
            <Path
              d='M58 58 C49 46 44 39 44 32 A14 14 0 0 1 72 32 C72 39 67 46 58 58 Z'
              fill={c.primary}
            />
            <Path d='M52 35 L58 29 L64 35 V41 H52 Z' fill={c.sheet} />
            <Circle cx={84} cy={22} r={11} fill={c.tint} />
            <Path
              d='M79 26 V21 a5 5 0 0 1 10 0 v5 l1.5 1.5 h-13 z'
              fill={c.onTint}
            />
            <Circle cx={84} cy={30} r={1.8} fill={c.onTint} />
          </G>
        ) : null}
        {level === 'nothing' ? (
          <G>
            <Circle
              cx={30}
              cy={30}
              r={7}
              fill={c.live}
              stroke={c.sheet}
              strokeWidth={2.5}
            />
            <Circle
              cx={86}
              cy={58}
              r={7}
              fill={c.primary}
              stroke={c.sheet}
              strokeWidth={2.5}
            />
            <Circle
              cx={66}
              cy={30}
              r={9}
              fill='none'
              stroke={c.muted}
              strokeWidth={2}
              strokeDasharray='3 4'
            />
            <PipShapes transform='translate(8 46) scale(0.12)' />
          </G>
        ) : null}
      </G>
      <Rect
        x={2}
        y={2}
        width={116}
        height={76}
        rx={14}
        fill='none'
        stroke={c.line}
        strokeWidth={1.5}
      />
    </Svg>
  );
}
