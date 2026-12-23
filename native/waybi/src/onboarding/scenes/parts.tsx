import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

// Pieces the onboarding scenes share, ported from the canvas's flat unDraw-style drawings.

/** The scenes' type: the canvas sets their labels in Nunito 800, loaded by the root layout. */
export const SCENE_FONT = 'Nunito_800ExtraBold';

/**
 * A page's tinted rounded card (the canvas's 342 wide board, 250 high unless `height` says), scaled to the screen's
 * width with its shape kept. Decoration only: hidden from screen readers, since the page's words say the same.
 */
export function SceneCard({ children, height = 250 }: { children: ReactNode; height?: number }) {
  return (
    <View
      className='bg-secondary w-full overflow-hidden rounded-[28px]'
      style={{ aspectRatio: 342 / height }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Svg width='100%' height='100%' viewBox={`0 0 342 ${height}`}>
        {children}
      </Svg>
    </View>
  );
}

/** A standing person: two legs, a rounded body, head and hair, with their feet at (x, y). */
export function Person({
  x,
  y,
  scale = 1,
  body,
  skin,
  fig,
}: {
  x: number;
  y: number;
  scale?: number;
  body: string;
  skin: string;
  fig: string;
}) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect x={-10} y={-42} width={9} height={42} rx={4.5} fill={fig} />
      <Rect x={1} y={-42} width={9} height={42} rx={4.5} fill={fig} />
      <Rect x={-16} y={-86} width={32} height={50} rx={15} fill={body} />
      <Circle cx={0} cy={-101} r={13} fill={skin} />
      <Hair fig={fig} />
    </G>
  );
}

/** Hair over a head of radius 13 centred at (0, -101). */
function Hair({ fig }: { fig: string }) {
  return <Path d='M-13.5 -102 A13.5 13.5 0 0 1 13.5 -102 Q6 -109 -2 -107 Q-9 -106 -13.5 -102 Z' fill={fig} />;
}

/** A map pin with its point at (x, y), in `fill`, its hole in `hole`. */
export function Pin({ x, y, scale = 1, fill, hole }: { x: number; y: number; scale?: number; fill: string; hole: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Path d='M0 0 C-9 -12 -15 -20 -15 -28 A15 15 0 0 1 15 -28 C15 -20 9 -12 0 0 Z' fill={fill} />
      <Circle cx={0} cy={-28} r={6} fill={hole} />
    </G>
  );
}
