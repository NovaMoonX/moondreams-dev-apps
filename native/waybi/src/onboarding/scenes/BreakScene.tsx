import { Circle, Ellipse, Path, Rect, Text } from 'react-native-svg';

import { SKIN } from '@/theme/colors';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { SCENE_FONT, SceneCard } from './parts';

// Page 4, taking a break (unDraw "Relaxing at home"): someone stretched out on the sofa under a crescent moon, a
// "Taking a break" pill above them and Pip keeping watch.
export function BreakScene() {
  const c = useSceneColors();
  return (
    <SceneCard>
      {/* The crescent: a dusk disc with the card's tint over most of it. */}
      <Circle cx={282} cy={56} r={26} fill={c.icon} />
      <Circle cx={296} cy={46} r={22} fill={c.tint} />
      <Circle cx={28} cy={34} r={3} fill={c.icon} />
      <Circle cx={228} cy={30} r={2.5} fill={c.icon} />
      <Circle cx={204} cy={74} r={2} fill={c.icon} />
      <Ellipse cx={171} cy={232} rx={150} ry={10} fill={c.bg} opacity={0.7} />
      {/* The sofa: seat, arms, cushion and feet. */}
      <Rect x={66} y={150} width={210} height={62} rx={20} fill={c.primary} />
      <Rect x={56} y={132} width={34} height={80} rx={16} fill={c.primary} />
      <Rect x={252} y={132} width={34} height={80} rx={16} fill={c.primary} />
      <Rect x={88} y={170} width={166} height={26} rx={10} fill={c.icon} />
      <Rect x={80} y={212} width={8} height={16} rx={3} fill={c.fig} />
      <Rect x={254} y={212} width={8} height={16} rx={3} fill={c.fig} />
      {/* The person lying back, legs along the seat, holding a mug. */}
      <Rect x={150} y={122} width={32} height={54} rx={15} fill={c.figSoft} />
      <Rect x={160} y={164} width={62} height={12} rx={6} fill={c.fig} />
      <Circle cx={166} cy={106} r={13} fill={SKIN.medium} />
      <Path d='M152.5 105 A13.5 13.5 0 0 1 179.5 105 Q172 98 164 100 Q157 101 152.5 105 Z' fill={c.fig} />
      {/* The arm holding the mug: from inside the shoulder down to the elbow, then forward to a hand at the mug. */}
      <Path
        d='M176 131 L189 154 L194 146'
        stroke={c.figSoft}
        strokeWidth={6}
        strokeLinecap='round'
        strokeLinejoin='round'
        fill='none'
      />
      <Circle cx={194.5} cy={145} r={3.2} fill={SKIN.medium} />
      <Rect x={189} y={127} width={14} height={16} rx={4} fill={c.sheet} />
      {/* The pill their circle sees instead of where they are. */}
      <Rect x={40} y={52} width={128} height={30} rx={15} fill={c.sheet} />
      <Rect x={54} y={61} width={4} height={12} rx={2} fill={c.primary} />
      <Rect x={62} y={61} width={4} height={12} rx={2} fill={c.primary} />
      <Text x={74} y={72} fontFamily={SCENE_FONT} fontSize={12} fill={c.ink}>
        Taking a break
      </Text>
      <PipShapes transform='translate(252 92) scale(0.21)' />
    </SceneCard>
  );
}
