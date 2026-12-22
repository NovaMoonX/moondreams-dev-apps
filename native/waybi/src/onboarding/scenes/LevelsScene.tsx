import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { SKIN } from '@/theme/colors';

import { PipShapes } from '@/onboarding/Pip';
import { type SceneColors, useSceneColors } from '@/onboarding/sceneColors';
import { Person, Pin, SceneCard } from './parts';

// Page 3, what each circle sees (unDraw "Personal settings"): someone picking the middle of three choices on a
// big card, Pip peeking over its corner. The third choice, where a circle doesn't see you, shows its benefit
// (owner, Dec 22): your own dot is an empty dashed ring, and two of your people's faces stay in view, one live.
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
      <Circle cx={182} cy={180} r={6} fill='none' stroke={c.muted} strokeWidth={2} strokeDasharray='3 2.6' />
      <Rect x={196} y={176} width={30} height={8} rx={4} fill={c.figSoft} />
      <Face x={250} y={180} skin={SKIN.light} c={c} />
      <Face x={265} y={180} skin={SKIN.medium} c={c} live />
      <Person x={102} y={230} scale={1.05} body={c.primary} skin={SKIN.deep} fig={c.fig} />
      {/* The arm: from inside the shoulder, about half a leg thick, its hand just touching the chosen row's edge. */}
      <Path d='M110 150 L155.5 136' stroke={c.primary} strokeWidth={5.5} strokeLinecap='round' fill='none' />
      <Circle cx={159.6} cy={134.8} r={3.2} fill={SKIN.deep} />
      <PipShapes transform='translate(250 8) scale(0.2)' />
    </SceneCard>
  );
}

/** A small round face in a ring of the sheet's colour, for someone you still see; `live` adds the green dot. */
function Face({ x, y, skin, c, live }: { x: number; y: number; skin: string; c: SceneColors; live?: boolean }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Circle r={8.5} fill={skin} stroke={c.sheet} strokeWidth={2} />
      <Path d='M-7.6 -1.5 A7.6 7.6 0 0 1 7.6 -1.5 Q3 -5.5 -1.5 -4.6 Q-5.4 -4 -7.6 -1.5 Z' fill={c.fig} />
      {live ? <Circle cx={6.4} cy={6.4} r={3} fill={c.live} stroke={c.sheet} strokeWidth={1.5} /> : null}
    </G>
  );
}
