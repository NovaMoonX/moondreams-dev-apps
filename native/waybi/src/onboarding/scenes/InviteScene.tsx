import { Circle, Ellipse, Path, Rect, Text } from 'react-native-svg';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { SKIN } from '@/theme/colors';

import { Person, SceneCard } from './parts';

// Start or join (unDraw "Invite"): two people with an invite code between them, Pip above.
export function InviteScene() {
  const c = useSceneColors();
  return (
    <SceneCard height={200}>
      <Ellipse cx={171} cy={186} rx={150} ry={10} fill={c.bg} opacity={0.7} />
      <Person
        x={104}
        y={186}
        scale={0.95}
        body={c.primary}
        skin={SKIN.deep}
        fig={c.fig}
      />
      <Person
        x={238}
        y={186}
        scale={0.95}
        body={c.icon}
        skin={SKIN.light}
        fig={c.fig}
      />
      <Rect
        x={138}
        y={70}
        width={66}
        height={34}
        rx={10}
        fill={c.sheet}
        stroke={c.primary}
        strokeWidth={2}
      />
      <Text
        x={171}
        y={92}
        textAnchor='middle'
        fontFamily='Fredoka_600SemiBold'
        fontSize={13}
        fill={c.ink}
      >
        K7Q-4MD
      </Text>
      <Path
        d='M122 104 Q128 92 136 90'
        stroke={c.primary}
        strokeWidth={1.5}
        strokeDasharray='2 4'
        fill='none'
        strokeLinecap='round'
      />
      <Path
        d='M206 90 Q214 92 220 104'
        stroke={c.primary}
        strokeWidth={1.5}
        strokeDasharray='2 4'
        fill='none'
        strokeLinecap='round'
      />
      <PipShapes transform='translate(150 6) scale(0.21)' />
      <Circle cx={46} cy={46} r={4} fill={c.icon} />
      <Circle cx={300} cy={70} r={3} fill={c.primary} />
    </SceneCard>
  );
}
