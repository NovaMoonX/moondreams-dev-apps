import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

import { PIP } from '@/theme/colors';

// Pip the owl as drawn on the canvas and in assets/pip.svg (a 200 × 200 box). Change Pip there, here and in
// scripts/drawIcons.py together.

/** Pip's shapes, to place inside another drawing with a transform such as "translate(146 18) scale(0.25)". */
export function PipShapes({ transform }: { transform?: string }) {
  return (
    <G transform={transform}>
      <Path d='M58 54 Q50 24 78 38 Z' fill={PIP.tuft} stroke={PIP.tuft} strokeWidth={6} strokeLinejoin='round' />
      <Path d='M142 54 Q150 24 122 38 Z' fill={PIP.tuft} stroke={PIP.tuft} strokeWidth={6} strokeLinejoin='round' />
      <Ellipse cx={100} cy={112} rx={62} ry={70} fill={PIP.feather} />
      <Ellipse cx={48} cy={128} rx={14} ry={32} fill={PIP.wing} />
      <Ellipse cx={152} cy={128} rx={14} ry={32} fill={PIP.wing} />
      <Ellipse cx={100} cy={142} rx={38} ry={34} fill={PIP.belly} />
      <Path
        d='M86 134 q5 5 10 0 M104 134 q5 5 10 0 M95 148 q5 5 10 0'
        fill='none'
        stroke={PIP.chest}
        strokeWidth={3}
        strokeLinecap='round'
      />
      <Circle cx={78} cy={90} r={27} fill={PIP.face} />
      <Circle cx={122} cy={90} r={27} fill={PIP.face} />
      <Circle cx={78} cy={90} r={17} fill={PIP.eye} />
      <Circle cx={122} cy={90} r={17} fill={PIP.eye} />
      <Circle cx={79} cy={91} r={10} fill={PIP.pupil} />
      <Circle cx={121} cy={91} r={10} fill={PIP.pupil} />
      <Circle cx={83} cy={86} r={3.5} fill={PIP.glint} />
      <Circle cx={125} cy={86} r={3.5} fill={PIP.glint} />
      <Path d='M94 106 L106 106 L100 116 Z' fill={PIP.beak} stroke={PIP.beak} strokeWidth={4} strokeLinejoin='round' />
      <Ellipse cx={86} cy={181} rx={8} ry={5} fill={PIP.beak} />
      <Ellipse cx={114} cy={181} rx={8} ry={5} fill={PIP.beak} />
    </G>
  );
}

/** Pip on its own, `size` points square. Hidden from screen readers unless given a label. */
export function Pip({ size, label }: { size: number; label?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox='0 0 200 200'
      accessible={label !== undefined}
      accessibilityLabel={label}
      accessibilityRole={label === undefined ? undefined : 'image'}
      accessibilityElementsHidden={label === undefined}
      importantForAccessibility={label === undefined ? 'no-hide-descendants' : 'yes'}
    >
      <PipShapes />
    </Svg>
  );
}
