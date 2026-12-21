import { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import { SKIN } from '@/theme/colors';

import { PipShapes } from '@/onboarding/Pip';
import { useSceneColors } from '@/onboarding/sceneColors';
import { Person, Pin, SceneCard } from './parts';

// Page 3, what each circle sees (unDraw "Personal settings"): someone picking the middle of three choices on a
// big card, Pip peeking over its corner.
export function LevelsScene() {
  const c = useSceneColors();
  return (
    <SceneCard>
      <Ellipse cx={171} cy={230} rx={150} ry={10} fill={c.bg} opacity={0.7} />
      <Rect x={150} y={40} width={150} height={190} rx={22} fill={c.sheet} stroke={c.line} strokeWidth={2} />
      <Rect x={164} y={70} width={122} height={36} rx={12} fill={c.surface} />
      <Rect x={164} y={116} width={122} height={36} rx={12} fill={c.tint} stroke={c.primary} strokeWidth={2} />
      <Rect x={164} y={162} width={122} height={36} rx={12} fill={c.surface} />
      <Circle cx={182} cy={88} r={6} fill={c.live} />
      <Rect x={196} y={84} width={40} height={8} rx={4} fill={c.figSoft} />
      <Pin x={182} y={143} scale={0.5} fill={c.primary} hole={c.sheet} />
      <Rect x={196} y={130} width={64} height={8} rx={4} fill={c.primary} />
      <Rect x={176} y={178} width={12} height={4} rx={2} fill={c.muted} />
      <Rect x={196} y={176} width={50} height={8} rx={4} fill={c.figSoft} />
      <Person x={102} y={230} scale={1.05} body={c.primary} skin={SKIN.deep} fig={c.fig} />
      {/* The arm: from inside the shoulder, about half a leg thick, its hand just touching the chosen row's edge. */}
      <Path d='M110 150 L155.5 136' stroke={c.primary} strokeWidth={5.5} strokeLinecap='round' fill='none' />
      <Circle cx={159.6} cy={134.8} r={3.2} fill={SKIN.deep} />
      <PipShapes transform='translate(250 8) scale(0.2)' />
    </SceneCard>
  );
}
