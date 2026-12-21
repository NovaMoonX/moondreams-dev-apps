import { Circle, Ellipse, G, Path, Rect, Text } from 'react-native-svg';

import { PipShapes } from '@/onboarding/Pip';
import { type SceneColors, useSceneColors } from '@/onboarding/sceneColors';
import { SCENE_FONT, SceneCard } from './parts';

// Page 2, places (unDraw "Destinations"): a bit of map with roads, a park and four named pins, Pip in the middle.
export function PlacesScene() {
  const c = useSceneColors();
  return (
    <SceneCard>
      <Ellipse cx={250} cy={200} rx={70} ry={34} fill={c.park} />
      <Path d='M-10 150 Q120 126 352 162' stroke={c.road} strokeWidth={16} fill='none' strokeLinecap='round' />
      <Path d='M186 -10 Q166 120 206 260' stroke={c.road} strokeWidth={16} fill='none' strokeLinecap='round' />
      <Path
        d='M70 120 Q150 70 262 86'
        stroke={c.primary}
        strokeWidth={1.5}
        strokeDasharray='2 5'
        fill='none'
        strokeLinecap='round'
      />
      <PlacePin c={c} x={70} y={124} label='Home' pillX={-30} pillWidth={60} labelX={0} />
      <PlacePin c={c} x={266} y={90} label='Work' pillX={-28} pillWidth={56} labelX={0} />
      <PlacePin c={c} x={252} y={210} label='School' pillX={-33} pillWidth={66} labelX={0} />
      <PlacePin c={c} x={92} y={222} label='The good taco place' pillX={-35} pillWidth={138} labelX={34} />
      <PipShapes transform='translate(145 104) scale(0.26)' />
    </SceneCard>
  );
}

function PlacePin({
  c,
  x,
  y,
  label,
  pillX,
  pillWidth,
  labelX,
}: {
  c: SceneColors;
  x: number;
  y: number;
  label: string;
  pillX: number;
  pillWidth: number;
  labelX: number;
}) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Path d='M0 0 C-8 -10 -12 -17 -12 -23 A12 12 0 0 1 12 -23 C12 -17 8 -10 0 0 Z' fill={c.primary} />
      <Circle cx={0} cy={-23} r={4.5} fill={c.sheet} />
      <Rect x={pillX} y={-58} width={pillWidth} height={24} rx={12} fill={c.sheet} />
      <Text x={labelX} y={-41.5} textAnchor='middle' fontFamily={SCENE_FONT} fontSize={12} fill={c.ink}>
        {label}
      </Text>
    </G>
  );
}
